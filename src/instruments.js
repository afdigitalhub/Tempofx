'use strict';
/*
 * Stage 4: more instruments for the bot, each validated independently. EURUSD MTF v2 rules are never assumed to work on
 * another market: every instrument needs its own broker history, its own backtest on that history, written acceptance
 * criteria, the founder's typed approval, then demo validation. The founder/admin can disable automated trading on any
 * instrument at any time (the engine refuses new trades on a disabled instrument).
 */
const { classify } = require('./watch');
const ROOT = /^[A-Z0-9]{3,12}$/;
// Written acceptance criteria for a new instrument's backtest (all must pass before approval).
const CRITERIA = [
  ['months', 'At least 12 months of broker history tested', (r) => r.months >= 12, (r) => `${r.months.toFixed(1)} months`],
  ['trades', 'At least 30 trades', (r) => r.trades >= 30, (r) => `${r.trades} trades`],
  ['pf', 'Profit factor at least 1.20', (r) => r.pf != null && r.pf >= 1.2, (r) => (r.pf == null ? 'n/a' : r.pf.toFixed(2))],
  ['dd', 'Maximum drawdown at most 15%', (r) => r.dd != null && r.dd <= 15, (r) => (r.dd == null ? 'n/a' : r.dd.toFixed(1) + '%')],
  ['sl', 'Every trade had a stop loss and take profit', (r) => r.allSl, (r) => (r.allSl ? 'yes' : 'no')],
];

