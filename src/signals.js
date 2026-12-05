'use strict';
/*
 * Signal Centre (final scope, stage 2) and the three trading modes (stage 3).
 *
 * A signal is created only when the approved strategy finds a complete setup on the account's genuine MT5 candles.
 * Its life is recorded honestly:
 *   Automated:        active (order sent) → executed (MT5 filled it) → won / lost / breakeven from the real MT5 deals
 *   Manual Approval:  pending → the member approves (order goes to MT5 at the next M5 close) or declines, or it expires
 *   Signals Only:     active → won / lost tracked on the account's MT5 candles with the original stop and target
 *                     (no order ever exists; labelled "tracked on prices", never mixed with real trade results)
 *   rejected:         a complete setup that a risk limit stopped (the reason is kept)
 * The quality score is the strategy's transparent checklist (trend, structure, pullback, confirmation, target, session),
 * not a probability of profit.
 */
const ID = /^\d{1,18}$/;
const EXPIRY_MIN = 15;              // an entry is valid for three M5 candles
const TRACK_HOURS = 48;             // Signals Only: tracking ends after two days without stop or target
const MODES = ['signals', 'manual', 'auto'];
const MODE_LABEL = { signals: 'Signals only', manual: 'Manual approval', auto: 'Automated' };

module.exports = function register(ctx) {
  const { route, db, json, readJson, bad, HttpError, limit, requireUser, notifier, logActivity, clientIp } = ctx;
  let primaryAccount = null;          // set by the engine (same account choice and ownership check)
  const n = (v) => (v == null ? null : Number(v));
  const fx = (v, dg) => (v == null ? '—' : Number(v).toFixed(dg ?? 5));

  // Plain-language explanation of why the strategy took this setup, from the recorded analysis (never invented).
  function explain(r, side, dg) {
    const parts = [];
    const h = r.h1 || {}, m15 = r.m15 || {}, m5 = r.m5 || {}, t = r.target || {};
    if (r.engine === 'v2' || h.structure) {
      parts.push(`H1 trend ${side === 'BUY' ? 'up' : 'down'}: structure ${h.structure || 'n/a'}${h.lastBreak ? `, last ${h.lastBreak}` : ''}${h.ma != null ? `, price ${side === 'BUY' ? 'above' : 'below'} the 50 EMA (${fx(h.ma, dg)})` : ''}.`);
      if (m15.depth != null) parts.push(`M15 pullback ${m15.depth}% of the last swing${m15.held ? ', held the zone' : ''}${m15.rsi != null ? `, RSI ${m15.rsi}` : ''}.`);
      if (m5.confirm) parts.push(`M5 confirmation: ${m5.confirm}${m5.level != null ? ` at ${fx(m5.level, dg)}` : ''}${m5.closeStrength != null ? `, close strength ${m5.closeStrength}%` : ''}.`);
      if (t.why) parts.push(`Target: ${t.why}, reward-to-risk 1:${t.rr}.`);
      if (r.session) parts.push(`Session: ${r.session}.`);
    } else {
      for (const k of ['h1', 'm15', 'm5']) if (r[k] && r[k].reason) parts.push(r[k].reason + '.');
    }
    return parts.join(' ') || String(r.reason || '');
  }
  function invalidation(side, sl, tp, expires, dg) {
    const hhmm = new Date(expires).toISOString().slice(11, 16);
    return `Entry valid until ${hhmm} UTC. Invalid if price trades through the stop loss ${fx(sl, dg)} before entry, or reaches the target ${fx(tp, dg)} first. ` +
      `Cancelled if the H1 trend turns ${side === 'BUY' ? 'down' : 'up'}.`;
  }

  /* ---------- created by the engine ---------- */
  async function create({ acc, eng, decisionId, r, symbol, barTime, status, reason, extra = {}, digits }) {
    if (!r || !r.side || !(extra.entry > 0) || !(extra.sl > 0) || !(extra.tp > 0)) return null;
    const mode = MODES.includes(eng.exec_mode) ? eng.exec_mode : 'auto';
    const rr = Math.abs(extra.tp - extra.entry) / Math.abs(extra.entry - extra.sl);
    const expires = new Date(new Date(barTime).getTime() + (5 + EXPIRY_MIN) * 60000);
    const strategy = r.engine === 'v2' ? (eng.params && eng.params.version) || 'MTF v2' : 'Strategy v1';
    const q = await db.q(`INSERT INTO signals (account_id, user_id, decision_id, symbol, timeframe, strategy, params_version, mode, account_type, side, entry, sl, tp, rr, score, score_parts,
        volume, risk_money, digits, explanation, invalidation, status, status_reason, bar_time, expires_at)
      VALUES ($1,$2,$3,$4,'M5',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24) ON CONFLICT (decision_id) DO NOTHING RETURNING id`,
      [acc.id, acc.user_id, decisionId, symbol, strategy, eng.params_version, mode, acc.account_type, r.side, extra.entry, extra.sl, extra.tp, isFinite(rr) ? Math.round(rr * 100) / 100 : null,
        r.score ?? null, r.scoreParts ? JSON.stringify(r.scoreParts) : null, extra.volume ?? null, extra.riskMoney ?? null, digits ?? 5,
        explain(r, r.side, digits), invalidation(r.side, extra.sl, extra.tp, expires, digits), status, reason || null, barTime, expires]);
    const id = q.rowCount ? String(q.rows[0].id) : null;
    if (id && (status === 'pending' || status === 'active')) {
      const title = status === 'pending' ? `Signal waiting for your approval: ${r.side} ${symbol}` : mode === 'signals' ? `New signal: ${r.side} ${symbol}` : null;
      if (title) await notifier.notify({ userId: acc.user_id, accountId: acc.id, kind: 'bot', key: `sig:${id}`, severity: status === 'pending' ? 'warn' : 'info', title,
        body: `Entry ${fx(extra.entry, digits)} · stop loss ${fx(extra.sl, digits)} · take profit ${fx(extra.tp, digits)} · 1:${isFinite(rr) ? rr.toFixed(2) : '—'}${r.score != null ? ` · quality ${r.score}/100` : ''}. ` +
          (status === 'pending' ? `Approve or decline in the Signal Centre before ${expires.toISOString().slice(11, 16)} UTC.` : 'Signals only: no order is placed.'), data: { signal: id } }).catch(() => {});
    }
    return id;
  }

  // The Trader reported what MT5 did with an order.
  async function onResult(decisionId, ok, ticket, price, msg) {
    await db.q(`UPDATE signals SET status = CASE WHEN $2 THEN 'executed' ELSE 'failed' END, status_reason = $5, executed_at = now(), ticket = $3, fill_price = $4
      WHERE decision_id = $1 AND status IN ('active','pending','expired','failed')`, [decisionId, ok, ticket, price, msg || null]);
  }

  // Manual Approval: an approved order still waiting to be sent (to the Trader at the next M5 close).
  async function approvedFor(accountId) {
    return (await db.q(`SELECT s.*, d.id AS did, d.volume AS dvol, d.sl AS dsl, d.tp AS dtp FROM signals s JOIN engine_decisions d ON d.id = s.decision_id
      WHERE s.account_id = $1 AND s.status = 'pending' AND s.approved_at IS NOT NULL AND d.outcome = 'order' AND d.executed_at IS NULL ORDER BY s.approved_at LIMIT 1`, [accountId])).rows[0] || null;
  }
  async function expire(sig, why) {
    await db.q(`UPDATE signals SET status = 'expired', status_reason = $2 WHERE id = $1 AND status IN ('active','pending')`, [sig.id, why]);
    if (sig.decision_id) await db.q(`UPDATE engine_decisions SET outcome = 'expired', exec_message = $2 WHERE id = $1 AND outcome IN ('order','awaiting') AND executed_at IS NULL`, [sig.decision_id, why]);
  }

  /* ---------- lifecycle: expiry, real trade results, price tracking ---------- */
  async function sweep() {
    // 0. orders confirmed later from MT5 history (after a Trader restart, or by the Bridge)
    await db.q(`UPDATE signals s SET status = 'executed', executed_at = coalesce(s.executed_at, d.executed_at, now()), ticket = d.ticket, fill_price = coalesce(d.fill_price, s.fill_price)
      FROM engine_decisions d WHERE d.id = s.decision_id AND d.outcome = 'filled' AND d.ticket IS NOT NULL
        AND (s.status IN ('active','pending','expired','failed') OR (s.status = 'executed' AND s.ticket IS DISTINCT FROM d.ticket))`);
    // 1. entry windows that closed
    const late = (await db.q(`SELECT * FROM signals WHERE status IN ('active','pending') AND mode <> 'signals' AND expires_at < now() - interval '1 minute'`)).rows;
    for (const s of late) await expire(s, s.status === 'pending' ? (s.approved_at ? 'Approved, but MT5 did not take the order before the entry window closed' : 'Not approved before the entry window closed') : 'MT5 did not confirm the order before the entry window closed');
    // 2. executed trades that MT5 has closed (real deals, the whole position)
    const ex = (await db.q(`SELECT s.*, c.t, c.net, c.price AS exit_price FROM signals s
      JOIN LATERAL (
        SELECT max(d.deal_time) FILTER (WHERE d.entry IN (1,3)) AS t, sum(d.profit + d.commission + d.swap + d.fee) AS net,
               (array_agg(d.price ORDER BY d.deal_time DESC) FILTER (WHERE d.entry IN (1,3)))[1] AS price
        FROM account_deals d WHERE d.account_id = s.account_id AND d.position_id IN (
          SELECT s.ticket UNION SELECT x.position_id FROM account_deals x WHERE x.account_id = s.account_id AND (x.order_id = s.ticket OR x.ticket = s.ticket) AND x.position_id IS NOT NULL)
      ) c ON c.t IS NOT NULL
      WHERE s.status = 'executed' AND s.ticket IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM account_positions p WHERE p.account_id = s.account_id AND p.ticket = s.ticket)`)).rows;
    for (const s of ex) {
      const entry = n(s.fill_price) || n(s.entry), risk = Math.abs(entry - n(s.sl)), dir = s.side === 'BUY' ? 1 : -1;
      const R = risk > 0 && s.exit_price != null ? Math.round(((n(s.exit_price) - entry) * dir / risk) * 100) / 100 : null;
      const st = R == null ? (n(s.net) > 0 ? 'won' : n(s.net) < 0 ? 'lost' : 'breakeven') : R >= 0.1 ? 'won' : R <= -0.1 ? 'lost' : 'breakeven';
      await db.q(`UPDATE signals SET status = $2, closed_at = $3, exit_price = $4, result_r = $5, net = $6, outcome_source = 'trade' WHERE id = $1 AND status = 'executed'`,
        [s.id, st, s.t, s.exit_price, R, s.net]);
    }
    // 3. Signals Only: stop or target reached on the account's MT5 M5 candles (stop checked first when both are in one candle)
    const tr = (await db.q(`SELECT s.*, coalesce(sp.gmt_offset, 0) AS off FROM signals s LEFT JOIN symbol_specs sp ON sp.account_id = s.account_id AND sp.symbol = s.symbol
      WHERE s.status = 'active' AND s.mode = 'signals'`)).rows;
    for (const s of tr) {
      const from = Math.floor(new Date(s.bar_time).getTime() / 1000) + Number(s.off) + 300;
      const c = (await db.q('SELECT t, h, l, c FROM candles WHERE account_id = $1 AND symbol = $2 AND t >= $3 ORDER BY t LIMIT 2000', [s.account_id, s.symbol, from])).rows;
      const sl = n(s.sl), tp = n(s.tp), entry = n(s.entry), risk = Math.abs(entry - sl);
      let hit = null;
      for (const k of c) {
        const hi = n(k.h), lo = n(k.l);
        if (s.side === 'BUY' ? lo <= sl : hi >= sl) { hit = { st: 'lost', px: sl, t: k.t }; break; }
        if (s.side === 'BUY' ? hi >= tp : lo <= tp) { hit = { st: 'won', px: tp, t: k.t }; break; }
      }
      if (hit) {
        const R = risk > 0 ? Math.round((((hit.px - entry) * (s.side === 'BUY' ? 1 : -1)) / risk) * 100) / 100 : null;
        await db.q(`UPDATE signals SET status = $2, closed_at = to_timestamp($3), exit_price = $4, result_r = $5, outcome_source = 'price', status_reason = $6 WHERE id = $1 AND status = 'active'`,
          [s.id, hit.st, Number(hit.t) - Number(s.off) + 300, hit.px, R, hit.st === 'won' ? 'Target reached on MT5 prices (no trade was placed)' : 'Stop loss reached on MT5 prices (no trade was placed)']);
      } else if (Date.now() - new Date(s.created_at).getTime() > TRACK_HOURS * 3600000) {
        await db.q(`UPDATE signals SET status = 'expired', status_reason = $2 WHERE id = $1 AND status = 'active'`, [s.id, `Neither the stop loss nor the target was reached within ${TRACK_HOURS} hours`]);
      }
    }
    return { expired: late.length, closed: ex.length, tracked: tr.length };
  }
  if (process.env.JOBS !== 'off') setInterval(() => sweep().catch((e) => console.error('signal sweep', e.message)), 60000).unref();

  /* ---------- for the member ---------- */
  const out = (s) => ({ id: String(s.id), symbol: s.symbol, timeframe: s.timeframe, strategy: s.strategy, mode: s.mode, modeLabel: MODE_LABEL[s.mode], accountType: s.account_type,
    side: s.side, entry: n(s.entry), sl: n(s.sl), tp: n(s.tp), rr: n(s.rr), score: n(s.score), scoreParts: s.score_parts, volume: n(s.volume), riskMoney: n(s.risk_money), digits: s.digits,
    explanation: s.explanation, invalidation: s.invalidation, status: s.status, reason: s.status_reason, barTime: s.bar_time, createdAt: s.created_at, expiresAt: s.expires_at,
    approvedAt: s.approved_at, executedAt: s.executed_at, ticket: s.ticket == null ? null : String(s.ticket), fillPrice: n(s.fill_price), closedAt: s.closed_at, exitPrice: n(s.exit_price),
    resultR: n(s.result_r), net: n(s.net), source: s.outcome_source });
  const VIEWS = { active: `status IN ('active','pending','executed')`, closed: `status IN ('won','lost','breakeven')`, expired: `status IN ('expired','declined','failed')`, rejected: `status = 'rejected'`, all: 'true' };

  /* ---------- real accounts while real-money execution is locked: TEMPOFX strategy signals, information only ----------
   * A member's real account cannot place orders until TEMPOFX releases live trading AND the member authorises that account.
   * Until then its Signal Centre shows the signals of the certified strategy (founder-approved MTF v2, generated on the
   * TEMPOFX demo feed). Only the strategy's own fields are shown: entry, stop, target, explanation, status and R result.
   * Never the source account's lots, money, tickets, approvals or risk-limit rejections. Nothing can be approved or executed. */
  const LIVE_ON = () => String(process.env.LIVE_TRADING || 'off').toLowerCase() === 'on';
  async function feedOf(acc) {
    if (!acc || acc.account_type !== 'Real') return { id: acc && acc.id, shared: false };
    const e = (await db.q('SELECT mode, live_authorised_at, live_withdrawn_at FROM engine_settings WHERE account_id = $1', [acc.id])).rows[0];
    if (LIVE_ON() && e && e.mode === 'live' && e.live_authorised_at && !e.live_withdrawn_at) return { id: acc.id, shared: false };
    const src = (await db.q(`SELECT e.account_id, e.params->>'version' AS version FROM engine_settings e JOIN users u ON u.id = e.user_id
      WHERE u.role = 'founder' AND e.params->>'engine' = 'v2' AND e.approved_backtest_id IS NOT NULL ORDER BY e.approved_at DESC LIMIT 1`)).rows[0];
    return { id: src ? src.account_id : null, shared: true, version: src ? src.version : null };
  }
  const SHARED_VIEWS = { ...VIEWS, rejected: 'false', all: `status <> 'rejected'` };
  const SHARED_STATUS = { pending: 'active', executed: 'active', declined: 'expired', failed: 'expired' };
  const SHARED_REASON = { active: 'Entry window open: information only, no order is placed', expired: 'The entry window closed', won: 'Target reached', lost: 'Stop loss reached', breakeven: 'Closed at break-even' };
  const sharedOut = (s, acc) => {
    const o = out(s), st = SHARED_STATUS[o.status] || o.status;
    return { ...o, mode: 'signals', modeLabel: 'Signals only', accountType: acc.account_type, status: st, reason: SHARED_REASON[st] || null, shared: true,
      volume: null, riskMoney: null, approvedAt: null, executedAt: null, ticket: null, fillPrice: null, net: null };
  };
  const sharedNote = () => LIVE_ON()
    ? 'Signals from the TEMPOFX certified strategy, for information only: no order is placed on this real account until you finish the live steps on the Bot page and type START LIVE. Past results do not promise future results.'
    : 'Signals from the TEMPOFX certified strategy, for information only. Real-money execution is locked by TEMPOFX, so no order is placed on your real account. Past results do not promise future results.';

  route('GET', /^\/api\/signals$/, async (req, res) => {
    const u = await requireUser(req);
    limit('sig:' + u.id, 120, 60000);
    const acc = await primaryAccount(u, req);
    const url = new URL(req.url, 'http://x'), view = VIEWS[url.searchParams.get('view')] ? url.searchParams.get('view') : 'active';
    const before = ID.test(url.searchParams.get('before') || '') ? url.searchParams.get('before') : null;
    const f = await feedOf(acc);
    if (f.shared) {
      const V = SHARED_VIEWS;
      const r = f.id ? await db.q(`SELECT * FROM signals WHERE account_id = $1 AND ${V[view]} ${before ? 'AND id < $2' : ''} ORDER BY id DESC LIMIT 50`, before ? [f.id, before] : [f.id]) : { rows: [] };
      const counts = f.id ? (await db.q(`SELECT count(*) FILTER (WHERE ${V.active})::int AS active, 0 AS pending, count(*) FILTER (WHERE ${V.closed})::int AS closed,
        count(*) FILTER (WHERE ${V.expired})::int AS expired, 0 AS rejected FROM signals WHERE account_id = $1`, [f.id])).rows[0] : { active: 0, pending: 0, closed: 0, expired: 0, rejected: 0 };
      return json(res, 200, { view, counts, mode: 'signals', modeLabel: 'Signals only', state: 'off', botSymbol: 'EURUSD', shared: true, execution_locked: true, live_enabled: LIVE_ON(),
        source: `TEMPOFX certified strategy${f.version ? ' (' + f.version + ')' : ''}`, note: sharedNote(), signals: r.rows.map((x) => sharedOut(x, acc)) });
    }
    const r = await db.q(`SELECT * FROM signals WHERE account_id = $1 AND ${VIEWS[view]} ${before ? 'AND id < $2' : ''} ORDER BY id DESC LIMIT 50`, before ? [acc.id, before] : [acc.id]);
    const counts = (await db.q(`SELECT count(*) FILTER (WHERE ${VIEWS.active})::int AS active, count(*) FILTER (WHERE status = 'pending' AND approved_at IS NULL)::int AS pending,
      count(*) FILTER (WHERE ${VIEWS.closed})::int AS closed, count(*) FILTER (WHERE ${VIEWS.expired})::int AS expired, count(*) FILTER (WHERE ${VIEWS.rejected})::int AS rejected FROM signals WHERE account_id = $1`, [acc.id])).rows[0];
    const eng = (await db.q('SELECT exec_mode, state, symbol FROM engine_settings WHERE account_id = $1', [acc.id])).rows[0] || {};
    json(res, 200, { view, counts, mode: eng.exec_mode || 'auto', modeLabel: MODE_LABEL[eng.exec_mode || 'auto'], state: eng.state || 'off', botSymbol: eng.symbol || null, signals: r.rows.map(out) });
  });

  // Setups the strategy found but its quality rules or a risk limit turned down, with the reason (from the decision log).
  route('GET', /^\/api\/signals\/rejected$/, async (req, res) => {
    const u = await requireUser(req);
    limit('sigr:' + u.id, 60, 60000);
    const acc = await primaryAccount(u, req);
    if ((await feedOf(acc)).shared) return json(res, 200, { items: [], shared: true }); // the source account's own risk-limit decisions are never shown
    const r = await db.q(`SELECT id, symbol, bar_time, created_at, outcome, side, stage, reason, entry, sl, tp, (analysis->>'score')::numeric AS score FROM engine_decisions
      WHERE account_id = $1 AND (outcome = 'rejected' OR (outcome = 'no_setup' AND stage IN ('score','target'))) ORDER BY created_at DESC LIMIT 100`, [acc.id]);
    json(res, 200, { items: r.rows.map((d) => ({ id: String(d.id), symbol: d.symbol, barTime: d.bar_time, at: d.created_at, by: d.outcome === 'rejected' ? 'risk' : d.stage === 'score' ? 'quality' : 'target',
      side: d.side, reason: d.reason, entry: n(d.entry), sl: n(d.sl), tp: n(d.tp), score: n(d.score) })) });
  });

  route('GET', /^\/api\/signals\/stats$/, async (req, res) => {
    const u = await requireUser(req);
    limit('sigs:' + u.id, 60, 60000);
    const acc0 = await primaryAccount(u, req), f = await feedOf(acc0), acc = { id: f.id };
    if (!acc.id) return json(res, 200, { bySymbol: [], byTimeframe: [], byStrategy: [], byMode: [], lifecycle: {}, shared: f.shared, note: sharedNote() });
    const group = async (col) => (await db.q(`SELECT ${col} AS k, outcome_source AS src, count(*)::int AS n, count(*) FILTER (WHERE status = 'won')::int AS won, count(*) FILTER (WHERE status = 'lost')::int AS lost,
        count(*) FILTER (WHERE status = 'breakeven')::int AS be, round(coalesce(sum(result_r), 0), 2) AS sum_r, round(avg(result_r), 2) AS avg_r, round(coalesce(sum(net), 0), 2) AS net
      FROM signals WHERE account_id = $1 AND status IN ('won','lost','breakeven') GROUP BY 1, 2 ORDER BY 1, 2`, [acc.id])).rows.map((x) => ({ key: x.k, source: x.src, n: x.n, won: x.won, lost: x.lost, breakeven: x.be,
        winRate: x.n ? Math.round((x.won / x.n) * 1000) / 10 : null, sumR: n(x.sum_r), avgR: n(x.avg_r), net: x.src === 'trade' && !f.shared ? n(x.net) : null }));
    const life = (await db.q(`SELECT status, count(*)::int AS n FROM signals WHERE account_id = $1 GROUP BY 1`, [acc.id])).rows;
    if (f.shared) {
      const L = {}; for (const x of life) if (x.status !== 'rejected') { const k = SHARED_STATUS[x.status] || x.status; L[k] = (L[k] || 0) + x.n; }
      return json(res, 200, { bySymbol: await group('symbol'), byTimeframe: await group('timeframe'), byStrategy: await group('strategy'), byMode: [], lifecycle: L, shared: true, note: sharedNote() });
    }
    json(res, 200, { bySymbol: await group('symbol'), byTimeframe: await group('timeframe'), byStrategy: await group('strategy'), byMode: await group('mode'),
      lifecycle: Object.fromEntries(life.map((x) => [x.status, x.n])),
      note: 'Results from real MT5 trades and results tracked on MT5 prices (Signals only, no trade placed) are shown separately. Past results do not promise future results.' });
  });

  // Founder/admin: run the signal lifecycle now (it also runs every minute by itself).
  route('POST', /^\/api\/admin\/signals\/sweep$/, async (req, res) => {
    const u = await requireUser(req);
    if (!['founder', 'admin'].includes(u.role)) throw new HttpError(403, 'Founder or admin only.');
    json(res, 200, await sweep());
  });
  async function ownSignal(u, req, id) {
    if (!ID.test(id)) throw bad('Invalid signal.');
    const acc = await primaryAccount(u, req);
    const s = (await db.q('SELECT * FROM signals WHERE id = $1 AND account_id = $2', [id, acc.id])).rows[0];
    if (!s) throw new HttpError(404, 'Signal not found.');
    return { acc, s };
  }
  route('POST', /^\/api\/signals\/(\d+)\/approve$/, async (req, res, m) => {
    const u = await requireUser(req);
    limit('siga:' + u.id, 30, 60000);
    const b = await readJson(req);
    const { acc, s } = await ownSignal(u, req, m[1]);
    if (s.status !== 'pending' || s.approved_at) throw bad(s.approved_at ? 'Already approved: the order goes to MT5 at the next M5 candle close.' : 'This signal is no longer waiting for approval.');
    if (new Date(s.expires_at) < new Date()) { await expire(s, 'Not approved before the entry window closed'); throw bad('The entry window has closed. The signal expired.'); }
    const eng = (await db.q('SELECT state, exec_mode FROM engine_settings WHERE account_id = $1', [acc.id])).rows[0];
    if (!eng || eng.state !== 'running') throw bad('Start the bot first: approved orders are sent by the running TEMPOFX Trader.');
    if (eng.exec_mode !== 'manual') throw bad('This account is not in Manual approval mode.');
    if (String(b.confirm || '') !== 'APPROVE') throw bad('Type APPROVE to send this order to MT5.');
    const d = await db.q(`UPDATE engine_decisions SET outcome = 'order' WHERE id = $1 AND account_id = $2 AND outcome = 'awaiting' AND executed_at IS NULL`, [s.decision_id, acc.id]);
    if (!d.rowCount) throw bad('This signal can no longer be approved.');
    await db.q('UPDATE signals SET approved_at = now(), approved_by = $2, status_reason = $3 WHERE id = $1', [s.id, u.id, 'Approved: sent to MT5 at the next M5 candle close']);
    logActivity(u.id, `Approved signal #${s.id} ${s.side} ${s.symbol} on account #${acc.login}`, clientIp(req));
    json(res, 200, { ok: true, message: 'Approved. The TEMPOFX Trader sends it to MT5 at the next M5 candle close (within 5 minutes), after checking the price is still valid.' });
  });
  route('POST', /^\/api\/signals\/(\d+)\/decline$/, async (req, res, m) => {
    const u = await requireUser(req);
    limit('sigd:' + u.id, 30, 60000);
    const { acc, s } = await ownSignal(u, req, m[1]);
    if (s.status !== 'pending' || s.approved_at) throw bad('This signal is no longer waiting for approval.');
    await db.q(`UPDATE signals SET status = 'declined', status_reason = 'Declined by you' WHERE id = $1`, [s.id]);
    await db.q(`UPDATE engine_decisions SET outcome = 'declined', exec_message = 'Declined by the member' WHERE id = $1 AND outcome = 'awaiting'`, [s.decision_id]);
    logActivity(u.id, `Declined signal #${s.id} ${s.side} ${s.symbol} on account #${acc.login}`, clientIp(req));
    json(res, 200, { ok: true });
  });

  // Overview "at a glance": the member's own bot, signals, Academy, plan and prop challenges in one small answer.
  route('GET', /^\/api\/glance$/, async (req, res) => {
    const u = await requireUser(req);
    limit('glance:' + u.id, 60, 60000);
    const acc = await primaryAccount(u, req).catch(() => null);
    const f = acc ? await feedOf(acc) : { shared: false };
    if (acc && f.shared) {
      const c = f.id ? (await db.q(`SELECT count(*) FILTER (WHERE status IN ('active','pending','executed'))::int AS active, 0 AS pending,
        count(*) FILTER (WHERE status IN ('won','lost','breakeven'))::int AS closed, count(*) FILTER (WHERE status = 'won')::int AS won FROM signals WHERE account_id = $1`, [f.id])).rows[0] : null;
      const R = ctx.academy ? await ctx.academy.readinessOf(u.id).catch(() => null) : null;
      const sub = ctx.billing ? await ctx.billing.current(u.id).catch(() => null) : null;
      const prop = (await db.q(`SELECT count(*) FILTER (WHERE status = 'active')::int AS active FROM prop_challenges WHERE user_id = $1`, [u.id])).rows[0];
      return json(res, 200, { account: { login: acc.login, type: acc.account_type, purpose: acc.purpose, broker: acc.broker },
        bot: { state: 'off', mode: 'signals', modeLabel: 'Signals only', locked: true, symbol: 'EURUSD', lastTick: null, lastPoll: null, pausedReason: null,
          lastDecision: { outcome: 'locked', reason: 'Real account: read-only connection and TEMPOFX signals. Real-money execution is locked by TEMPOFX.', at: null } },
        signals: c, shared: true, academy: R ? { essentialDone: R.essentialDone, essentialTotal: R.essentialTotal, disclosure: R.disclosure } : null,
        plan: sub ? { name: sub.plan_name, end: sub.current_end, status: sub.status } : { name: ctx.billing && ctx.billing.ENFORCE() ? 'Free' : 'Founding member · all features' },
        prop: { active: prop.active } });
    }
    const eng = acc ? (await db.q('SELECT state, exec_mode, symbol, last_tick_at, last_poll_at, paused_reason FROM engine_settings WHERE account_id = $1', [acc.id])).rows[0] : null;
    const c = acc ? (await db.q(`SELECT count(*) FILTER (WHERE status IN ('active','pending','executed'))::int AS active, count(*) FILTER (WHERE status = 'pending' AND approved_at IS NULL)::int AS pending,
      count(*) FILTER (WHERE status IN ('won','lost','breakeven'))::int AS closed, count(*) FILTER (WHERE status = 'won')::int AS won FROM signals WHERE account_id = $1`, [acc.id])).rows[0] : null;
    const last = acc ? (await db.q(`SELECT outcome, reason, created_at FROM engine_decisions WHERE account_id = $1 ORDER BY id DESC LIMIT 1`, [acc.id])).rows[0] : null;
    const R = ctx.academy ? await ctx.academy.readinessOf(u.id).catch(() => null) : null;
    const sub = ctx.billing ? await ctx.billing.current(u.id).catch(() => null) : null;
    const prop = (await db.q(`SELECT count(*) FILTER (WHERE status = 'active')::int AS active FROM prop_challenges WHERE user_id = $1`, [u.id])).rows[0];
    json(res, 200, { account: acc ? { login: acc.login, type: acc.account_type, purpose: acc.purpose } : null,
      bot: eng ? { state: eng.state, mode: eng.exec_mode, modeLabel: MODE_LABEL[eng.exec_mode] || 'Automated', symbol: eng.symbol, lastTick: eng.last_tick_at, lastPoll: eng.last_poll_at, pausedReason: eng.paused_reason,
        lastDecision: last ? { outcome: last.outcome, reason: last.reason, at: last.created_at } : null } : null,
      signals: c, academy: R ? { essentialDone: R.essentialDone, essentialTotal: R.essentialTotal, disclosure: R.disclosure } : null,
      plan: sub ? { name: sub.plan_name, end: sub.current_end, status: sub.status } : { name: ctx.billing && ctx.billing.ENFORCE() ? 'Free' : 'Founding member · all features' },
      prop: { active: prop.active } });
  });

  return { create, onResult, approvedFor, expire, sweep, MODES, MODE_LABEL, setAccount: (f) => { primaryAccount = f; } };
};
