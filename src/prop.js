'use strict';
/*
 * Stage 5: prop-firm evaluation area. A prop account is its own MT5 account (own login, server and broker), kept apart from
 * Exness accounts. Every rule comes from the firm's own written rules, entered by the member — no firm is assumed to be like
 * another. TEMPOFX monitors progress from the account's real MT5 data and the bot stops BEFORE a firm limit (safety buffer).
 * Nothing here buys a challenge or promises a pass.
 */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const n = (v) => (v == null ? null : Number(v));

module.exports = function register(ctx) {
  const { route, db, json, readJson, bad, HttpError, limit, requireUser, logActivity, clientIp, entitled } = ctx;

  function rulesFrom(b) {
    const num = (v, lo, hi, name, opt) => { if (opt && (v == null || v === '')) return null; const x = Number(v); if (!isFinite(x) || x < lo || x > hi) throw bad(`${name} must be between ${lo} and ${hi}.`); return x; };
    const firm = String(b.firm || '').trim().slice(0, 80);
    if (firm.length < 2) throw bad('Enter the prop firm\'s name.');
    const ea = ['yes', 'no', 'unknown'].includes(b.ea_allowed) ? b.ea_allowed : 'unknown';
    const src = String(b.ea_source || '').trim().slice(0, 500);
    if (ea === 'yes' && src.length < 8) throw bad('Paste where the firm\'s written rules allow Expert Advisors (a link or the exact sentence).');
    const started = String(b.started_on || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(started)) throw bad('Enter the challenge start date.');
    const size = num(b.account_size, 100, 10000000, 'Account size');
    return { firm, program: String(b.program || '').trim().slice(0, 80) || null, phase: String(b.phase || 'Phase 1').trim().slice(0, 40), account_size: size,
      start_balance: num(b.start_balance ?? size, 100, 10000000, 'Starting balance'), started_on: started,
      daily_loss_pct: num(b.daily_loss_pct, 0.1, 50, 'Daily loss limit %'), max_dd_pct: num(b.max_dd_pct, 0.1, 50, 'Maximum loss %'),
      max_dd_type: b.max_dd_type === 'trailing' ? 'trailing' : 'static', profit_target_pct: num(b.profit_target_pct, 0.1, 100, 'Profit target %', true),
      min_trading_days: num(b.min_trading_days, 0, 365, 'Minimum trading days', true), news_restricted: !!b.news_restricted, news_minutes: num(b.news_minutes ?? 5, 0, 120, 'News minutes'),
      overnight_allowed: b.overnight_allowed !== false, weekend_allowed: !!b.weekend_allowed, ea_allowed: ea, ea_source: src || null,
      safety_buffer_pct: num(b.safety_buffer_pct ?? 20, 0, 80, 'Safety buffer %') };
  }

  // Progress from the prop account's real MT5 data (read-only Bridge): equity, today's loss, drawdown floor, target, days.
  async function progress(ch) {
    const snap = (await db.q('SELECT balance, equity, updated_at FROM account_snapshots WHERE account_id = $1', [ch.account_id])).rows[0];
    const acc = (await db.q('SELECT last_sync_at FROM trading_accounts WHERE id = $1', [ch.account_id])).rows[0] || {};
    const off = n((await db.q('SELECT gmt_offset FROM symbol_specs WHERE account_id = $1 ORDER BY updated_at DESC LIMIT 1', [ch.account_id])).rows[0]?.gmt_offset) || 0;
    const nowBroker = Date.now() + off * 1000, dayStart = new Date(Math.floor(nowBroker / 86400000) * 86400000 - off * 1000);
    const d = (await db.q(`SELECT coalesce(sum(profit + commission + swap + fee) FILTER (WHERE deal_time >= $2 AND deal_type NOT IN (2,3,6)), 0) AS today,
        coalesce(sum(profit + commission + swap + fee) FILTER (WHERE deal_time >= $3::date AND deal_type NOT IN (2,3,6)), 0) AS since,
        count(DISTINCT (deal_time + make_interval(secs => $4))::date) FILTER (WHERE entry = 0 AND deal_time >= $3::date) AS days
      FROM account_deals WHERE account_id = $1`, [ch.account_id, dayStart, ch.started_on, off])).rows[0];
    const size = n(ch.account_size), start = n(ch.start_balance), equity = snap ? n(snap.equity) : null, balance = snap ? n(snap.balance) : null;
    const dayStartBal = balance != null ? balance - n(d.today) : null;
    const lossToday = equity != null && dayStartBal != null ? Math.max(0, dayStartBal - equity) : null;
    const dailyLimit = (n(ch.daily_loss_pct) / 100) * size;
    let peak = Math.max(n(ch.peak_equity) || start, equity || 0, start);
    if (equity != null && peak > (n(ch.peak_equity) || 0)) await db.q('UPDATE prop_challenges SET peak_equity = $2 WHERE id = $1', [ch.id, peak]);
    const floor = ch.max_dd_type === 'trailing' ? Math.min(start, peak - (n(ch.max_dd_pct) / 100) * size) : start - (n(ch.max_dd_pct) / 100) * size;
    const maxLoss = (n(ch.max_dd_pct) / 100) * size;
    const profit = equity != null ? equity - start : null, target = ch.profit_target_pct != null ? (n(ch.profit_target_pct) / 100) * size : null;
    const buf = n(ch.safety_buffer_pct) / 100;
    return { equity, balance, syncedAt: acc.last_sync_at || (snap && snap.updated_at) || null,
      daily: { limit: dailyLimit, used: lossToday, pctUsed: lossToday != null ? Math.round((lossToday / dailyLimit) * 1000) / 10 : null, botStopsAt: dailyLimit * (1 - buf), breached: lossToday != null && lossToday >= dailyLimit },
      maxDd: { floor, room: equity != null ? equity - floor : null, pctUsed: equity != null ? Math.round(((maxLoss - (equity - floor)) / maxLoss) * 1000) / 10 : null, botStopsAt: floor + maxLoss * buf, breached: equity != null && equity <= floor, type: ch.max_dd_type },
      target: target != null ? { money: target, profit, pct: profit != null ? Math.round((profit / target) * 1000) / 10 : null, reached: profit != null && profit >= target } : null,
      days: { traded: Number(d.days) || 0, min: ch.min_trading_days },
      netSinceStart: n(d.since) };
  }

  // The bot's extra gate on a prop account (called by the engine before any order or signal is acted on).
  async function gate(acc, symbol) {
    if (acc.purpose !== 'prop') return null;
    const ch = (await db.q(`SELECT * FROM prop_challenges WHERE account_id = $1`, [acc.id])).rows[0];
    if (!ch) return 'This prop account has no challenge rules yet. Enter the firm\'s written rules in the Prop-firm area first';
    if (ch.status !== 'active') return `The ${ch.firm} challenge is ${ch.status}: no new trades`;
    if (ch.ea_allowed !== 'yes') return `${ch.firm}'s written rules are not confirmed to allow Expert Advisors (Prop-firm area). The bot does not trade this account`;
    const p = await progress(ch);
    if (p.equity == null || !p.syncedAt || Date.now() - new Date(p.syncedAt).getTime() > 10 * 60000) return 'Prop limits cannot be checked: the read-only Bridge has not synced this account in the last 10 minutes';
    if (p.daily.used != null && p.daily.used >= p.daily.botStopsAt) return `Prop daily loss: ${p.daily.used.toFixed(2)} used of ${p.daily.limit.toFixed(2)} (the bot stops ${ch.safety_buffer_pct}% before the firm's limit)`;
    if (p.equity <= p.maxDd.botStopsAt) return `Prop maximum loss: equity ${p.equity.toFixed(2)} is within the ${ch.safety_buffer_pct}% safety buffer of the firm's floor ${p.maxDd.floor.toFixed(2)}`;
    if (p.target && p.target.reached) return `Profit target of ${ch.firm} reached: no new trades until you review the challenge`;
    const now = new Date(), h = now.getUTCHours(), wd = now.getUTCDay();
    if (!ch.weekend_allowed && wd === 5 && h >= 18) return `${ch.firm} does not allow weekend holding: no new trades late on Friday`;
    if (!ch.overnight_allowed && h >= 20) return `${ch.firm} does not allow overnight holding: no new trades in the last 2 hours before the daily rollover`;
    if (ch.news_restricted) {
      const curs = [String(symbol).slice(0, 3).toUpperCase(), String(symbol).slice(3, 6).toUpperCase()], m = Number(ch.news_minutes) || 0;
      const ev = (await db.q(`SELECT name, currency, t FROM econ_events WHERE currency = ANY($1) AND importance >= 3 AND t BETWEEN now() - make_interval(mins => $2) AND now() + make_interval(mins => $2 + 15) ORDER BY t LIMIT 1`, [curs, m])).rows[0];
      if (ev) return `${ch.firm} restricts trading around high-impact news: ${ev.currency} ${ev.name} at ${new Date(ev.t).toISOString().slice(11, 16)} UTC`;
    }
    return null;
  }

  const out = (c, p, a) => ({ id: c.id, accountId: c.account_id, login: a && a.login, server: a && a.server, broker: a && a.broker, firm: c.firm, program: c.program, phase: c.phase,
    accountSize: n(c.account_size), startBalance: n(c.start_balance), startedOn: c.started_on, status: c.status, statusNote: c.status_note,
    rules: { dailyLossPct: n(c.daily_loss_pct), maxDdPct: n(c.max_dd_pct), maxDdType: c.max_dd_type, profitTargetPct: n(c.profit_target_pct), minTradingDays: c.min_trading_days,
      newsRestricted: c.news_restricted, newsMinutes: c.news_minutes, overnightAllowed: c.overnight_allowed, weekendAllowed: c.weekend_allowed, eaAllowed: c.ea_allowed, eaSource: c.ea_source, safetyBufferPct: n(c.safety_buffer_pct) },
    progress: p });

  route('GET', /^\/api\/prop$/, async (req, res) => {
    const u = await requireUser(req);
    limit('prop:' + u.id, 60, 60000);
    const rows = (await db.q(`SELECT c.*, a.login, a.server, a.broker FROM prop_challenges c JOIN trading_accounts a ON a.id = c.account_id WHERE c.user_id = $1 ORDER BY c.created_at`, [u.id])).rows;
    const items = [];
    for (const c of rows) items.push(out(c, await progress(c), c));
    json(res, 200, { items, allowed: await entitled(u, 'prop') });
  });

  route('POST', /^\/api\/prop$/, async (req, res) => {
    const u = await requireUser(req);
    limit('propc:' + u.id, 10, 60 * 60000);
    if (!(await entitled(u, 'prop'))) throw new HttpError(402, 'The prop-firm area is part of the Prop plan.');
    const b = await readJson(req);
    if ('password' in b || 'pass' in b) throw bad('TEMPOFX never accepts trading passwords.');
    const login = String(b.login || '').trim(), server = String(b.server || '').trim().slice(0, 60), broker = String(b.broker || '').trim().slice(0, 60);
    if (!/^\d{5,12}$/.test(login)) throw bad('Account number should be 5–12 digits.');
    if (!/^[A-Za-z0-9 ._-]{3,60}$/.test(server)) throw bad('Enter the MT5 server exactly as MT5 shows it.');
    if (broker.length < 2) throw bad('Enter the broker or platform name the prop firm uses.');
    const r = rulesFrom(b);
    const count = (await db.q('SELECT count(*)::int AS n FROM trading_accounts WHERE user_id = $1', [u.id])).rows[0].n;
    if (count >= 5) throw bad('You can connect up to 5 accounts.');
    const id = await db.tx(async (c) => {
      let a;
      try { a = (await c.query(`INSERT INTO trading_accounts (user_id, account_type, login, server, currency, broker, purpose) VALUES ($1, 'Demo', $2, $3, $4, $5, 'prop') RETURNING id`,
        [u.id, login, server, ['USD', 'EUR', 'GBP'].includes(b.currency) ? b.currency : 'USD', broker])).rows[0]; }
      catch (e) { if (e.code === '23505') throw new HttpError(409, 'This MT5 account is already saved.'); throw e; }
      const k = Object.keys(r);
      const ins = await c.query(`INSERT INTO prop_challenges (user_id, account_id, ${k.join(', ')}) VALUES ($1, $2, ${k.map((_, i) => '$' + (i + 3)).join(', ')}) RETURNING id`, [u.id, a.id, ...k.map((x) => r[x])]);
      return ins.rows[0].id;
    });
    logActivity(u.id, `Added a ${r.firm} prop challenge (MT5 #${login})`, clientIp(req));
    json(res, 201, { id });
  });

  async function own(u, id) {
    if (!ID.test(id)) throw bad('Invalid challenge.');
    const c = (await db.q('SELECT * FROM prop_challenges WHERE id = $1 AND user_id = $2', [id, u.id])).rows[0];
    if (!c) throw new HttpError(404, 'Challenge not found.');
    return c;
  }
  route('PUT', /^\/api\/prop\/([0-9a-f-]{36})$/, async (req, res, m) => {
    const u = await requireUser(req);
    const c = await own(u, m[1]);
    const b = await readJson(req);
    const r = rulesFrom({ ...b, started_on: b.started_on || String(c.started_on.toISOString ? c.started_on.toISOString() : c.started_on).slice(0, 10) });
    const k = Object.keys(r);
    await db.q(`UPDATE prop_challenges SET ${k.map((x, i) => `${x} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1`, [c.id, ...k.map((x) => r[x])]);
    logActivity(u.id, `Updated the ${r.firm} prop challenge rules`, clientIp(req));
    json(res, 200, { ok: true });
  });
  route('POST', /^\/api\/prop\/([0-9a-f-]{36})\/status$/, async (req, res, m) => {
    const u = await requireUser(req);
    const c = await own(u, m[1]);
    const b = await readJson(req);
    if (!['active', 'passed', 'failed', 'ended'].includes(b.status)) throw bad('Choose active, passed, failed or ended.');
    await db.q('UPDATE prop_challenges SET status = $2, status_note = $3, updated_at = now() WHERE id = $1', [c.id, b.status, String(b.note || '').slice(0, 200) || null]);
    logActivity(u.id, `Marked the ${c.firm} challenge as ${b.status}`, clientIp(req));
    json(res, 200, { ok: true });
  });

  return { gate, progress };
};