module.exports = function register(ctx) {
  const { route, db, json, readJson, bad, HttpError, limit, requireUser, logActivity, clientIp, engine, notifier, jobs } = ctx;
  const isAdmin = (u) => ['founder', 'admin'].includes(u.role);
  const admin = async (req) => { const u = await requireUser(req); if (!isAdmin(u)) throw new HttpError(403, 'Founder or admin only.'); return u; };
  const rootOf = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  async function labAccount(u) {
    const r = (await db.q(`SELECT a.*, e.symbol AS bot_symbol FROM trading_accounts a LEFT JOIN engine_settings e ON e.account_id = a.id
      WHERE a.user_id = $1 AND a.account_type = 'Demo' ORDER BY a.created_at LIMIT 1`, [u.id])).rows[0];
    if (!r) throw bad('Connect a demo MT5 account first: instrument research runs on demo history.');
    return r;
  }
  function measure(bt) {
    const r = bt.result || {}, from = Date.parse(r.from), to = Date.parse(r.to), tr = Array.isArray(r.trades) ? r.trades : [];
    const s = r.summary || {};
    return { months: isFinite(from) && isFinite(to) ? (to - from) / (30.44 * 86400000) : 0, trades: r.tradeCount || tr.length || 0,
      pf: s.pf != null ? Number(s.pf) : r.profitFactor != null ? Number(r.profitFactor) : null, dd: r.maxDrawdown != null ? Number(r.maxDrawdown) : null,
      allSl: tr.length > 0 && tr.every((t) => t.sl > 0 && t.tp > 0), winRate: s.winRate != null ? Number(s.winRate) : null, net: r.netProfit != null ? Number(r.netProfit) : null };
  }
  const check = (m) => CRITERIA.map(([id, label, f, v]) => ({ id, label, pass: !!f(m), value: v(m) }));

  // Everyone sees which instruments the bot may trade; founder/admin also see the research details.
  route('GET', /^\/api\/instruments$/, async (req, res) => {
    const u = await requireUser(req);
    limit('ins:' + u.id, 60, 60000);
    const rows = (await db.q('SELECT i.*, b.status AS bt_status, b.result AS bt_result, b.error AS bt_error, b.created_at AS bt_at FROM instruments i LEFT JOIN backtests b ON b.id = i.backtest_id ORDER BY (i.status = \'enabled\') DESC, i.symbol')).rows;
    let lab = null;
    if (isAdmin(u)) {
      const acc = await labAccount(u).catch(() => null);
      if (acc) {
        const h = (await db.q(`SELECT upper(substr(regexp_replace(symbol, '[^A-Za-z0-9]', '', 'g'), 1, 12)) AS s, symbol AS full, count(*)::int AS n, min(t) AS first, max(t) AS last FROM candles WHERE account_id = $1 GROUP BY symbol`, [acc.id])).rows;
        const f = (await db.q('SELECT * FROM research_feeds WHERE account_id = $1', [acc.id])).rows;
        lab = { account: acc.login, botSymbol: acc.bot_symbol, history: h.map((x) => ({ root: rootOf(x.full), symbol: x.full, candles: x.n, from: x.first, to: x.last })), feeds: f };
      }
    }
    json(res, 200, { admin: isAdmin(u), criteria: CRITERIA.map(([id, label]) => ({ id, label })), lab,
      instruments: rows.map((i) => {
        const bt = i.bt_status ? { status: i.bt_status, error: i.bt_error, at: i.bt_at, ...(i.bt_status === 'done' ? (() => { const m = measure({ result: i.bt_result }); return { measures: m, checks: check(m) }; })() : {}) } : null;
        return { symbol: i.symbol, name: i.name, category: i.category, strategy: i.strategy, status: i.status, approvedAt: i.approved_at, enabledAt: i.enabled_at, disabledAt: i.disabled_at, notes: i.notes,
          criteria: i.criteria, backtest: isAdmin(u) ? bt : bt && bt.measures ? { status: bt.status, measures: bt.measures } : null, backtestId: isAdmin(u) ? i.backtest_id : undefined };
      }) });
  });

  route('POST', /^\/api\/instruments$/, async (req, res) => {
    const u = await admin(req);
    const b = await readJson(req);
    const root = rootOf(b.symbol);
    if (!ROOT.test(root)) throw bad('Give the instrument name, for example GBPUSD or XAUUSD.');
    const acc = await labAccount(u);
    const ms = (await db.q(`SELECT symbol, description, category FROM market_symbols WHERE account_id = $1 AND upper(regexp_replace(symbol, '[^A-Za-z0-9]', '', 'g')) LIKE $2 ORDER BY length(symbol) LIMIT 1`, [acc.id, root + '%'])).rows[0];
    await db.q(`INSERT INTO instruments (symbol, name, category) VALUES ($1, $2, $3) ON CONFLICT (symbol) DO NOTHING`, [root, ms ? ms.description : null, ms ? ms.category : classify(root, '')]);
    logActivity(u.id, `Added ${root} to instrument research`, clientIp(req));
    json(res, 201, { ok: true, symbol: root });
  });

  async function inst(sym) {
    const root = rootOf(sym);
    const i = (await db.q('SELECT * FROM instruments WHERE symbol = $1', [root])).rows[0];
    if (!i) throw new HttpError(404, 'Instrument not found. Add it first.');
    return i;
  }

  // Ask for broker history: a TEMPOFX Trader on that instrument's chart (same trading key) uploads it and never trades it.
  route('POST', /^\/api\/instruments\/([A-Za-z0-9]+)\/history$/, async (req, res, m) => {
    const u = await admin(req);
    const b = await readJson(req);
    const i = await inst(m[1]), acc = await labAccount(u);
    if (acc.bot_symbol && rootOf(acc.bot_symbol) === i.symbol) throw bad(`${i.symbol} is the bot's own instrument: use Backtesting → Upload history.`);
    const months = Math.max(1, Math.min(24, Math.round(Number(b.months) || 18)));
    await db.q(`INSERT INTO research_feeds (account_id, symbol, months) VALUES ($1, $2, $3) ON CONFLICT (account_id, symbol) DO UPDATE SET months = EXCLUDED.months, requested_at = now(), done_at = NULL`, [acc.id, i.symbol, months]);
    logActivity(u.id, `Requested ${months} months of ${i.symbol} history for research`, clientIp(req));
    json(res, 200, { ok: true, months, steps: [`In MT5 open a new ${i.symbol} chart (File → New Chart).`, 'Drag TEMPOFX Trader 1.2 onto it and paste the same trading key you use for the bot.', `It uploads ${months} months of ${i.symbol} M5 history and never trades ${i.symbol}. When it finishes you get a notification.`] });
  });

  route('POST', /^\/api\/instruments\/([A-Za-z0-9]+)\/backtest$/, async (req, res, m) => {
    const u = await admin(req);
    limit('insbt:' + u.id, 10, 60 * 60 * 1000);
    const b = await readJson(req);
    const i = await inst(m[1]), acc = await labAccount(u);
    const h = (await db.q(`SELECT symbol, count(*)::int AS n FROM candles WHERE account_id = $1 AND upper(regexp_replace(symbol, '[^A-Za-z0-9]', '', 'g')) LIKE $2 GROUP BY symbol ORDER BY 2 DESC LIMIT 1`, [acc.id, i.symbol + '%'])).rows[0];
    if (!h || h.n < 8000) throw bad(`Not enough ${i.symbol} history yet (${h ? h.n : 0} M5 candles; at least 8,000 needed). Collect history first.`);
    const running = await db.q(`SELECT 1 FROM backtests WHERE account_id = $1 AND status IN ('queued','running') AND created_at > now() - interval '10 minutes'`, [acc.id]);
    if (running.rowCount) throw bad('A backtest is already running. Wait for it to finish.');
    const settings = await notifier.settingsFor(u.id);
    const V2 = require('./strategy_v2'), params = { ...V2.V2_DEFAULTS };
    const risk = { riskPct: 0.5, maxDaily: 2, maxDD: 8, maxSpread: 99, sessStart: '00:00', sessEnd: '23:59', onePerSymbol: true }; // spread judged by the strategy's own spread-to-stop rule on every market
    const opts = { equity: 10000, commissionPerLot: 0, months: Math.max(12, Math.min(24, Number(b.months) || 18)), tz: jobs.tzOf(settings) };
    const ins = await db.q(`INSERT INTO backtests (user_id, account_id, symbol, params, params_hash, risk, opts) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [u.id, acc.id, i.symbol, JSON.stringify(params), 'instrument:' + i.symbol, JSON.stringify(risk), JSON.stringify(opts)]);
    const id = ins.rows[0].id;
    await db.q(`UPDATE instruments SET backtest_id = $2, status = CASE WHEN status IN ('not_tested','history') THEN 'backtested' ELSE status END, updated_at = now() WHERE symbol = $1`, [i.symbol, id]);
    setImmediate(() => engine.runBacktest(id).catch((e) => console.error('Instrument backtest failed', e.message)));
    logActivity(u.id, `Started the ${i.symbol} MTF v2 backtest on broker history`, clientIp(req));
    json(res, 202, { id });
  });

  route('POST', /^\/api\/instruments\/([A-Za-z0-9]+)\/approve$/, async (req, res, m) => {
    const u = await admin(req);
    const b = await readJson(req);
    const i = await inst(m[1]);
    if (String(b.confirm || '') !== `APPROVE ${i.symbol}`) throw bad(`Type APPROVE ${i.symbol} to approve it.`);
    const bt = i.backtest_id && (await db.q('SELECT * FROM backtests WHERE id = $1', [i.backtest_id])).rows[0];
    if (!bt || bt.status !== 'done') throw bad('Run its backtest first and wait for it to finish.');
    if (rootOf(bt.symbol) !== i.symbol) throw bad('That backtest is for another instrument.');
    const c = check(measure(bt));
    const failed = c.filter((x) => !x.pass);
    if (failed.length) throw bad(`Not approved: ${failed.map((x) => `${x.label} (${x.value})`).join('; ')}. The strategy is not shown to work on ${i.symbol}.`);
    await db.q(`UPDATE instruments SET status = 'approved', criteria = $2, approved_by = $3, approved_at = now(), updated_at = now() WHERE symbol = $1`, [i.symbol, JSON.stringify(c), u.id]);
    logActivity(u.id, `Approved ${i.symbol} for demo validation (backtest ${String(bt.id).slice(0, 8)})`, clientIp(req));
    json(res, 200, { ok: true, criteria: c });
  });

  route('POST', /^\/api\/instruments\/([A-Za-z0-9]+)\/(enable|disable)$/, async (req, res, m) => {
    const u = await admin(req);
    const i = await inst(m[1]), on = m[2] === 'enable';
    if (on && !i.approved_at) throw bad(`${i.symbol} has not been approved: its backtest must pass every acceptance criterion first.`);
    await db.q(`UPDATE instruments SET status = $2, ${on ? 'enabled_at = now()' : 'disabled_at = now()'}, updated_at = now() WHERE symbol = $1`, [i.symbol, on ? 'enabled' : 'disabled']);
    logActivity(u.id, `${on ? 'Enabled' : 'Disabled'} automated trading on ${i.symbol}`, clientIp(req));
    json(res, 200, { ok: true, status: on ? 'enabled' : 'disabled' });
  });

  return { CRITERIA, rootOf };
};
