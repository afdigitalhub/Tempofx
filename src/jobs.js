'use strict';
// Background jobs: connection watch, scheduled reports, delivery retries, tidy-up.
// They run every 5 minutes while the server is awake and catch up after it wakes, so nothing is missed or doubled
// (every report and alert is protected by a unique key in the database).
const db = require('./db');
const A = require('../public/analytics.js');
const bridge = require('./bridge');
const { notify, processDeliveries, settingsFor } = require('./notify');

const DEFAULT_TZ = 'Africa/Accra';
const tzOf = (s) => (s && typeof s.tz === 'string' && A.validTz(s.tz) ? s.tz : DEFAULT_TZ);
const sym = (c) => ({ USD: '$', EUR: '€', GBP: '£', USC: '¢' }[c] || (c ? c + ' ' : '$'));
const money = (v, c, sign) => { v = +v || 0; return (v < -0.004 ? '−' : sign && v > 0.004 ? '+' : '') + sym(c) + Math.abs(v).toFixed(2); };

// Everything needed to rebuild an account's history: closed trades, funding, and an exact balance-at-time function.
async function accountHistory(acc) {
  const deals = (await db.q('SELECT * FROM account_deals WHERE account_id = $1 ORDER BY deal_time', [acc.id])).rows;
  const { trades, flows } = bridge.buildTrades(deals, `${acc.broker || 'Exness'} MT5 · ${acc.account_type} #${acc.login}`);
  const pts = deals.map((d) => ({ t: new Date(d.deal_time).getTime(), v: (+d.profit || 0) + (+d.commission || 0) + (+d.swap || 0) + (+d.fee || 0) }));
  const balanceFn = (t) => { let s = 0; for (const p of pts) { if (p.t > t) break; s += p.v; } return s; };
  return { deals, trades, flows, balanceFn };
}

async function buildReport(acc, type, start, end, tz) {
  const h = await accountHistory(acc);
  const r = A.report(h.trades, h.flows, start, end, { balanceFn: h.balanceFn });
  return { ...r, type, tz, currency: acc.currency, account: `${acc.broker || 'Exness'} MT5 ${acc.account_type} #${acc.login}` };
}

// Marks accounts delayed/offline when MT5 stops sending, and alerts once per gap.
async function watchConnections() {
  const { rows } = await db.q(`SELECT id, user_id, login, last_sync_at, sync_state FROM trading_accounts WHERE last_sync_at IS NOT NULL`);
  for (const a of rows) {
    const age = (Date.now() - new Date(a.last_sync_at).getTime()) / 1000, iso = new Date(a.last_sync_at).toISOString();
    if (age >= 15 * 60 && a.sync_state !== 'offline') {
      await db.q(`UPDATE trading_accounts SET sync_state = 'offline' WHERE id = $1`, [a.id]);
      await notify({ userId: a.user_id, accountId: a.id, kind: 'mt5', key: 'mt5off:' + a.id + ':' + iso, severity: 'critical', title: 'MT5 disconnected',
        body: `No updates from MT5 #${a.login} for ${Math.round(age / 60)} minutes. Open MT5 on your computer and check the TEMPOFX Bridge says Connected.` });
    } else if (age >= 3 * 60 && age < 15 * 60 && a.sync_state === 'live') {
      await db.q(`UPDATE trading_accounts SET sync_state = 'delayed' WHERE id = $1`, [a.id]);
      await notify({ userId: a.user_id, accountId: a.id, kind: 'delay', key: 'delay:' + a.id + ':' + iso, severity: 'warn', title: 'MT5 sync delayed',
        body: `MT5 #${a.login} has not sent an update for ${Math.round(age / 60)} minutes. TEMPOFX will tell you when it is back.` });
    }
  }
}

// Creates the latest finished daily, weekly and monthly report for every synced account, once each.
async function scheduledReports(now = new Date()) {
  const { rows } = await db.q(`SELECT a.* FROM trading_accounts a WHERE EXISTS (SELECT 1 FROM account_deals d WHERE d.account_id = a.id)`);
  let made = 0;
  for (const acc of rows) {
    const s = await settingsFor(acc.user_id), tz = tzOf(s);
    const first = (await db.q('SELECT min(deal_time) AS t FROM account_deals WHERE account_id = $1', [acc.id])).rows[0].t;
    for (const type of ['daily', 'weekly', 'monthly']) {
      const b = A.lastCompleted(type, now, tz);
      if (!first || new Date(first) >= b.end) continue;
      const exists = await db.q('SELECT 1 FROM reports WHERE account_id = $1 AND period_type = $2 AND period_start = $3', [acc.id, type, b.start]);
      if (exists.rowCount) continue;
      const data = await buildReport(acc, type, b.start, b.end, tz);
      const ins = await db.q(`INSERT INTO reports (user_id, account_id, period_type, period_start, period_end, tz, data) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (account_id, period_type, period_start) DO NOTHING RETURNING id`, [acc.user_id, acc.id, type, b.start, b.end, tz, JSON.stringify(data)]);
      if (!ins.rowCount) continue;
      made++;
      const wanted = ({ daily: false, weekly: true, monthly: true, ...(s.reports || {}) })[type] === true;
      if (wanted && (data.trades || data.deposits || data.withdrawals)) {
        const label = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' }[type];
        await notify({ userId: acc.user_id, accountId: acc.id, kind: 'report', key: `report:${acc.id}:${type}:${b.start.toISOString()}`, severity: 'info', settings: s,
          title: `${label} report ready`, body: `${data.trades} trade${data.trades === 1 ? '' : 's'}, net ${money(data.net, acc.currency, true)}, win rate ${data.trades ? data.winRate.toFixed(0) + '%' : '—'}. Balance ${money(data.startBalance, acc.currency)} → ${money(data.endBalance, acc.currency)}.`,
          data: { reportId: ins.rows[0].id, type } });
      }
    }
  }
  return made;
}

async function tidy() {
  await db.q(`DELETE FROM notifications WHERE created_at < now() - interval '365 days'`);
  await db.q(`DELETE FROM equity_points WHERE ts < now() - interval '400 days'`);
  await db.q(`DELETE FROM sessions WHERE expires_at < now()`);
}

async function run(name, fn) {
  try {
    await fn();
    await db.q(`INSERT INTO job_runs (name, last_run_at, last_ok_at, last_error) VALUES ($1, now(), now(), NULL)
      ON CONFLICT (name) DO UPDATE SET last_run_at = now(), last_ok_at = now(), last_error = NULL`, [name]);
  } catch (e) {
    console.error(`Job ${name} failed:`, e.message);
    await db.q(`INSERT INTO job_runs (name, last_run_at, last_error) VALUES ($1, now(), $2)
      ON CONFLICT (name) DO UPDATE SET last_run_at = now(), last_error = $2`, [name, String(e.message).slice(0, 300)]).catch(() => {});
  }
}

let lastTick = 0, ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  lastTick = Date.now();
  try {
    await run('connections', watchConnections);
    await run('reports', () => scheduledReports());
    await run('deliveries', processDeliveries);
    await run('tidy', tidy);
  } finally { ticking = false; }
}
// Called on a timer and after requests: runs at most every 4 minutes.
const maybeTick = () => { if (Date.now() - lastTick > 4 * 60 * 1000) tick().catch(() => {}); };

module.exports = { tick, maybeTick, scheduledReports, watchConnections, buildReport, accountHistory, tzOf, money };
