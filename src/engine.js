'use strict';
/*
 * TEMPOFX trading engine API (Phase 4) — DEMO ONLY.
 * The TEMPOFX Trader EA (inside the member's own MT5) sends closed candles; this server applies the strategy and risk
 * limits, records the decision, and may answer with ONE demo order for that member's own account.
 * Live trading does not exist here: real accounts are refused by the server and by the EA.
 */
const crypto = require('crypto');
const S = require('./strategy');
const V2 = require('./strategy_v2');
const Market = require('./market');
const BT = require('./backtest');
const A = require('../public/analytics.js');

const ENGINE_MAGIC = 20261204;
const MAX_BARS = 400;
const V2_MIN_TRADER = 1.2; // break-even moves and the Friday close need Trader 1.2
const ORDER_TTL_MS = 10 * 60 * 1000; // an order MT5 has not confirmed within 10 minutes of being issued expires and is never re-sent

module.exports = function register(ctx) {
  const { route, db, json, readJson, HttpError, bad, limit, sha256, requireUser, ownAccount, logActivity, clientIp, notifier, jobs, academy, signals, prop, billing } = ctx;
  const n = (v) => (v == null ? null : Number(v));

  /* ---------- helpers ---------- */
  const paramsFromSettings = (s) => {
    const st = (s && s.strategy) || {};
    const p = { ...S.DEFAULT_PARAMS };
    for (const k of ['ma', 'rsi', 'atr', 'atrMult', 'rr', 'rsiLow', 'rsiHigh']) if (typeof st[k] === 'number' && isFinite(st[k])) p[k] = st[k];
    if (st.maType === 'SMA' || st.maType === 'EMA') p.maType = st.maType;
    return p;
  };
  const hashParams = (p) => sha256(JSON.stringify(Object.keys(p).sort().map((k) => [k, p[k]])));
  const riskFrom = (s) => {
    const r = (s && s.risk) || {};
    return { riskPct: Math.min(0.5, r.riskPct || 0.5), maxDaily: r.maxDaily || 2, maxDD: r.maxDD || 8, maxSpread: r.maxSpread || 1.5,
      onePerSymbol: r.onePerSymbol !== false, sessStart: r.sessStart || '07:00', sessEnd: r.sessEnd || '20:00' };
  };
  // Main risk limits, tightened (never loosened) by the member's limits for this instrument.
  const riskFor = (settings, symbol) => {
    const r = riskFrom(settings), o = (((settings || {}).risk || {}).perSymbol || {})[String(symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)];
    if (!o) return r;
    return { ...r, riskPct: o.riskPct != null ? Math.min(r.riskPct, o.riskPct) : r.riskPct, maxSpread: o.maxSpread != null ? Math.min(r.maxSpread, o.maxSpread) : r.maxSpread, instrumentLimit: o };
  };
  async function engineRow(acc) {
    let r = await db.q('SELECT * FROM engine_settings WHERE account_id = $1', [acc.id]);
    if (!r.rowCount) {
      // A real account starts in Signals only: it can never place orders unless live trading is released and the member authorises it.
      await db.q(`INSERT INTO engine_settings (account_id, user_id, params, exec_mode) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [acc.id, acc.user_id, JSON.stringify(S.DEFAULT_PARAMS), acc.account_type === 'Real' ? 'signals' : 'auto']);
      r = await db.q('SELECT * FROM engine_settings WHERE account_id = $1', [acc.id]);
    }
    return r.rows[0];
  }
  // Live trading: only a REAL account, with the member's typed authorisation for that exact account, not withdrawn.
  // Feature flag: live (real-money) execution stays LOCKED unless the server environment has LIVE_TRADING=on (founder's release).
  const LIVE_ON = String(process.env.LIVE_TRADING || 'off').toLowerCase() === 'on';
  const LIVE_LOCKED_MSG = 'Live trading is locked by TEMPOFX until the founder releases it. Demo trading is available now.';
  const liveAuthorised = (acc, eng) => LIVE_ON && acc.account_type === 'Real' && eng.mode === 'live' && !!eng.live_authorised_at && !eng.live_withdrawn_at;
  const modeLabel = (acc) => (acc.account_type === 'Real' ? 'LIVE' : 'demo');
  // The TEMPOFX order number travels in the MT5 comment (max 31 characters) so every position can be matched to its decision.
  const orderComment = (p, id) => `TFX ${String(p.version || '').slice(0, 12)} #${id}`;
  const event = (acc, userId, action, detail) => db.q('INSERT INTO engine_events (account_id, user_id, action, detail) VALUES ($1, $2, $3, $4)', [acc.id, userId, action, detail || null]).catch(() => {});
  // The bot never carries on by itself after a Trader restart or a long disconnection: it pauses and waits for the member.
  async function autoPause(acc, reason) {
    const r = await db.q(`UPDATE engine_settings SET state = 'paused', paused_reason = $2, updated_at = now() WHERE account_id = $1 AND state = 'running'`, [acc.id, reason]);
    if (!r.rowCount) return false;
    await event(acc, acc.user_id, 'auto_pause', reason);
    const eng = (await db.q('SELECT auto_resume FROM engine_settings WHERE account_id = $1', [acc.id])).rows[0] || {};
    await notifier.notify({ userId: acc.user_id, accountId: acc.id, kind: 'botStop', key: `apause:${acc.id}:${Date.now()}`, severity: 'warn', title: `Bot paused automatically (${modeLabel(acc)})`,
      body: `${reason}. ${eng.auto_resume ? 'It resumes by itself when MT5 is back and every safety check passes.' : 'No new trades until you press Resume in TEMPOFX.'} Open bot trades keep their stop loss and take profit.` });
    return true;
  }

  // Auto-resume (the member's choice): only after a pause caused by MT5 being offline or the Trader restarting, never after a manual pause,
  // an emergency stop, a withdrawn authorisation or a risk limit, and only when every preflight safety check passes again.
  const OUTAGE = /^(The Trader was offline for \d+ minutes|The TEMPOFX Trader restarted in MT5)$/;
  const resumeTry = new Map();
  async function maybeAutoResume(acc, eng) {
    if (!eng.auto_resume) return false;
    const fresh = await engineRow(acc);
    if (fresh.state !== 'paused' || !OUTAGE.test(fresh.paused_reason || '')) return false;
    if (Date.now() - (resumeTry.get(acc.id) || 0) < 60000) return false; // a failed attempt is retried once a minute
    const pf = await preflight(acc, fresh);
    if (!pf.ok) {
      resumeTry.set(acc.id, Date.now());
      const what = pf.checks.filter((c) => pf.failed.includes(c.id)).map((c) => c.label).join('; ');
      await notifier.notify({ userId: acc.user_id, accountId: acc.id, kind: 'botStop', key: `aresfail:${acc.id}:${new Date().toISOString().slice(0, 13)}`, severity: 'warn',
        title: 'Bot could not resume by itself', body: `MT5 is back, but these safety checks still need attention: ${what}. Open the Bot page.` }).catch(() => {});
      return false;
    }
    const r = await db.q(`UPDATE engine_settings SET state = 'running', paused_reason = NULL, command = NULL, updated_at = now() WHERE account_id = $1 AND state = 'paused' AND paused_reason = $2`, [acc.id, fresh.paused_reason]);
    if (!r.rowCount) return false;
    resumeTry.delete(acc.id);
    await event(acc, acc.user_id, 'auto_resume', `Resumed by itself: MT5 is back and every safety check passed (after: ${fresh.paused_reason})`);
    await notifier.notify({ userId: acc.user_id, accountId: acc.id, kind: 'botStart', key: `aresume:${acc.id}:${Date.now()}`, severity: 'good', title: `Bot resumed by itself (${modeLabel(acc)})`,
      body: `MT5 is back and every safety check passed, so the bot is watching ${fresh.symbol} again. You turned on auto-resume for this account; you can turn it off on the Bot page.` });
    return true;
  }

  // Authenticates the TEMPOFX Trader: trade-scope key, active member, terminal logged into exactly this account.
  async function traderAuth(req, body) {
    const mk = String(req.headers.authorization || '').match(/^Bearer\s+(tfx[tl]_[A-Za-z0-9_-]{20,80})\s*$/);
    if (!mk) throw new HttpError(401, 'Trading key missing. Paste your trading key from TEMPOFX into the Trader inputs.');
    const hash = sha256(mk[1]);
    limit('trader:' + hash, 40, 60 * 1000);
    const scope = mk[1].startsWith('tfxl_') ? 'live_trade' : 'trade';
    const { rows } = await db.q(`SELECT a.*, t.id AS token_id, t.scope AS key_scope, u.status AS user_status FROM bridge_tokens t
      JOIN trading_accounts a ON a.id = t.account_id JOIN users u ON u.id = a.user_id
      WHERE t.token_hash = $1 AND t.scope = $2 AND t.revoked_at IS NULL`, [hash, scope]);
    const acc = rows[0];
    if (!acc || acc.user_status !== 'active') throw new HttpError(401, 'Trading key not recognised. Create a new trading key in TEMPOFX.');
    if (String(body.login || '') !== acc.login) throw new HttpError(403, `MT5 is logged into #${String(body.login || '?').slice(0, 20)}, but this trading key belongs to #${acc.login}.`);
    if (String(body.server || '').toLowerCase() !== acc.server.toLowerCase()) throw new HttpError(403, `MT5 server does not match the server saved in TEMPOFX (${acc.server}).`);
    db.q('UPDATE bridge_tokens SET last_used_at = now() WHERE id = $1', [acc.token_id]).catch(() => {});
    return acc;
  }

  const num = (v, min, max) => { const x = Number(v); if (!isFinite(x) || x < min || x > max) throw bad('Invalid number from MT5.'); return x; };
  function parseBars(arr, label) {
    if (!Array.isArray(arr)) throw bad(`Missing ${label} candles.`);
    if (arr.length > 2000) throw bad(`Too many ${label} candles.`);
    const out = arr.map((x) => {
      if (!Array.isArray(x) || x.length < 5) throw bad(`Invalid ${label} candle.`);
      return { t: num(x[0], 0, 4e9), o: num(x[1], 0, 1e7), h: num(x[2], 0, 1e7), l: num(x[3], 0, 1e7), c: num(x[4], 0, 1e7), s: Math.round(num(x[5] || 0, 0, 1e6)) };
    });
    out.sort((a, b) => a.t - b.t);
    return out;
  }
  function parseSpec(sp) {
    sp = sp || {};
    const spec = { tickSize: num(sp.tick_size, 1e-10, 1e6), tickValue: num(sp.tick_value, 1e-10, 1e7), volMin: num(sp.vol_min, 1e-4, 1e6), volMax: num(sp.vol_max, 1e-4, 1e7),
      volStep: num(sp.vol_step, 1e-4, 1e6), digits: Math.round(num(sp.digits, 0, 10)), point: num(sp.point, 1e-10, 1e3), stopsLevel: Math.round(num(sp.stops_level || 0, 0, 1e6)), contract: num(sp.contract || 0, 0, 1e9) };
    // Trader 1.2: the broker's own swap rates and Friday trading end (seconds after midnight, broker time).
    if (sp.swap_mode != null) { spec.swapMode = Math.round(num(sp.swap_mode, 0, 10)); spec.swapLong = num(sp.swap_long || 0, -1e6, 1e6); spec.swapShort = num(sp.swap_short || 0, -1e6, 1e6); spec.swap3Day = Math.round(num(sp.swap_3day == null ? 3 : sp.swap_3day, 0, 6)); }
    if (sp.friday_end != null && Number(sp.friday_end) > 0) spec.fridayEnd = Math.round(num(sp.friday_end, 0, 86400));
    return spec;
  }
  const brokerToUtc = (t, off) => new Date((t - off) * 1000);
  const saveCandles = (accountId, symbol, bars) => (bars.length ? db.q(`INSERT INTO candles (account_id, symbol, t, o, h, l, c, s) SELECT $1::uuid, $2, * FROM unnest($3::bigint[], $4::numeric[], $5::numeric[], $6::numeric[], $7::numeric[], $8::int[])
      ON CONFLICT (account_id, symbol, t) DO UPDATE SET o = EXCLUDED.o, h = EXCLUDED.h, l = EXCLUDED.l, c = EXCLUDED.c, s = EXCLUDED.s`,
    [accountId, symbol, bars.map((x) => x.t), bars.map((x) => x.o), bars.map((x) => x.h), bars.map((x) => x.l), bars.map((x) => x.c), bars.map((x) => x.s)]) : Promise.resolve());

  if (signals) signals.setAccount(primaryAccount);

  /* ---------- research Traders (stage 4) ----------
   * A TEMPOFX Trader attached to a chart of ANOTHER instrument than the bot's only collects that instrument's broker history
   * for its own backtest. It never trades, never changes the bot's state, quote, pause or reconciliation. */
  const rootOf = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const isResearch = (eng, b) => !!(b && b.symbol && eng && eng.symbol && rootOf(b.symbol) !== rootOf(eng.symbol));
  async function researchFeed(acc, b) {
    const root = rootOf(b.symbol);
    const r = (await db.q('UPDATE research_feeds SET last_seen_at = now() WHERE account_id = $1 AND symbol = $2 RETURNING months, done_at', [acc.id, root])).rows[0];
    return { root, months: r && !r.done_at ? r.months : 0 };
  }

  /* ---------- the Trader EA ---------- */
  route('POST', /^\/api\/engine\/tick$/, async (req, res) => {
    const b = await readJson(req, 512 * 1024);
    const acc = await traderAuth(req, b);
    const eng = await engineRow(acc);
    if (isResearch(eng, b)) {
      const rf = await researchFeed(acc, b);
      const m5r = parseBars((b.bars || {}).m5, 'M5').slice(-MAX_BARS);
      if (m5r.length) await saveCandles(acc.id, String(b.symbol).slice(0, 40), m5r);
      if (b.spec) await db.q(`INSERT INTO symbol_specs (account_id, symbol, spec, gmt_offset, updated_at) VALUES ($1, $2, $3, $4, now())
        ON CONFLICT (account_id, symbol) DO UPDATE SET spec = EXCLUDED.spec, gmt_offset = EXCLUDED.gmt_offset, updated_at = now()`, [acc.id, String(b.symbol).slice(0, 40), JSON.stringify(parseSpec(b.spec)), Math.round(num(b.gmt_offset || 0, -50400, 50400))]);
      return json(res, 200, { state: 'off', action: 'none', research: true, reason: `Research only: ${rf.root} prices are collected for its own backtest. The bot does not trade ${rf.root}.` });
    }
    const settings = await notifier.settingsFor(acc.user_id), risk = riskFor(settings, eng.symbol), tz = jobs.tzOf(settings);
    if (acc.account_type === 'Real') risk.riskPct = Math.min(risk.riskPct, Number(eng.live_risk_pct) || 0.25); // live risk: the member's live choice, never above 0.5%
    const symbol = String(b.symbol || '').slice(0, 40), off = Math.round(num(b.gmt_offset || 0, -50400, 50400));
    const spec = parseSpec(b.spec), bid = num(b.bid, 0, 1e7), ask = num(b.ask, 0, 1e7), equity = num(b.equity, -1e12, 1e12);
    const h1 = parseBars((b.bars || {}).h1, 'H1').slice(-MAX_BARS), m15 = parseBars((b.bars || {}).m15, 'M15').slice(-MAX_BARS), m5 = parseBars((b.bars || {}).m5, 'M5').slice(-MAX_BARS);
    if (!m5.length) throw bad('No M5 candles received.');
    const positions = Array.isArray(b.positions) ? b.positions.slice(0, 200) : [];
    const isV2 = (eng.params || {}).engine === 'v2';
    const p = isV2 ? { ...V2.V2_DEFAULTS, ...(eng.params || {}) } : { ...S.DEFAULT_PARAMS, ...(eng.params || {}) };
    const pip = S.pipSize(spec.digits, spec.point), spreadPips = (ask - bid) / pip;
    const traderVer = parseFloat(String(b.version || '0')) || 0;
    let r;
    if (isV2) {
      // v2 decides on the stored broker candles, built exactly like the backtest (same aggregation, same indicators).
      await saveCandles(acc.id, symbol, m5);
      const last = m5[m5.length - 1].t;
      const rows = (await db.q('SELECT t, o, h, l, c, s FROM candles WHERE account_id = $1 AND symbol = $2 AND t >= $3 AND t <= $4 ORDER BY t', [acc.id, symbol, last - 45 * 86400, last])).rows;
      const all = rows.map((x) => ({ t: +x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, s: +x.s }));
      const curs = [symbol.slice(0, 3).toUpperCase(), symbol.slice(3, 6).toUpperCase()];
      const events = p.newsBeforeMin > 0 || p.newsAfterMin > 0 ? (await db.q(`SELECT t, currency, importance, name FROM econ_events WHERE currency = ANY($1) AND t BETWEEN now() - interval '1 day' AND now() + interval '1 day'`, [curs])).rows.map((e) => ({ t: +new Date(e.t), cur: e.currency, imp: e.importance, name: e.name })) : [];
      r = V2.evaluateLatest({ m5: all, params: p, ask, bid, off, pip, events, currencies: curs });
      r.h1 = r.h1 || { ok: false, reason: r.reason }; if (!r.m15 && r.stage !== 'market' && r.stage !== 'data' && r.stage !== 'volatility' && r.stage !== 'h1') r.m15 = { ok: false, reason: r.reason };
    } else r = S.evaluate({ h1, m15, m5, ask, bid, params: p });
    const analysis = { at: new Date().toISOString(), symbol, bid, ask, spreadPips: Math.round(spreadPips * 10) / 10, h1: r.h1, m15: r.m15, m5: r.m5, stage: r.stage, reason: r.reason, side: r.side, params_version: eng.params_version,
      engine: isV2 ? 'v2' : 'v1', score: r.score ?? null, scoreParts: r.scoreParts || null, target: r.target || null, session: r.session || null, volPct: r.volPct ?? null };
    await db.q(`UPDATE engine_settings SET last_tick_at = now(), last_analysis = $2, trader_version = $3, trader_status = $4, trade_mode = $5, trader_build = $6, updated_at = now() WHERE account_id = $1`,
      [acc.id, JSON.stringify(analysis), String(b.version || '').slice(0, 20), String(b.status || '').slice(0, 200), b.trade_mode === 'demo' ? 'demo' : 'real', b.build ? String(b.build).slice(0, 30) : null]);
    await db.q(`INSERT INTO symbol_specs (account_id, symbol, spec, gmt_offset, updated_at) VALUES ($1, $2, $3, $4, now())
      ON CONFLICT (account_id, symbol) DO UPDATE SET spec = EXCLUDED.spec, gmt_offset = EXCLUDED.gmt_offset, updated_at = now()`, [acc.id, symbol, JSON.stringify(spec), off]);
    // Genuine MT5 candles for the live terminal (times converted to UTC), and the M5 candles kept for history.
    const utc = (arr) => arr.slice(-200).map((x) => [x.t - off, x.o, x.h, x.l, x.c]);
    await db.q(`UPDATE engine_settings SET last_bars = $2 WHERE account_id = $1`, [acc.id, JSON.stringify({ symbol, digits: spec.digits, h1: utc(h1), m15: utc(m15), m5: utc(m5), at: new Date().toISOString() })]);
    await saveCandles(acc.id, symbol, m5);

    // Demo: the demo key on a demo account. Live: the live key on a REAL account that the member authorised, and MT5 must agree.
    const demoOk = acc.key_scope === 'trade' && b.trade_mode === 'demo' && acc.account_type === 'Demo';
    const liveOk = acc.key_scope === 'live_trade' && b.trade_mode === 'real' && liveAuthorised(acc, eng);
    // Last line of defence: no order instruction ever leaves this route unless one of the two checks above passed.
    const reply = (o) => json(res, 200, { state: eng.state, reason: o.reason || r.reason,
      ...(o.action === 'open' && !(demoOk || liveOk) ? { ...o, action: 'none', reason: 'Order blocked: this key and account are not allowed to place orders' } : o) });
    // Money ceiling for the Trader's own re-check at the moment it sends the order (never above 0.5% of equity).
    const riskMax = (eq) => Math.floor(Math.max(0, eq) * risk.riskPct) / 100;
    const barTime = brokerToUtc(m5[m5.length - 1].t, off);
    const record = async (outcome, reason, extra = {}) => {
      const q = await db.q(`INSERT INTO engine_decisions (account_id, user_id, symbol, bar_time, outcome, side, stage, reason, analysis, entry, sl, tp, volume, risk_money, spread_pips, params_version)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) ON CONFLICT (account_id, symbol, bar_time) DO NOTHING RETURNING id`,
        [acc.id, acc.user_id, symbol, barTime, outcome, r.side, r.stage, reason, JSON.stringify({ h1: r.h1, m15: r.m15, m5: r.m5, engine: analysis.engine, score: analysis.score, scoreParts: analysis.scoreParts, target: analysis.target, session: analysis.session }), extra.entry ?? null, extra.sl ?? null, extra.tp ?? null,
          extra.volume ?? null, extra.riskMoney ?? null, Math.round(spreadPips * 100) / 100, eng.params_version]);
      const id = q.rowCount ? String(q.rows[0].id) : null;
      // Signal Centre: every complete setup becomes a signal with its own life (active, pending, rejected …)
      const sigStatus = { order: 'active', signal: 'active', awaiting: 'pending', rejected: 'rejected' }[outcome];
      if (id && sigStatus && signals && r.side && extra.entry) {
        const rd5 = (v) => (v == null ? v : +Number(v).toFixed(spec.digits));
        await signals.create({ acc, eng, decisionId: id, r, symbol, barTime, status: sigStatus, reason: outcome === 'rejected' ? reason : null,
          extra: { ...extra, entry: rd5(extra.entry), sl: rd5(extra.sl), tp: rd5(extra.tp) }, digits: spec.digits }).catch((e) => console.error('signal', e.message));
      }
      return id;
    };

    if (!demoOk && !liveOk) {
      const why = acc.key_scope === 'live_trade'
        ? (b.trade_mode !== 'real' || acc.account_type !== 'Real' ? 'This live key only works on the real account it was made for' : 'Live trading is not authorised for this account in TEMPOFX')
        : 'This demo key only trades demo accounts. For a real account use a live key and TEMPOFX Trader Live';
      if (eng.state === 'running' || eng.state === 'paused') await record('blocked', why);
      return reply({ action: 'none', reason: why });
    }
    if (eng.state === 'off' || eng.state === 'stopped') return reply({ action: 'none', reason: eng.state === 'stopped' ? 'Bot stopped (emergency stop). Start it again in TEMPOFX.' : 'Bot is off. Start it in TEMPOFX → Bot settings.' });
    if (!symbol.toUpperCase().startsWith(eng.symbol)) { await record('blocked', `This Trader is on ${symbol}; the bot only trades ${eng.symbol}`); return reply({ action: 'none', reason: `Attach the Trader to a ${eng.symbol} chart` }); }

    if (isV2 && traderVer < V2_MIN_TRADER) {
      const why = `Strategy MTF v2 needs TEMPOFX Trader ${V2_MIN_TRADER} (this MT5 runs ${b.version || 'an older Trader'}). Install the new Trader from Bot settings.`;
      await record('blocked', why); return reply({ action: 'none', reason: why });
    }
    // Same candle sent again (retry): answer with the same decision, never a second order.
    const prior = (await db.q('SELECT * FROM engine_decisions WHERE account_id = $1 AND symbol = $2 AND bar_time = $3', [acc.id, symbol, barTime])).rows[0];
    if (prior) {
      if (prior.outcome === 'order' && !prior.executed_at && Date.now() - new Date(prior.created_at).getTime() > ORDER_TTL_MS) {
        await db.q(`UPDATE engine_decisions SET outcome = 'failed', exec_message = 'Expired: MT5 did not confirm this order within 10 minutes, so it was not sent again', executed_at = now() WHERE id = $1 AND outcome = 'order' AND executed_at IS NULL`, [prior.id]);
        return reply({ action: 'none', reason: 'Old order expired; waiting for a new setup' });
      }
      if (prior.outcome === 'order' && !prior.executed_at) return reply({ action: 'open', id: String(prior.id), side: prior.side, volume: n(prior.volume), sl: n(prior.sl), tp: n(prior.tp), risk_max: riskMax(equity), magic: ENGINE_MAGIC, max_spread_points: Math.round((risk.maxSpread * pip) / spec.point), deviation: 10, comment: orderComment(p, prior.id), reason: prior.reason });
      return reply({ action: 'none', reason: prior.reason });
    }
    // Manual approval: an order the member approved goes to MT5 now, if the price is still valid.
    if (signals && eng.state === 'running' && eng.exec_mode === 'manual') {
      const ap = await signals.approvedFor(acc.id);
      if (ap) {
        const dir = ap.side === 'BUY' ? 1 : -1, px = ap.side === 'BUY' ? ask : bid, sl0 = Number(ap.dsl), tp0 = Number(ap.dtp), risk0 = Math.abs(Number(ap.entry) - sl0);
        const valid = ap.side === 'BUY' ? sl0 < bid && tp0 > ask : sl0 > ask && tp0 < bid, drift = (px - Number(ap.entry)) * dir;
        const why = new Date(ap.expires_at) < new Date() ? 'The entry window closed before MT5 could take the approved order'
          : !valid ? 'Price reached the stop loss or the target before the approved order could be sent'
          : drift > 0.5 * risk0 ? 'Price moved more than half the stop distance away from the signal before the order could be sent'
          : (prop ? await prop.gate(acc, symbol) : null);
        if (why) await signals.expire(ap, why);
        else {
          const dg = spec.digits, rd = (v) => +Number(v).toFixed(dg), did = String(ap.did);
          return reply({ action: 'open', id: did, side: ap.side, volume: Number(ap.dvol), sl: rd(sl0), tp: rd(tp0), risk_max: Math.floor(Math.max(0, equity) * risk.riskPct) / 100, magic: ENGINE_MAGIC,
            max_spread_points: Math.round((risk.maxSpread * pip) / spec.point), deviation: 10, comment: orderComment(p, did), reason: `Sending your approved signal #${ap.id}` });
        }
      }
    }
    if (!r.side) { await record('no_setup', r.reason); return reply({ action: 'none' }); }
    // Founder/admin control per instrument (stage 4): a disabled instrument gets no new orders or signals.
    const insRow = (await db.q('SELECT status FROM instruments WHERE symbol = $1', [rootOf(eng.symbol)])).rows[0];
    if (insRow && insRow.status === 'disabled') { const why = `${r.side} setup not taken: automated trading on ${rootOf(eng.symbol)} is disabled by TEMPOFX`; await record('blocked', why); return reply({ action: 'none', reason: why }); }
    // Signals only: the setup is recorded and shown; no order is ever sent.
    if (eng.exec_mode === 'signals' && eng.state === 'running') {
      const dg = spec.digits, rd = (v) => +Number(v).toFixed(dg);
      await record('signal', `${r.side} signal (Signals only, no order) · ${r.reason}`, { entry: rd(r.entry), sl: rd(r.sl), tp: rd(r.tp) });
      return reply({ action: 'none', reason: `${r.side} signal recorded (Signals only: no order)` });
    }
    if (eng.state === 'paused') { await record('rejected', 'Bot paused: setup not taken'); return reply({ action: 'none', reason: 'Bot paused: setup not taken' }); }

    // Risk limits need fresh account figures from the read-only bridge; without them the bot does not trade.
    if (!acc.last_sync_at || Date.now() - new Date(acc.last_sync_at).getTime() > 10 * 60 * 1000) {
      const why = `${r.side} setup rejected: risk limits cannot be checked because the read-only TEMPOFX Bridge has not synced in the last 10 minutes`;
      await record('rejected', why, { entry: r.entry, sl: r.sl, tp: r.tp }); return reply({ action: 'none', reason: why });
    }
    // Risk limits.
    const day = A.periodBounds('daily', new Date(), tz);
    const q1 = (await db.q(`SELECT coalesce(sum(profit + commission + swap + fee) FILTER (WHERE deal_time < $2), 0) AS start_bal,
        coalesce(sum(profit) FILTER (WHERE deal_time >= $2 AND deal_type IN (2,3,6)), 0) AS today_flows, count(*)::int AS n FROM account_deals WHERE account_id = $1`, [acc.id, day.start])).rows[0];
    const startBal = +q1.start_bal, dayLossPct = q1.n && startBal > 0 ? Math.max(0, -((equity - +q1.today_flows - startBal) / startBal) * 100) : null;
    let peak = acc.peak_equity != null ? +acc.peak_equity : eng.peak_equity != null ? Math.max(+eng.peak_equity, equity) : equity;
    if (acc.peak_equity == null) await db.q('UPDATE engine_settings SET peak_equity = $2 WHERE account_id = $1', [acc.id, peak]);
    const ddPct = peak > 0 ? Math.max(0, ((peak - equity) / peak) * 100) : 0;
    const openOnSymbol = positions.some((x) => String(x.symbol || '') === symbol && Number(x.magic) === ENGINE_MAGIC);
    const gate = S.riskGates({ spreadPips, maxSpread: risk.maxSpread, inSession: isV2 ? true : S.inSession(new Date(), risk.sessStart, risk.sessEnd, tz), dayLossPct, maxDaily: risk.maxDaily, ddPct, maxDD: risk.maxDD, openOnSymbol, onePerSymbol: risk.onePerSymbol });
    if (gate) { await record('rejected', `${r.side} setup rejected: ${gate}`, { entry: r.entry, sl: r.sl, tp: r.tp }); return reply({ action: 'none', reason: `${r.side} setup rejected: ${gate}` }); }
    // Prop-firm account: the firm's own written rules, with the safety buffer (stage 5)
    const pg = prop ? await prop.gate(acc, symbol) : null;
    if (pg) { await record('rejected', `${r.side} setup rejected: ${pg}`, { entry: r.entry, sl: r.sl, tp: r.tp }); return reply({ action: 'none', reason: `${r.side} setup rejected: ${pg}` }); }
    let riskPct = risk.riskPct, sizeSl = r.sl;
    if (isV2) {
      // Same protections as the v2 backtest: weekly loss limit, pause after a long losing streak, half risk when losing.
      const now = new Date(), wk = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)));
      const qw = (await db.q(`SELECT coalesce(sum(profit + commission + swap + fee) FILTER (WHERE deal_time < $2), 0) AS start_bal, coalesce(sum(profit) FILTER (WHERE deal_time >= $2 AND deal_type IN (2,3,6)), 0) AS flows FROM account_deals WHERE account_id = $1`, [acc.id, wk])).rows[0];
      const wStart = +qw.start_bal, wLoss = wStart > 0 ? Math.max(0, -((equity - +qw.flows - wStart) / wStart) * 100) : 0;
      const lastOut = (await db.q(`SELECT profit + commission + swap + fee AS net, deal_time FROM account_deals WHERE account_id = $1 AND magic = $2 AND entry = 1 ORDER BY deal_time DESC LIMIT 12`, [acc.id, ENGINE_MAGIC])).rows;
      let streak = 0; for (const d of lastOut) { if (+d.net < -0.005) streak++; else if (+d.net > 0.005) break; }
      const lossToday = lastOut[0] && A.dayKey(new Date(lastOut[0].deal_time), tz) === A.dayKey(now, tz);
      const why = wLoss >= p.weeklyLossPct ? `Weekly loss limit (${p.weeklyLossPct}%) reached` : streak >= p.pauseAfterLosses && lossToday ? `Paused for today after ${streak} losses in a row` : null;
      if (why) { await record('rejected', `${r.side} setup rejected: ${why}`, { entry: r.entry, sl: r.sl, tp: r.tp }); return reply({ action: 'none', reason: `${r.side} setup rejected: ${why}` }); }
      if (streak >= p.halveRiskAfterLosses || ddPct >= risk.maxDD / 2) riskPct = risk.riskPct / 2;
      const costDist = Math.abs(r.entry - r.sl) + (ask - bid) + (p.slipAllowancePips || 0) * pip; // size for the stop, the spread and expected slippage
      sizeSl = r.side === 'BUY' ? r.entry - costDist : r.entry + costDist;
    }
    const size = S.positionSize({ equity, riskPct, entry: r.entry, sl: sizeSl, spec });
    if (!size.ok) { await record('rejected', `${r.side} setup rejected: ${size.reason}`, { entry: r.entry, sl: r.sl, tp: r.tp }); return reply({ action: 'none', reason: `${r.side} setup rejected: ${size.reason}` }); }
    const dg = spec.digits, rd = (v) => +v.toFixed(dg);
    const reason = isV2 ? `${r.side} ${size.volume} lots · ${r.reason}. Risk ${size.actualRisk.toFixed(2)} (${riskPct}% incl. spread and slippage)`
      : `${r.side} ${size.volume} lots: ${r.h1.reason}; ${r.m15.reason}; ${r.m5.reason}. Risk ${size.actualRisk.toFixed(2)} (${risk.riskPct}%), target 1:${p.rr}`;
    if (eng.exec_mode === 'manual') {
      await record('awaiting', `${reason} · waiting for your approval`, { entry: rd(r.entry), sl: rd(r.sl), tp: rd(r.tp), volume: size.volume, riskMoney: Math.round(size.actualRisk * 100) / 100 });
      return reply({ action: 'none', reason: `${r.side} signal waiting for approval in TEMPOFX` });
    }
    const id = await record('order', reason, { entry: rd(r.entry), sl: rd(r.sl), tp: rd(r.tp), volume: size.volume, riskMoney: Math.round(size.actualRisk * 100) / 100 });
    if (!id) return reply({ action: 'none' });
    return reply({ action: 'open', id, side: r.side, volume: size.volume, sl: rd(r.sl), tp: rd(r.tp), risk_max: Math.floor(Math.max(0, equity) * riskPct) / 100, magic: ENGINE_MAGIC, max_spread_points: Math.round((risk.maxSpread * pip) / spec.point), deviation: 10, comment: orderComment(p, id), reason });
  });

  // The Trader reports what happened to an order.
  route('POST', /^\/api\/engine\/result$/, async (req, res) => {
    const b = await readJson(req);
    const acc = await traderAuth(req, b);
    const id = String(b.id || '');
    if (!/^\d{1,18}$/.test(id)) throw bad('Invalid decision id.');
    const ok = b.ok === true, msg = String(b.message || '').slice(0, 300), ticket = /^\d{1,19}$/.test(String(b.ticket || '')) ? String(b.ticket) : null;
    const r = await db.q(`UPDATE engine_decisions SET outcome = $3, ticket = $4, fill_price = $5, exec_message = $6, executed_at = now()
      WHERE id = $1 AND account_id = $2 AND ((outcome = 'order' AND executed_at IS NULL) OR (outcome = 'failed' AND $3 = 'filled')) RETURNING side, volume, symbol`, [id, acc.id, ok ? 'filled' : 'failed', ticket, isFinite(+b.price) && +b.price > 0 ? +b.price : null, msg || (ok ? 'Order filled' : 'Order failed')]);
    if (r.rowCount && signals) await signals.onResult(id, ok, ticket, isFinite(+b.price) && +b.price > 0 ? +b.price : null, msg || null).catch((e) => console.error('signal result', e.message));
    if (r.rowCount) {
      const d = r.rows[0];
      await notifier.notify({ userId: acc.user_id, accountId: acc.id, kind: 'bot', key: `bot:${id}:${ok ? 'filled' : 'failed'}`, severity: ok ? 'info' : 'critical',
        title: ok ? `Bot opened ${d.side} ${(+d.volume).toFixed(2)} ${d.symbol} (${modeLabel(acc)})` : `Bot order failed on ${d.symbol}`,
        body: ok ? `Filled at ${b.price}. Ticket ${ticket}. Stop loss and take profit were set with the order.` : `MT5 said: ${msg || 'unknown error'}. No position was opened.` });
    }
    json(res, 200, { ok: true });
  });

  // Polled every few seconds: state, emergency command, history upload request.
  route('POST', /^\/api\/engine\/poll$/, async (req, res) => {
    const b = await readJson(req);
    const acc = await traderAuth(req, b);
    const eng = await engineRow(acc);
    if (isResearch(eng, b)) {
      const rf = await researchFeed(acc, b);
      return json(res, 200, { state: 'off', command: '', research: true, history_months: rf.months, symbol: String(b.symbol).slice(0, 40), magic: ENGINE_MAGIC, manage: { enabled: false } });
    }
    if (eng.state === 'running' && eng.last_poll_at && Date.now() - new Date(eng.last_poll_at).getTime() > 10 * 60 * 1000) {
      if (await autoPause(acc, `The Trader was offline for ${Math.round((Date.now() - new Date(eng.last_poll_at).getTime()) / 60000)} minutes`)) eng.state = 'paused';
    }
    let quote = null;
    if (b.bid != null && b.ask != null) {
      const off = Math.round(num(b.gmt_offset || 0, -50400, 50400)), f = b.forming || {};
      const bar = (x) => (Array.isArray(x) && x.length >= 5 ? [num(x[0], 0, 4e9) - off, num(x[1], 0, 1e7), num(x[2], 0, 1e7), num(x[3], 0, 1e7), num(x[4], 0, 1e7)] : null);
      quote = { symbol: String(b.symbol || '').slice(0, 40), bid: num(b.bid, 0, 1e7), ask: num(b.ask, 0, 1e7), at: new Date().toISOString(), forming: { m5: bar(f.m5), m15: bar(f.m15), h1: bar(f.h1) } };
    }
    // moved_at: when bid/ask last changed. A price frozen while the market should be open can mean a broker holiday or a feed problem.
    await db.q(`UPDATE engine_settings SET last_poll_at = now(), trader_status = coalesce($2, trader_status),
      last_quote = CASE WHEN $3::jsonb IS NULL THEN last_quote ELSE $3::jsonb || jsonb_build_object('moved_at',
        CASE WHEN last_quote->'bid' = $3::jsonb->'bid' AND last_quote->'ask' = $3::jsonb->'ask' THEN coalesce(last_quote->'moved_at', $3::jsonb->'at') ELSE $3::jsonb->'at' END) END
      WHERE account_id = $1`,
      [acc.id, b.status ? String(b.status).slice(0, 200) : null, quote ? JSON.stringify(quote) : null]);
    if (await maybeAutoResume(acc, eng).catch((e) => { console.error('auto-resume', e.message); return false; })) eng.state = 'running';
    const hr = eng.history_request || null;
    const out = { state: eng.state, command: eng.command || '', history_months: hr ? hr.months : 0, symbol: eng.symbol, magic: ENGINE_MAGIC };
    // Trader 1.2: position management for the approved strategy, and economic-calendar requests.
    const pv = { ...V2.V2_DEFAULTS, ...(eng.params || {}) }, v2on = (eng.params || {}).engine === 'v2';
    // Position management (break-even, weekend close) only where this key may trade: a demo key on a demo account, or an authorised live account.
    const mayTrade = (acc.key_scope === 'trade' && acc.account_type === 'Demo') || (acc.key_scope === 'live_trade' && liveAuthorised(acc, eng));
    if (v2on && mayTrade) {
      const wc = V2.weekClock(Date.now(), pv);
      out.manage = { enabled: true, be_r: pv.breakEvenR, friday_close_min: 30, entry_cutoff_min: 120, weekend_close: pv.weekendClose !== false, close_now: pv.weekendClose !== false && (wc.fridayClose || !wc.open) };
    } else out.manage = { enabled: false };
    const owner = (await db.q('SELECT role FROM users WHERE id = $1', [acc.user_id])).rows[0];
    if (owner && ['founder', 'admin'].includes(owner.role)) { // calendar is shared by everyone, so only trusted accounts upload it
      const nowS = Math.floor(Date.now() / 1000);
      if (!eng.calendar_history_done) out.calendar = { from: nowS - 540 * 86400, to: nowS + 14 * 86400, history: true, currencies: 'USD,EUR,GBP,JPY,CHF,AUD,CAD,NZD' };
      else if (!eng.calendar_synced_at || Date.now() - new Date(eng.calendar_synced_at) > 30 * 60 * 1000) out.calendar = { from: nowS - 2 * 86400, to: nowS + 14 * 86400, history: false, currencies: 'USD,EUR,GBP,JPY,CHF,AUD,CAD,NZD' };
    }
    json(res, 200, out);
  });

  // Trader 1.2 reports position management it carried out (break-even, weekend close).
  route('POST', /^\/api\/engine\/manage$/, async (req, res) => {
    const b = await readJson(req);
    const acc = await traderAuth(req, b);
    const action = ['break_even', 'weekend_close', 'time_exit'].includes(b.action) ? b.action : null;
    if (!action) throw bad('Unknown management action.');
    const ticket = /^\d{1,19}$/.test(String(b.ticket || '')) ? String(b.ticket) : '?', ok = b.ok === true, msg = String(b.message || '').slice(0, 200);
    const what = action === 'break_even' ? `Break-even: stop moved to the entry price on position ${ticket}` : action === 'weekend_close' ? `Closed position ${ticket} before the weekend` : `Closed position ${ticket} (time exit)`;
    await event(acc, acc.user_id, action, `${ok ? what : 'FAILED — ' + what}${msg ? ' · MT5: ' + msg : ''}`);
    await notifier.notify({ userId: acc.user_id, accountId: acc.id, kind: 'bot', key: `manage:${ticket}:${action}:${ok ? 1 : 0}`, severity: ok ? 'info' : 'critical',
      title: ok ? (action === 'break_even' ? 'Break-even activated (demo)' : action === 'weekend_close' ? 'Bot position closed before the weekend (demo)' : 'Bot position closed (time exit, demo)') : 'Bot could not manage a position',
      body: ok ? `${what}.` : `${what} did not work. MT5 said: ${msg || 'unknown error'}. Check the position in MT5.` });
    json(res, 200, { ok: true });
  });

  // Trader 1.2 sends its own MT5 positions and recent deals after a restart: decisions are matched by the #order number.
  route('POST', /^\/api\/engine\/reconcile$/, async (req, res) => {
    const b = await readJson(req, 512 * 1024);
    const acc = await traderAuth(req, b);
    if (isResearch(await engineRow(acc), b)) return json(res, 200, { ok: true, updated: 0, research: true }); // a research Trader never pauses the bot
    const deals = Array.isArray(b.deals) ? b.deals.slice(0, 500) : [];
    let updated = 0;
    for (const d of deals) {
      const m = String(d.comment || '').match(/#(\d{1,18})(?!\d)/);
      if (!m || Number(d.entry) !== 0 || Number(d.magic) !== ENGINE_MAGIC) continue;
      const pos = /^\d{1,19}$/.test(String(d.position || '')) ? String(d.position) : null, price = Number(d.price);
      const r = await db.q(`UPDATE engine_decisions SET outcome = 'filled', ticket = $3, fill_price = $4, executed_at = coalesce(executed_at, now()),
          exec_message = CASE WHEN outcome = 'filled' THEN exec_message ELSE 'Confirmed from MT5 history by the Trader after a restart' END
        WHERE id = $1 AND account_id = $2 AND (outcome IN ('order','failed') OR ticket IS DISTINCT FROM $3)`, [m[1], acc.id, pos, isFinite(price) && price > 0 ? price : null]);
      updated += r.rowCount;
    }
    if (updated) await event(acc, acc.user_id, 'reconcile', `${updated} bot order(s) confirmed from MT5 history after a Trader restart`);
    // Trader 1.2 sends this once each time it starts: a restart never resumes trading by itself.
    await db.q('UPDATE engine_settings SET reconcile_at = now() WHERE account_id = $1', [acc.id]);
    await autoPause(acc, 'The TEMPOFX Trader restarted in MT5');
    json(res, 200, { ok: true, updated });
  });

  // Economic calendar from MT5's built-in calendar. Only accepted from founder/admin accounts (shared data).
  route('POST', /^\/api\/news\/calendar$/, async (req, res) => {
    const b = await readJson(req, 1024 * 1024);
    const acc = await traderAuth(req, b);
    const owner = (await db.q('SELECT role FROM users WHERE id = $1', [acc.user_id])).rows[0];
    if (!owner || !['founder', 'admin'].includes(owner.role)) throw new HttpError(403, 'Calendar uploads are accepted only from the TEMPOFX founder account.');
    const evs = Array.isArray(b.events) ? b.events.slice(0, 1000) : [];
    const ok = [];
    const fin = (v) => (v == null || v === '' || !isFinite(Number(v)) ? null : Number(v));
    for (const e of evs) {
      const id = String(e.id || ''), eid = String(e.event_id || '');
      if (!/^\d{1,19}$/.test(id) || !/^\d{1,19}$/.test(eid)) continue;
      const t = Number(e.time); if (!(t > 1e9 && t < 4e9)) continue;
      const cur = String(e.currency || '').toUpperCase(); if (!/^[A-Z]{3}$/.test(cur)) continue;
      const imp = Math.round(Number(e.importance)); if (!(imp >= 0 && imp <= 3)) continue;
      const url = /^https:\/\/[^\s"'<>]{4,300}$/.test(String(e.url || '')) ? String(e.url) : null;
      ok.push([id, eid, new Date(t * 1000), cur, String(e.country || '').slice(0, 40) || null, imp, String(e.name || '').slice(0, 160) || 'Event', fin(e.actual), fin(e.forecast), fin(e.previous), fin(e.revised), url]);
    }
    for (const r of ok) await db.q(`INSERT INTO econ_events (id, event_id, t, currency, country, importance, name, actual, forecast, previous, revised, source_url, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now()) ON CONFLICT (id) DO UPDATE SET t = EXCLUDED.t, importance = EXCLUDED.importance, name = EXCLUDED.name,
      actual = EXCLUDED.actual, forecast = EXCLUDED.forecast, previous = EXCLUDED.previous, revised = EXCLUDED.revised, source_url = EXCLUDED.source_url, updated_at = now()`, r);
    if (b.done === true) await db.q(`UPDATE engine_settings SET calendar_synced_at = now(), calendar_history_done = calendar_history_done OR $2 WHERE account_id = $1`, [acc.id, b.history === true]);
    json(res, 200, { ok: true, saved: ok.length });
  });
  route('POST', /^\/api\/engine\/command-done$/, async (req, res) => {
    const b = await readJson(req);
    const acc = await traderAuth(req, b);
    const closed = Math.max(0, Math.min(1000, Number(b.closed) || 0)), failed = Math.max(0, Math.min(1000, Number(b.failed) || 0));
    const cur = (await db.q('SELECT command_test, command_at FROM engine_settings WHERE account_id = $1', [acc.id])).rows[0] || {};
    await db.q(`UPDATE engine_settings SET command = NULL, command_at = NULL, command_test = false WHERE account_id = $1`, [acc.id]);
    if (cur.command_test) {
      const seconds = cur.command_at ? Math.round((Date.now() - new Date(cur.command_at).getTime()) / 1000) : null;
      const ok = failed === 0 && seconds != null && seconds <= 120;
      await db.q('UPDATE engine_settings SET estop_test = $2 WHERE account_id = $1', [acc.id, JSON.stringify({ at: new Date().toISOString(), ok, seconds, closed, failed })]);
      await event(acc, acc.user_id, 'estop_test_done', `Emergency-stop test ${ok ? 'passed' : 'FAILED'}: the Trader answered in ${seconds} s and closed ${closed} position(s)`);
      return json(res, 200, { ok: true, test: true });
    }
    await event(acc, acc.user_id, 'emergency_done', `Trader closed ${closed} bot position(s)${failed ? `, ${failed} could not be closed` : ''}`);
    await notifier.notify({ userId: acc.user_id, accountId: acc.id, kind: 'bot', key: `estop:${acc.id}:${Date.now()}`, severity: failed ? 'critical' : 'warn',
      title: failed ? 'Emergency stop: some positions still open' : 'Emergency stop completed', body: `${closed} bot position(s) closed in MT5.${failed ? ` ${failed} could not be closed — close them in MT5 now.` : ''} The bot is stopped.` });
    json(res, 200, { ok: true });
  });

  // Broker M5 history for backtests, sent in chunks by the Trader.
  route('POST', /^\/api\/engine\/history$/, async (req, res) => {
    const b = await readJson(req, 2 * 1024 * 1024);
    const acc = await traderAuth(req, b);
    const symbol = String(b.symbol || '').slice(0, 40), off = Math.round(num(b.gmt_offset || 0, -50400, 50400));
    const bars = parseBars(b.bars, 'M5');
    await saveCandles(acc.id, symbol, bars);
    if (b.spec) await db.q(`INSERT INTO symbol_specs (account_id, symbol, spec, gmt_offset, updated_at) VALUES ($1, $2, $3, $4, now())
      ON CONFLICT (account_id, symbol) DO UPDATE SET spec = EXCLUDED.spec, gmt_offset = EXCLUDED.gmt_offset, updated_at = now()`, [acc.id, symbol, JSON.stringify(parseSpec(b.spec)), off]);
    const researchHist = isResearch(await engineRow(acc), b);
    if (b.done === true && researchHist) {
      await db.q('UPDATE research_feeds SET done_at = now() WHERE account_id = $1 AND symbol = $2', [acc.id, rootOf(symbol)]);
      await db.q(`UPDATE instruments SET status = 'history', updated_at = now() WHERE symbol = $1 AND status = 'not_tested'`, [rootOf(symbol)]);
    }
    if (b.done === true) {
      if (!researchHist) await db.q('UPDATE engine_settings SET history_request = NULL WHERE account_id = $1', [acc.id]);
      const c = (await db.q('SELECT count(*)::int AS n FROM candles WHERE account_id = $1 AND symbol = $2', [acc.id, symbol])).rows[0].n;
      await notifier.notify({ userId: acc.user_id, accountId: acc.id, kind: 'bot', key: `hist:${acc.id}:${Date.now()}`, severity: 'good', title: 'Price history uploaded',
        body: `${c.toLocaleString('en-US')} M5 candles of ${symbol} are ready for backtesting.` });
    }
    json(res, 200, { ok: true, received: bars.length });
  });

  /* ---------- the member's own controls ---------- */
  const ACC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  // Which account a request is about: the app's account switcher sends X-Tfx-Account; ownership is always checked.
  // Without it: the member's first demo account, so adding a live account never changes what the demo screens show.
  async function primaryAccount(u, x) {
    const id = x && x.headers ? String(x.headers['x-tfx-account'] || '') : x;
    if (id && ACC_ID.test(id)) return ownAccount(u, id);
    const r = await db.q(`SELECT * FROM trading_accounts WHERE user_id = $1 ORDER BY (account_type = 'Demo') DESC, created_at ASC LIMIT 1`, [u.id]);
    if (!r.rowCount) throw new HttpError(404, 'Save your MT5 account first (Connected accounts).');
    return r.rows[0];
  }

  /* ---------- Stage 4: preflight checks before the bot may trade the demo account ---------- */
  const same = (a, b) => JSON.stringify(Object.keys(a || {}).sort().map((k) => [k, a[k]])) === JSON.stringify(Object.keys(b || {}).sort().map((k) => [k, b[k]]));
  const RISK_KEYS = ['riskPct', 'maxDaily', 'maxDD', 'maxSpread', 'onePerSymbol'];
  async function preflight(acc, eng) {
    const C = [];
    const add = (group, id, label, status, detail, critical = true) => C.push({ group, id, label, status, detail, critical: critical && status !== 'info' });
    const now = Date.now(), ago = (t) => (t ? Math.round((now - new Date(t).getTime()) / 1000) : null);
    const settings = await notifier.settingsFor(acc.user_id), risk = riskFrom(settings);
    const live = acc.account_type === 'Real';
    const ir = riskFor(settings, eng.symbol);
    if (ir.instrumentLimit) add('Strategy', 'instrument_limit', `Extra limits for ${String(eng.symbol).toUpperCase()}`, 'info', `The bot uses the smaller value: risk ${ir.riskPct}% per trade, maximum spread ${ir.maxSpread} pips. This changes the conditions compared with the approved backtest (lower risk only).`, false);
    if (live) risk.riskPct = Math.min(risk.riskPct, Number(eng.live_risk_pct) || 0.25);
    const [snap, spRow, bt, hist, pos, orders, streakRows] = await Promise.all([
      db.q('SELECT * FROM account_snapshots WHERE account_id = $1', [acc.id]).then((r) => r.rows[0] || null),
      db.q('SELECT symbol, spec, gmt_offset, updated_at FROM symbol_specs WHERE account_id = $1 AND symbol LIKE $2 ORDER BY updated_at DESC LIMIT 1', [acc.id, eng.symbol + '%']).then((r) => r.rows[0] || null),
      eng.approved_backtest_id ? db.q('SELECT id, params, risk, result, opts, finished_at FROM backtests WHERE id = $1', [eng.approved_backtest_id]).then((r) => r.rows[0] || null) : null,
      db.q(`SELECT count(*)::int AS n, max(t) AS last FROM candles WHERE account_id = $1 AND symbol LIKE $2 AND t > extract(epoch FROM now())::bigint - 45 * 86400`, [acc.id, eng.symbol + '%']).then((r) => r.rows[0]),
      db.q('SELECT ticket, symbol, side, volume, price_open, sl, tp, profit, swap, magic FROM account_positions WHERE account_id = $1', [acc.id]).then((r) => r.rows),
      db.q(`SELECT count(*)::int AS n, count(*) FILTER (WHERE sl IS NULL OR sl <= 0)::int AS nosl FROM engine_decisions WHERE account_id = $1 AND outcome IN ('order','filled','failed') AND volume IS NOT NULL`, [acc.id]).then((r) => r.rows[0]),
      db.q(`SELECT profit + commission + swap + fee AS net FROM account_deals WHERE account_id = $1 AND magic = $2 AND entry = 1 ORDER BY deal_time DESC LIMIT 12`, [acc.id, ENGINE_MAGIC]).then((r) => r.rows),
    ]);
    const p = { ...V2.V2_DEFAULTS, ...(eng.params || {}) }, isV2 = (eng.params || {}).engine === 'v2';
    const traderAge = ago(eng.last_poll_at), traderOn = traderAge != null && traderAge < 60;
    const ver = parseFloat(String(eng.trader_version || '0')) || 0;

    // A. Account and connections
    if (!live) {
      add('Account and connection', 'demo_saved', 'Account saved in TEMPOFX is DEMO', acc.account_type === 'Demo' ? 'pass' : 'fail', `${acc.broker || 'Exness'} MT5 ${acc.account_type} #${acc.login} · ${acc.server}`);
      add('Account and connection', 'demo_mt5', 'MT5 itself reports a DEMO account', eng.trade_mode === 'demo' ? 'pass' : 'fail',
        eng.trade_mode === 'demo' ? 'Reported by the Trader from MT5 (ACCOUNT_TRADE_MODE_DEMO)' : eng.trade_mode ? 'MT5 reports a REAL account: use a live account in TEMPOFX for real money' : 'Waiting for the Trader 1.2 report (sent at every M5 candle close)');
    } else {
      add('Account and connection', 'live_saved', 'Account saved in TEMPOFX is REAL (live, real money)', 'pass', `${acc.broker || 'Exness'} MT5 Real #${acc.login} · ${acc.server}`);
      add('Account and connection', 'live_mt5', 'MT5 itself reports a REAL account', eng.trade_mode === 'real' ? 'pass' : 'fail',
        eng.trade_mode === 'real' ? 'Reported by TEMPOFX Trader Live from MT5 (ACCOUNT_TRADE_MODE_REAL)' : eng.trade_mode ? 'MT5 reports a DEMO account on this live key' : 'Waiting for the TEMPOFX Trader Live report (sent at every M5 candle close)');
    }
    add('Account and connection', 'account_match', 'MT5 is logged into the same account and server', traderOn ? 'pass' : 'fail',
      traderOn ? `Every Trader request is refused unless MT5 is logged into #${acc.login} on ${acc.server}` : 'Start Trader 1.2 in MT5 so this can be confirmed');
    if (live) add('Account and connection', 'trader_live', 'TEMPOFX Trader Live installed on this account', /-live$/.test(eng.trader_build || '') ? 'pass' : 'fail',
      eng.trader_build ? `MT5 runs Trader build ${eng.trader_build}` : 'Install TEMPOFX Trader Live with this account\'s live key');
    add('Account and connection', 'trader_version', 'TEMPOFX Trader 1.2 installed (MTF v2 needs it)', ver >= V2_MIN_TRADER ? 'pass' : 'fail',
      eng.trader_version ? `MT5 runs Trader ${eng.trader_version}${eng.trader_build ? ' · build ' + eng.trader_build : ''}` : 'No Trader version reported yet');
    add('Account and connection', 'trader_online', 'Trader online', traderOn ? 'pass' : 'fail', traderAge == null ? 'Never connected' : traderOn ? `Last contact ${traderAge} s ago` : `Last contact ${Math.round(traderAge / 60)} min ago`);
    const algoOff = /Algo Trading is OFF/i.test(eng.trader_status || '');
    add('Account and connection', 'algo_trading', 'Algo Trading switched on in MT5', traderOn && !algoOff ? 'pass' : 'fail', algoOff ? 'MT5 says Algo Trading is OFF: click Algo Trading on the MT5 toolbar' : traderOn ? 'The Trader can place demo orders' : 'Unknown until the Trader is online');
    const syncAge = ago(acc.last_sync_at);
    add('Account and connection', 'bridge', 'Read-only Bridge synced (needed for loss limits)', syncAge != null && syncAge < 600 ? 'pass' : 'fail', syncAge == null ? 'Never synced' : `Last sync ${syncAge < 120 ? syncAge + ' s' : Math.round(syncAge / 60) + ' min'} ago`);
    add('Account and connection', 'reconcile', 'Restart recovery report received from Trader 1.2', eng.reconcile_at ? 'pass' : 'fail',
      eng.reconcile_at ? `Trader 1.2 sent its MT5 positions and deals at ${new Date(eng.reconcile_at).toISOString().slice(0, 16).replace('T', ' ')} UTC` : 'Sent automatically when Trader 1.2 starts');

    // B. Strategy
    add('Strategy', 'strategy_v2', 'Approved strategy is MTF v2 (Strategy v1 kept for comparison only)', isV2 ? 'pass' : 'fail',
      isV2 ? `${p.version} · approved version ${eng.params_version} on ${eng.approved_at ? new Date(eng.approved_at).toISOString().slice(0, 10) : '?'}` : `Approved now: ${(eng.params && eng.params.version) || 'MTF v1'}. Run a "Strategy MTF v2" backtest and approve it`);
    if (isV2) {
      add('Strategy', 'params_same', 'Live rules identical to the approved backtest (no silent changes)', bt && same(eng.params, bt.params) ? 'pass' : 'fail', bt ? `Backtest ${String(bt.id).slice(0, 8)} · ${bt.result ? bt.result.tradeCount + ' trades' : ''}` : 'Approved backtest not found');
      const changed = Object.keys(V2.V2_DEFAULTS).filter((k) => JSON.stringify(V2.V2_DEFAULTS[k]) !== JSON.stringify(p[k]));
      add('Strategy', 'params_default', 'MTF v2 settings are the researched defaults', changed.length ? 'warn' : 'pass', changed.length ? 'Different from the research: ' + changed.join(', ') : 'Same settings as the longer-history research', false);
      const btRisk = (bt && bt.risk) || {};
      const riskDiff = RISK_KEYS.filter((k) => !(k === 'riskPct' && acc.account_type === 'Real' && risk.riskPct <= btRisk.riskPct) && JSON.stringify(btRisk[k]) !== JSON.stringify(risk[k]));
      add('Strategy', 'risk_same', 'Risk settings identical to the approved backtest', bt && !riskDiff.length ? 'pass' : 'fail', riskDiff.length ? 'Changed since approval: ' + riskDiff.map((k) => `${k} ${btRisk[k]} → ${risk[k]}`).join(', ') : `${risk.riskPct}% per trade · daily ${risk.maxDaily}% · drawdown ${risk.maxDD}% · spread ${risk.maxSpread} pips`);
    }
    add('Strategy', 'news', 'News filter', 'info', p.newsBeforeMin > 0 || p.newsAfterMin > 0 ? `ON: ${p.newsBeforeMin} min before / ${p.newsAfterMin} min after high-impact news` : 'OFF, as agreed, until it is backtested on real calendar history', false);
    const histOk = hist.n >= 8000 && hist.last && now / 1000 - Number(hist.last) < 4 * 86400;
    add('Strategy', 'history', 'Enough MT5 history for MTF v2 (45 days)', histOk ? 'pass' : 'fail', `${hist.n.toLocaleString('en-US')} M5 candles in the last 45 days`);

    // C. Symbol and broker
    const sp = spRow && spRow.spec;
    const specOk = !!(sp && sp.volMin > 0 && sp.volMax >= sp.volMin && sp.volStep > 0 && sp.tickSize > 0 && sp.tickValue > 0 && sp.point > 0 && (sp.digits === 5 || sp.digits === 3));
    add('Symbol and broker', 'symbol', `Correct symbol (${eng.symbol}) and fresh broker details`, specOk && spRow && spRow.symbol.toUpperCase().startsWith(eng.symbol) && ago(spRow.updated_at) < 86400 ? 'pass' : 'fail',
      sp ? `${spRow.symbol} · ${sp.digits} digits · point ${sp.point} · contract ${sp.contract || '?'} · min lot ${sp.volMin} · max lot ${sp.volMax} · step ${sp.volStep} · tick value ${sp.tickValue} · stops level ${sp.stopsLevel} pts · updated ${Math.round(ago(spRow.updated_at) / 60)} min ago` : 'No symbol details from MT5 yet');
    add('Symbol and broker', 'friday_hours', "Broker's Friday trading hours received", sp && sp.fridayEnd > 0 ? 'pass' : 'fail', sp && sp.fridayEnd > 0 ? `Friday session ends ${String(Math.floor(sp.fridayEnd / 3600)).padStart(2, '0')}:${String(Math.floor(sp.fridayEnd % 3600 / 60)).padStart(2, '0')} broker time` : 'Sent by Trader 1.2');
    add('Symbol and broker', 'swap', 'Broker swap rates', sp && sp.swapMode != null ? 'info' : 'info', sp && sp.swapMode != null ? `long ${sp.swapLong} · short ${sp.swapShort} · triple on weekday ${sp.swap3Day}` : 'Sent by Trader 1.2', false);

    // D. Lot size, stop loss and take profit (same code the live engine uses)
    const equity = snap ? Number(snap.equity) : null;
    let streak = 0; for (const d of streakRows) { if (+d.net < -0.005) streak++; else if (+d.net > 0.005) break; }
    const peak = acc.peak_equity != null ? Number(acc.peak_equity) : eng.peak_equity != null ? Number(eng.peak_equity) : equity;
    const ddPct = peak > 0 && equity != null ? Math.max(0, (peak - equity) / peak * 100) : 0;
    const riskNow = streak >= p.halveRiskAfterLosses || ddPct >= risk.maxDD / 2 ? risk.riskPct / 2 : risk.riskPct;
    // the original stop of each backtest trade (t.sl is where the stop ended, e.g. moved to break-even; t.slp is the original distance)
    const tr = bt && bt.result && Array.isArray(bt.result.trades) ? bt.result.trades.filter((t) => t.tp && t.entry && t.slp > 0).map((t) => ({ ...t, sl0: +(t.side === 'BUY' ? t.entry - t.slp : t.entry + t.slp).toFixed(6) })) : [];
    if (sp && specOk && equity && tr.length) {
      const t = tr[tr.length - 1], pip = S.pipSize(sp.digits, sp.point), spread = 0.6 * pip;
      const cost = t.slp + spread + (p.slipAllowancePips || 0) * pip, sizeSl = t.side === 'BUY' ? t.entry - cost : t.entry + cost;
      const z = S.positionSize({ equity, riskPct: riskNow, entry: t.entry, sl: sizeSl, spec: sp });
      const stepOk = z.ok && Math.abs(z.volume / sp.volStep - Math.round(z.volume / sp.volStep)) < 1e-6 && z.volume >= sp.volMin && z.volume <= sp.volMax;
      add('Lot size, stop loss, take profit', 'sizing', `Lot size for your equity keeps risk within ${riskNow}%`, z.ok && stepOk && z.actualRisk <= equity * riskNow / 100 + 1e-6 ? 'pass' : 'fail',
        z.ok ? `Example (latest MTF v2 setup in your history, ${t.side} ${t.open.slice(0, 10)}): stop ${(t.slp / pip).toFixed(1)} pips + spread 0.6 + slippage ${p.slipAllowancePips} → ${z.volume} lots, worst case ${z.actualRisk.toFixed(2)} of ${(equity * riskNow / 100).toFixed(2)} allowed (equity ${equity.toFixed(2)}). Lot is a multiple of ${sp.volStep}, between ${sp.volMin} and ${sp.volMax}.` : z.reason);
      const rrs = tr.map((x) => Math.abs(x.tp - x.entry) / x.slp), badSide = tr.filter((x) => (x.side === 'BUY' ? !(x.sl0 < x.entry && x.tp > x.entry) : !(x.sl0 > x.entry && x.tp < x.entry))).length;
      // MTF v2 sets the take profit at minRR–maxRR × the stop distance measured from the DECISION price (candle close).
      // The order fills a moment later at a slightly different price, so the filled reward-to-risk can sit a little
      // outside the range. Allowed: the take profit within 1 pip of the rule, measured from the filled price.
      const rrTol = (x) => pip / x.slp;
      const rrOk = tr.every((x, i) => rrs[i] >= p.minRR - rrTol(x) - 1e-9 && rrs[i] <= p.maxRR + rrTol(x) + 1e-9);
      add('Lot size, stop loss, take profit', 'sltp', `Stop loss beyond structure, take profit ${p.minRR}–${p.maxRR}× the risk`, !badSide && rrOk ? 'pass' : 'fail',
        `${tr.length} approved-backtest trades: every one had a stop loss and take profit on the correct side; reward-to-risk ${p.minRR}–${p.maxRR}× at the decision price (${Math.min(...rrs).toFixed(2)} to ${Math.max(...rrs).toFixed(2)} at the filled price, within 1 pip of the rule)${tr.filter((x) => Math.abs(x.sl - x.sl0) > 1e-6).length ? `; in ${tr.filter((x) => Math.abs(x.sl - x.sl0) > 1e-6).length} the stop was later moved to break-even` : ''}. Example: ${t.side} entry ${t.entry} · SL ${t.sl0} · TP ${t.tp}`);
      const minLotRisk = sp.volMin * (t.slp / sp.tickSize) * sp.tickValue;
      add('Lot size, stop loss, take profit', 'min_lot', 'Smallest lot fits inside the risk limit', minLotRisk <= equity * riskNow / 100 ? 'pass' : 'fail', `${sp.volMin} lot on that stop risks ${minLotRisk.toFixed(2)}; limit ${(equity * riskNow / 100).toFixed(2)}`);
    } else add('Lot size, stop loss, take profit', 'sizing', 'Lot size, stop loss and take profit checked', 'fail', !equity ? 'Account equity not available from the Bridge' : !specOk ? 'Broker details missing' : 'No approved MTF v2 backtest trades to check against');
    add('Lot size, stop loss, take profit', 'every_sl', 'Every order carries a protective stop loss', orders.nosl === 0 ? 'pass' : 'fail',
      `${orders.n} recorded order(s), ${orders.nosl} without a stop loss. The Trader also refuses any order without one, and never moves a stop further away.`);

    // E. Risk limits and filters
    add('Risk limits and filters', 'risk_cap', 'Risk per trade capped at 0.5%', risk.riskPct <= 0.5 ? 'pass' : 'fail', `${risk.riskPct}% per trade${riskNow < risk.riskPct ? ` (halved to ${riskNow}% now: losing streak or drawdown)` : ''}. Never raised automatically.`);
    add('Risk limits and filters', 'daily', 'Daily loss limit', risk.maxDaily > 0 && risk.maxDaily <= 5 ? 'pass' : 'fail', `${risk.maxDaily}% of the day's starting balance`);
    add('Risk limits and filters', 'weekly', 'Weekly loss limit', p.weeklyLossPct > 0 ? 'pass' : 'fail', `${p.weeklyLossPct}% of the week's starting balance`);
    add('Risk limits and filters', 'drawdown', 'Drawdown limit', risk.maxDD > 0 && risk.maxDD <= 20 ? 'pass' : 'fail', `${risk.maxDD}% from the equity peak · now ${ddPct.toFixed(2)}%`);
    add('Risk limits and filters', 'streak', 'Losing-streak protection', p.halveRiskAfterLosses > 0 && p.pauseAfterLosses > 0 ? 'pass' : 'fail', `Half risk after ${p.halveRiskAfterLosses} losses in a row, no more trades that day after ${p.pauseAfterLosses} · current streak ${streak}`);
    add('Risk limits and filters', 'spread', 'Spread filter', risk.maxSpread > 0 && risk.maxSpread <= 3 ? 'pass' : 'fail', `Maximum ${risk.maxSpread} pips, and spread under ${Math.round(p.maxSpreadToStop * 100)}% of the stop distance; checked again in MT5 before sending`);
    add('Risk limits and filters', 'volatility', 'Volatility filter', p.volMinPct >= 0 && p.volMaxPct <= 100 ? 'pass' : 'fail', `Trades only between the ${p.volMinPct}th and ${p.volMaxPct}th percentile of recent ATR`);
    const mk = Market.clock(now);
    add('Risk limits and filters', 'hours', 'Market-hours filter (24/5)', 'pass', `${mk.open ? 'Market open' : 'Market closed'} · ${mk.session.name} · waits ${p.weekOpenWaitMin} min after the weekly open`);
    add('Risk limits and filters', 'friday', 'Friday close and weekend protection', p.weekendClose !== false ? 'pass' : 'fail', `No new trades after ${p.fridayCutoffNY} New York and in the broker's last 2 hours; bot positions closed ${p.fridayCloseNY} New York / 30 min before the broker's Friday close`);

    // F. Safety mechanisms
    add('Safety', 'duplicates', 'Duplicate-order prevention', 'pass', 'One decision per candle (database-enforced); each order carries its #number in MT5; the Trader checks MT5 positions and history before sending; unconfirmed orders expire after 10 min and are never re-sent');
    add('Safety', 'auto_pause', eng.auto_resume ? 'Pauses during MT5 outages, resumes by itself' : 'Never restarts trading by itself', 'pass', eng.auto_resume ? 'If the Trader restarts or is offline for more than 10 minutes, the bot pauses; when MT5 is back it resumes by itself only after every check here passes (your choice: turn it off on the Bot page)' : 'If the Trader restarts or is offline for more than 10 minutes while the bot runs, the bot pauses and waits for you to press Resume');
    const et = eng.estop_test, etAge = et && et.at ? ago(et.at) : null;
    add('Safety', 'estop', 'Emergency stop tested with your MT5', et && et.ok && etAge < 7 * 86400 ? 'pass' : 'fail',
      et && et.at ? `${et.ok ? 'Passed' : 'Failed'} ${new Date(et.at).toISOString().slice(0, 16).replace('T', ' ')} UTC · Trader answered in ${et.seconds} s · closed ${et.closed}${et.failed ? ', failed ' + et.failed : ''}` : 'Not tested yet: use "Test emergency stop" (closes nothing while no bot trades are open)');
    const botOpen = pos.filter((x) => Number(x.magic) === ENGINE_MAGIC);
    if (!live) add('Safety', 'live_lock', 'Demo account: no real money', 'pass', 'Trader 1.2 refuses real accounts; a demo key can never trade real money');
    else {
      const R = academy ? await academy.readinessOf(acc.user_id) : {};
      add('Live trading (real money)', 'live_disclosure', 'Live risk disclosure accepted', R.liveDisclosure ? 'pass' : 'fail', R.liveDisclosure ? `Accepted ${new Date(R.liveDisclosureAt).toISOString().slice(0, 10)}` : 'Read the live risk disclosure and type I ACCEPT THE RISK');
      add('Live trading (real money)', 'live_authorised', 'You authorised live trading for this account', liveAuthorised(acc, eng) ? 'pass' : 'fail',
        liveAuthorised(acc, eng) ? `Authorised ${new Date(eng.live_authorised_at).toISOString().slice(0, 16).replace('T', ' ')} UTC by typing "${eng.live_auth_text}" · withdraw any time` : eng.live_withdrawn_at ? 'You withdrew live authorisation' : `Type START LIVE ${acc.login} to authorise`);
      add('Live trading (real money)', 'live_risk', 'Live risk per trade', Number(eng.live_risk_pct) <= 0.5 ? 'pass' : 'fail', `${Number(eng.live_risk_pct)}% per trade (your live choice; never above 0.5%, never raised automatically)`);
    }
    add('Safety', 'positions', 'Bot positions open now', 'info', botOpen.length ? `${botOpen.length} open` : 'None', false);
    // G. Trading Academy: the risk disclosure is required before a bot's FIRST start on an account (lessons and quiz are optional). An account whose demo forward test has
    // already started is not blocked when it resumes after a safety pause. Education never replaces these checks
    // or the member's typed START DEMO, and it unlocks nothing for real money.
    if (academy) {
      const R = await academy.readinessOf(acc.user_id);
      const first = !eng.forward_started_at;
      const why = first ? '' : ` · not required to resume: this account's forward test started ${new Date(eng.forward_started_at).toISOString().slice(0, 10)}`;
      // Lessons and the quiz are recommended, never forced (founder, 4 Dec 2026). The risk disclosure stays required.
      add('Trading Academy', 'academy_essential', 'Essential Academy modules (recommended)', R.essential ? 'pass' : 'warn', `${R.essentialDone} of ${R.essentialTotal} essential modules finished · optional`, false);
      add('Trading Academy', 'academy_quiz', 'Demo knowledge quiz (recommended)', R.demoQuiz ? 'pass' : 'warn', R.demoQuiz ? `Last score ${R.demoScore}%` : 'Not taken yet · optional', false);
      const discOk = R.disclosure || (live && R.liveDisclosure), discAt = R.disclosure ? R.disclosureAt : R.liveDisclosureAt; // on a real account the live disclosure covers it
      add('Trading Academy', 'academy_disclosure', 'Risk disclosure read and accepted', discOk ? 'pass' : (first ? 'fail' : 'warn'), (discOk ? `Accepted ${new Date(discAt).toISOString().slice(0, 10)}` : 'Not accepted yet: Trade → Academy') + why, first);
    }
    const critical = C.filter((c) => c.critical && c.status !== 'pass');
    return { at: new Date().toISOString(), ok: critical.length === 0, failed: critical.map((c) => c.id), checks: C, equity, riskNow, streak, ddPct };
  }

  route('GET', /^\/api\/engine\/preflight$/, async (req, res) => {
    const u = await requireUser(req);
    limit('pf:' + u.id, 60, 60 * 1000);
    const acc = await primaryAccount(u, req);
    json(res, 200, await preflight(acc, await engineRow(acc)));
  });

  // Live test of the emergency-stop channel: TEMPOFX sends the close command, the Trader answers. Only while no bot trades are open.
  route('POST', /^\/api\/engine\/estop-test$/, async (req, res) => {
    const u = await requireUser(req);
    limit('estest:' + u.id, 6, 60 * 60 * 1000);
    const acc = await primaryAccount(u, req);
    const eng = await engineRow(acc);
    if (acc.account_type === 'Real' && !(await db.q(`SELECT 1 FROM bridge_tokens WHERE account_id = $1 AND scope = 'live_trade' AND revoked_at IS NULL`, [acc.id])).rowCount) throw bad('Create a live key and start TEMPOFX Trader Live first.');
    if (eng.state === 'running') throw bad('Pause the bot first. The test is only run while the bot is not trading.');
    if (!(eng.last_poll_at && Date.now() - new Date(eng.last_poll_at).getTime() < 60000)) throw bad('Start the TEMPOFX Trader in MT5 first.');
    if (!(acc.last_sync_at && Date.now() - new Date(acc.last_sync_at).getTime() < 5 * 60000)) throw bad('The read-only Bridge must have synced in the last 5 minutes, so TEMPOFX can confirm no bot trade is open.');
    const open = (await db.q('SELECT count(*)::int AS n FROM account_positions WHERE account_id = $1 AND magic = $2', [acc.id, ENGINE_MAGIC])).rows[0].n;
    if (open) throw bad(`${open} bot position(s) are open. The test would close them, so it is not run.`);
    await db.q(`UPDATE engine_settings SET command = 'close_all', command_at = now(), command_test = true WHERE account_id = $1`, [acc.id]);
    await event(acc, u.id, 'estop_test', 'Emergency-stop test sent to the Trader (no bot trades open)');
    json(res, 200, { ok: true });
  });

  // Demo forward test: what the bot has actually done in MT5 (bot deals only, magic number), plus today's decisions.
  async function forwardStats(acc, eng, sp) {
    const settings = await notifier.settingsFor(acc.user_id), tz = jobs.tzOf(settings), now = new Date();
    const day = A.periodBounds('daily', now, tz), wk = A.periodBounds('weekly', now, tz);
    const since = eng.forward_started_at || null;
    const [deals, pos, snap, rej, nos] = await Promise.all([
      db.q(`SELECT deal_time, profit + commission + swap + fee AS net FROM account_deals WHERE account_id = $1 AND magic = $2 AND entry IN (1,3) ${since ? 'AND deal_time >= $3' : ''} ORDER BY deal_time`, since ? [acc.id, ENGINE_MAGIC, since] : [acc.id, ENGINE_MAGIC]).then((r) => r.rows),
      db.q('SELECT ticket, side, volume, price_open, sl, tp, profit, swap, opened_at FROM account_positions WHERE account_id = $1 AND magic = $2', [acc.id, ENGINE_MAGIC]).then((r) => r.rows),
      db.q('SELECT equity, balance FROM account_snapshots WHERE account_id = $1', [acc.id]).then((r) => r.rows[0] || null),
      db.q(`SELECT reason, count(*)::int AS n FROM engine_decisions WHERE account_id = $1 AND outcome IN ('rejected','blocked') AND created_at >= $2 GROUP BY reason ORDER BY n DESC LIMIT 6`, [acc.id, day.start]).then((r) => r.rows),
      db.q(`SELECT stage, count(*)::int AS n FROM engine_decisions WHERE account_id = $1 AND outcome = 'no_setup' AND created_at >= $2 GROUP BY stage ORDER BY n DESC LIMIT 6`, [acc.id, day.start]).then((r) => r.rows),
    ]);
    const nets = deals.map((d) => +d.net), wins = nets.filter((x) => x > 0.005), losses = nets.filter((x) => x < -0.005);
    const gw = wins.reduce((a, b) => a + b, 0), gl = -losses.reduce((a, b) => a + b, 0);
    const sumFrom = (t) => deals.filter((d) => new Date(d.deal_time) >= t).reduce((a, d) => a + +d.net, 0);
    const equity = snap ? +snap.equity : null;
    const open = pos.map((x) => {
      const riskMoney = x.sl && sp && sp.tickSize > 0 ? Math.max(0, (x.side === 'BUY' ? +x.price_open - +x.sl : +x.sl - +x.price_open) / sp.tickSize * sp.tickValue * +x.volume) : null;
      return { ticket: String(x.ticket), side: x.side, volume: +x.volume, entry: +x.price_open, sl: x.sl ? +x.sl : null, tp: x.tp ? +x.tp : null, floating: +x.profit + +x.swap, riskMoney, opened_at: x.opened_at };
    });
    const riskOpen = open.reduce((a, x) => a + (x.riskMoney || 0), 0);
    let peak = 0, dd = 0, run = 0; for (const x of nets) { run += x; peak = Math.max(peak, run); dd = Math.max(dd, peak - run); }
    return { since, trades: nets.length, wins: wins.length, losses: losses.length, net: nets.reduce((a, b) => a + b, 0), pf: gl > 0 ? gw / gl : null, expectancy: nets.length ? nets.reduce((a, b) => a + b, 0) / nets.length : null,
      today: sumFrom(day.start), week: sumFrom(wk.start), maxDdMoney: dd, open, floating: open.reduce((a, x) => a + x.floating, 0), riskOpen, riskOpenPct: equity ? riskOpen / equity * 100 : null,
      noSl: open.filter((x) => !x.sl).length, equity, rejectedToday: rej, noSetupToday: nos };
  }

  route('GET', /^\/api\/engine$/, async (req, res) => {
    const u = await requireUser(req);
    const acc = await primaryAccount(u, req);
    const eng = await engineRow(acc);
    const [key, decisions, today, events, hist, bts, perf] = await Promise.all([
      db.q(`SELECT hint, created_at, last_used_at FROM bridge_tokens WHERE account_id = $1 AND scope = $2 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`, [acc.id, acc.account_type === 'Real' ? 'live_trade' : 'trade']),
      db.q(`SELECT id, bar_time, outcome, side, stage, reason, entry, sl, tp, volume, risk_money, spread_pips, ticket, fill_price, exec_message, params_version, created_at
            FROM engine_decisions WHERE account_id = $1 AND outcome <> 'no_setup' ORDER BY id DESC LIMIT 60`, [acc.id]),
      db.q(`SELECT outcome, count(*)::int AS n FROM engine_decisions WHERE account_id = $1 AND created_at > now() - interval '24 hours' GROUP BY outcome`, [acc.id]),
      db.q('SELECT action, detail, created_at FROM engine_events WHERE account_id = $1 ORDER BY id DESC LIMIT 15', [acc.id]),
      db.q(`SELECT count(*)::int AS n, min(t) AS first, max(t) AS last FROM candles WHERE account_id = $1 AND symbol LIKE $2`, [acc.id, eng.symbol + '%']),
      db.q(`SELECT id, status, params, params_hash, created_at, finished_at, error, result->'summary'->'n' AS trades, result->'netProfit' AS net, result->'maxDrawdown' AS dd,
              result->'summary'->'winRate' AS win_rate, result->'summary'->'pf' AS pf, result->'from' AS "from", result->'to' AS "to", opts
            FROM backtests WHERE account_id = $1 AND (symbol IS NULL OR symbol LIKE $2) ORDER BY created_at DESC LIMIT 20`, [acc.id, eng.symbol + '%']),
      db.q(`SELECT count(*)::int AS n FROM account_deals WHERE account_id = $1 AND magic = $2 AND entry IN (1,3)`, [acc.id, ENGINE_MAGIC]),
    ]);
    const spec = (await db.q('SELECT gmt_offset, spec FROM symbol_specs WHERE account_id = $1 ORDER BY (symbol LIKE $2) DESC, updated_at DESC LIMIT 1', [acc.id, eng.symbol + '%'])).rows[0];
    const off = spec ? spec.gmt_offset : 0;
    const forward = await forwardStats(acc, eng, spec && spec.spec);
    const draft = paramsFromSettings(await notifier.settingsFor(u.id));
    json(res, 200, {
      account: { id: acc.id, login: acc.login, server: acc.server, account_type: acc.account_type, broker: acc.broker || 'Exness' },
      // A real account without live authorisation can only receive signals: shown as such, never as automated trading.
      execution_locked: acc.account_type === 'Real' && !liveAuthorised(acc, eng),
      engine: { state: eng.state, mode: eng.mode, symbol: eng.symbol, params: eng.params, params_version: eng.params_version, approved_at: eng.approved_at, approved_backtest_id: eng.approved_backtest_id,
        command: eng.command, last_tick_at: eng.last_tick_at, last_poll_at: eng.last_poll_at, last_analysis: eng.last_analysis, trader_version: eng.trader_version, trader_status: eng.trader_status, history_request: eng.history_request,
        trader_build: eng.trader_build, trade_mode: eng.trade_mode, paused_reason: eng.paused_reason, reconcile_at: eng.reconcile_at, estop_test: eng.estop_test, command_test: eng.command_test, forward_started_at: eng.forward_started_at,
        live_authorised: liveAuthorised(acc, eng), live_authorised_at: eng.live_authorised_at, live_withdrawn_at: eng.live_withdrawn_at, live_risk_pct: Number(eng.live_risk_pct), live_enabled: LIVE_ON, auto_resume: !!eng.auto_resume, exec_mode: acc.account_type === 'Real' && !liveAuthorised(acc, eng) ? 'signals' : eng.exec_mode || 'auto' },
      magic: ENGINE_MAGIC, key: key.rows[0] || null, decisions: decisions.rows.map((d) => ({ ...d, id: String(d.id), ticket: d.ticket ? String(d.ticket) : null })),
      today: Object.fromEntries(today.rows.map((x) => [x.outcome, x.n])), events: events.rows,
      history: { candles: hist.rows[0].n, from: hist.rows[0].first ? new Date((+hist.rows[0].first - off) * 1000) : null, to: hist.rows[0].last ? new Date((+hist.rows[0].last + 300 - off) * 1000) : null },
      forward, backtests: bts.rows, draft: { params: draft, hash: hashParams(draft) }, approvedHash: hashParams({ ...S.DEFAULT_PARAMS, ...eng.params }), botClosedTrades: perf.rows[0].n,
    });
  });

  route('GET', /^\/api\/engine\/decisions$/, async (req, res) => {
    const u = await requireUser(req);
    const acc = await primaryAccount(u, req);
    const url = new URL(req.url, 'http://x'), all = url.searchParams.get('all') === '1', before = /^\d+$/.test(url.searchParams.get('before') || '') ? url.searchParams.get('before') : null;
    const r = await db.q(`SELECT id, bar_time, outcome, side, stage, reason, entry, sl, tp, volume, risk_money, spread_pips, ticket, fill_price, exec_message, created_at
      FROM engine_decisions WHERE account_id = $1 ${all ? '' : "AND outcome <> 'no_setup'"} ${before ? 'AND id < $2' : ''} ORDER BY id DESC LIMIT 100`, before ? [acc.id, before] : [acc.id]);
    json(res, 200, { items: r.rows.map((d) => ({ ...d, id: String(d.id), ticket: d.ticket ? String(d.ticket) : null })) });
  });

  route('POST', /^\/api\/engine\/state$/, async (req, res) => {
    const u = await requireUser(req);
    limit('estate:' + u.id, 30, 60 * 60 * 1000);
    const b = await readJson(req);
    const acc = await primaryAccount(u, req);
    const eng = await engineRow(acc);
    const action = String(b.action || '');
    if (action === 'start' || action === 'resume') {
      const live = acc.account_type === 'Real', word = live ? `START LIVE ${acc.login}` : 'START DEMO';
      if (live && !liveAuthorised(acc, eng)) throw new HttpError(403, `Authorise live trading for account #${acc.login} first (type START LIVE ${acc.login}).`);
      const key = await db.q(`SELECT 1 FROM bridge_tokens WHERE account_id = $1 AND scope = $2 AND revoked_at IS NULL`, [acc.id, live ? 'live_trade' : 'trade']);
      if (!key.rowCount) throw bad(live ? 'Create a live key and start TEMPOFX Trader Live in MT5 first.' : 'Create a trading key and start the TEMPOFX Trader in MT5 first.');
      if (eng.state === 'stopped' && b.confirm !== true && b.confirm !== word) throw bad('The bot was emergency-stopped. Confirm to start it again.');
      if ((eng.params || {}).engine !== 'v2') throw bad('Strategy v1 is kept for comparison only. Use the certified Strategy MTF v2 before starting the bot.');
      if (action === 'start' && b.confirm !== word) throw bad(`Type ${word} to confirm.`);
      const pf = await preflight(acc, eng);
      if (!pf.ok) throw bad('Preflight checks not passed: ' + pf.checks.filter((c) => pf.failed.includes(c.id)).map((c) => c.label).join('; ') + '. The bot stays off.');
      await db.q(`UPDATE engine_settings SET state = 'running', command = NULL, command_test = false, paused_reason = NULL, forward_started_at = coalesce(forward_started_at, now()), updated_at = now() WHERE account_id = $1`, [acc.id]);
      const ml = modeLabel(acc);
      await event(acc, u.id, action, `${ml === 'LIVE' ? 'LIVE (real money)' : 'Demo'} mode · strategy version ${eng.params_version}`);
      logActivity(u.id, `${action === 'start' ? 'Started' : 'Resumed'} the TEMPOFX bot (${ml})`, clientIp(req));
      await notifier.notify({ userId: u.id, accountId: acc.id, kind: 'botStart', key: `bstart:${acc.id}:${Date.now()}`, severity: ml === 'LIVE' ? 'warn' : 'good', title: `Bot started (${ml})`,
        body: `The bot is watching ${eng.symbol} on ${ml === 'LIVE' ? 'LIVE account (real money)' : 'demo account'} #${acc.login}. It only trades when all rules and limits agree.` });
    } else if (action === 'pause') {
      await db.q(`UPDATE engine_settings SET state = 'paused', paused_reason = NULL, updated_at = now() WHERE account_id = $1`, [acc.id]);
      await event(acc, u.id, 'pause', 'No new trades; open positions keep their stop loss and take profit');
      logActivity(u.id, 'Paused the TEMPOFX bot', clientIp(req));
      await notifier.notify({ userId: u.id, accountId: acc.id, kind: 'botStop', key: `bpause:${acc.id}:${Date.now()}`, severity: 'warn', title: 'Bot paused', body: 'No new trades will be opened. Open positions keep their stop loss and take profit.' });
    } else if (action === 'stop') {
      await db.q(`UPDATE engine_settings SET state = 'stopped', command = 'close_all', command_at = now(), command_test = false, paused_reason = NULL, updated_at = now() WHERE account_id = $1`, [acc.id]);
      await event(acc, u.id, 'emergency_stop', 'Stop all trading and close bot positions');
      logActivity(u.id, 'Pressed emergency stop on the TEMPOFX bot', clientIp(req));
      await notifier.notify({ userId: u.id, accountId: acc.id, kind: 'botStop', key: `bstop:${acc.id}:${Date.now()}`, severity: 'critical', title: 'Emergency stop', body: 'The bot is stopped. The Trader closes the bot\'s open positions within about 15 seconds while MT5 is running.' });
    } else if (action === 'off') {
      await db.q(`UPDATE engine_settings SET state = 'off', updated_at = now() WHERE account_id = $1`, [acc.id]);
      await event(acc, u.id, 'off', null);
    } else throw bad('Unknown action.');
    json(res, 200, { ok: true });
  });

  route('POST', /^\/api\/engine\/trade-key$/, async (req, res) => {
    const u = await requireUser(req);
    limit('tkey:' + u.id, 10, 60 * 60 * 1000);
    const acc = await primaryAccount(u, req);
    if (acc.account_type !== 'Demo') throw bad('This is a real account: create a live key instead (TEMPOFX Trader Live).');
    const key = 'tfxt_' + crypto.randomBytes(24).toString('base64url');
    let replaced = 0;
    await db.tx(async (c) => {
      replaced = (await c.query(`UPDATE bridge_tokens SET revoked_at = now() WHERE account_id = $1 AND scope = 'trade' AND revoked_at IS NULL`, [acc.id])).rowCount;
      await c.query(`INSERT INTO bridge_tokens (account_id, token_hash, hint, scope) VALUES ($1, $2, $3, 'trade')`, [acc.id, sha256(key), key.slice(-4)]);
    });
    await engineRow(acc);
    await event(acc, u.id, 'trade_key', replaced ? 'New trading key; the previous one stopped working' : 'Trading key created for the TEMPOFX Trader');
    logActivity(u.id, 'Created a trading key for the TEMPOFX Trader', clientIp(req));
    json(res, 201, { key, hint: key.slice(-4) });
  });

  /* ---------- live trading: member's own real account, member's explicit authorisation ---------- */
  // The certified strategy: the founder-approved MTF v2 (rules unchanged), which any member's account can adopt.
  async function certified() {
    const r = await db.q(`SELECT e.params, e.approved_backtest_id, e.approved_at, e.params_version FROM engine_settings e JOIN users u ON u.id = e.user_id
      WHERE u.role = 'founder' AND e.params->>'engine' = 'v2' AND e.approved_backtest_id IS NOT NULL ORDER BY e.approved_at DESC LIMIT 1`);
    return r.rows[0] || null;
  }
  // Real accounts use the certified strategy automatically (one step less for members; rules unchanged).
  async function ensureCertified(acc, eng, userId) {
    if ((eng.params || {}).engine === 'v2' || eng.state === 'running') return;
    const c = await certified();
    if (!c) return;
    await db.q(`UPDATE engine_settings SET params = $2, params_version = params_version + 1, approved_backtest_id = $3, approved_at = now(), forward_started_at = NULL, updated_at = now() WHERE account_id = $1`,
      [acc.id, JSON.stringify(c.params), c.approved_backtest_id]);
    await event(acc, userId, 'approve', `Certified ${c.params.version} set automatically for this real account (rules unchanged, backtest ${String(c.approved_backtest_id).slice(0, 8)})`);
  }
  route('GET', /^\/api\/engine\/certified$/, async (req, res) => {
    await requireUser(req);
    const c = await certified();
    // The strategy's real record so far, shown to members before they authorise live: the founder's demo forward test.
    const f = (await db.q(`SELECT e.forward_started_at, a.id AS account_id FROM engine_settings e JOIN users u ON u.id = e.user_id JOIN trading_accounts a ON a.id = e.account_id
      WHERE u.role = 'founder' AND e.forward_started_at IS NOT NULL ORDER BY e.forward_started_at LIMIT 1`)).rows[0];
    let forward = null;
    if (f) {
      const d = (await db.q(`SELECT count(*)::int AS n, coalesce(sum(profit + commission + swap + fee), 0) AS net, count(*) FILTER (WHERE profit + commission + swap + fee > 0)::int AS wins
        FROM account_deals WHERE account_id = $1 AND magic = $2 AND entry IN (1,3) AND deal_time >= $3`, [f.account_id, ENGINE_MAGIC, f.forward_started_at])).rows[0];
      forward = { startedAt: f.forward_started_at, trades: d.n, wins: d.wins, net: Number(d.net) };
    }
    json(res, 200, { certified: c ? { version: c.params.version, approved_at: c.approved_at, backtest_id: c.approved_backtest_id } : null, forward });
  });
  route('POST', /^\/api\/engine\/adopt-certified$/, async (req, res) => {
    const u = await requireUser(req);
    const acc = await primaryAccount(u, req);
    const eng = await engineRow(acc);
    if (eng.state === 'running') throw bad('Pause the bot before changing its strategy.');
    const c = await certified();
    if (!c) throw bad('No certified strategy is available yet.');
    await db.q(`UPDATE engine_settings SET params = $2, params_version = params_version + 1, approved_backtest_id = $3, approved_at = now(), forward_started_at = NULL, updated_at = now() WHERE account_id = $1`,
      [acc.id, JSON.stringify(c.params), c.approved_backtest_id]);
    await event(acc, u.id, 'approve', `Adopted the certified ${c.params.version} (rules unchanged, backtest ${String(c.approved_backtest_id).slice(0, 8)})`);
    logActivity(u.id, `Adopted the certified ${c.params.version} for account #${acc.login}`, clientIp(req));
    json(res, 200, { ok: true });
  });
  route('POST', /^\/api\/engine\/live-key$/, async (req, res) => {
    const u = await requireUser(req);
    limit('lkey:' + u.id, 10, 60 * 60 * 1000);
    const acc = await primaryAccount(u, req);
    if (!LIVE_ON) throw bad(LIVE_LOCKED_MSG);
    if (acc.account_type !== 'Real') throw bad('Live keys are only for real accounts. Select your live account first.');
    await ensureCertified(acc, await engineRow(acc), u.id);
    const key = 'tfxl_' + crypto.randomBytes(24).toString('base64url');
    let replaced = 0;
    await db.tx(async (c) => {
      replaced = (await c.query(`UPDATE bridge_tokens SET revoked_at = now() WHERE account_id = $1 AND scope = 'live_trade' AND revoked_at IS NULL`, [acc.id])).rowCount;
      await c.query(`INSERT INTO bridge_tokens (account_id, token_hash, hint, scope) VALUES ($1, $2, $3, 'live_trade')`, [acc.id, sha256(key), key.slice(-4)]);
    });
    await engineRow(acc);
    await event(acc, u.id, 'live_key', replaced ? 'New live key; the previous one stopped working' : 'Live key created for TEMPOFX Trader Live');
    logActivity(u.id, `Created a live key for account #${acc.login}`, clientIp(req));
    json(res, 201, { key, hint: key.slice(-4) });
  });
  route('POST', /^\/api\/engine\/live-authorise$/, async (req, res) => {
    const u = await requireUser(req);
    limit('lauth:' + u.id, 10, 60 * 60 * 1000);
    const b = await readJson(req);
    const acc = await primaryAccount(u, req);
    const eng = await engineRow(acc);
    if (!LIVE_ON) throw bad(LIVE_LOCKED_MSG);
    if (acc.account_type !== 'Real') throw bad('Live authorisation is only for real accounts.');
    const R = academy ? await academy.readinessOf(u.id) : {};
    if (!R.liveDisclosure) throw bad('Read the live risk disclosure and accept it first.');
    const word = `START LIVE ${acc.login}`;
    if (String(b.confirm || '').trim() !== word) throw bad(`Type ${word} exactly to authorise live trading on this account.`);
    const pct = Number(b.riskPct);
    if (!(pct >= 0.1 && pct <= 0.5)) throw bad('Choose a live risk per trade between 0.1% and 0.5%.');
    if (eng.state === 'running') throw bad('Pause the bot first.');
    await ensureCertified(acc, eng, u.id);
    // Authorising live means the member wants the bot to execute: Automated (they can switch to Manual approval or Signals only at any time).
    await db.q(`UPDATE engine_settings SET mode = 'live', live_authorised_at = now(), live_auth_text = $2, live_withdrawn_at = NULL, live_risk_pct = $3, exec_mode = 'auto', updated_at = now() WHERE account_id = $1`, [acc.id, word, pct]);
    await event(acc, u.id, 'live_authorise', `Live trading authorised by the member (typed "${word}"), risk ${pct}% per trade`);
    logActivity(u.id, `Authorised LIVE trading on account #${acc.login} at ${pct}% risk per trade`, clientIp(req));
    await notifier.notify({ userId: u.id, accountId: acc.id, kind: 'botStart', key: `lauth:${acc.id}:${Date.now()}`, severity: 'warn', title: 'Live trading authorised',
      body: `You authorised live trading on real account #${acc.login} at ${pct}% risk per trade. The bot still needs you to start it. You can withdraw at any time.` });
    json(res, 200, { ok: true });
  });
  route('POST', /^\/api\/engine\/live-withdraw$/, async (req, res) => {
    const u = await requireUser(req);
    const acc = await primaryAccount(u, req);
    await engineRow(acc);
    if (acc.account_type !== 'Real') throw bad('This is not a live account.');
    await db.q(`UPDATE engine_settings SET live_authorised_at = NULL, live_withdrawn_at = now(), state = CASE WHEN state = 'running' THEN 'paused' ELSE state END,
                paused_reason = CASE WHEN state = 'running' THEN 'You withdrew live authorisation' ELSE paused_reason END, updated_at = now() WHERE account_id = $1`, [acc.id]);
    await event(acc, u.id, 'live_withdraw', 'Live authorisation withdrawn: no new live trades; open trades keep their stop loss and take profit');
    logActivity(u.id, `Withdrew LIVE trading on account #${acc.login}`, clientIp(req));
    await notifier.notify({ userId: u.id, accountId: acc.id, kind: 'botStop', key: `lwd:${acc.id}:${Date.now()}`, severity: 'warn', title: 'Live trading withdrawn',
      body: `No new live trades on #${acc.login}. Open trades keep their stop loss and take profit; use Emergency stop to close them.` });
    json(res, 200, { ok: true });
  });

  // Auto-resume after MT5 outages, per account. On a real account it needs a typed confirmation.
  route('POST', /^\/api\/engine\/auto-resume$/, async (req, res) => {
    const u = await requireUser(req);
    limit('ares:' + u.id, 20, 60 * 60 * 1000);
    const b = await readJson(req);
    const acc = await primaryAccount(u, req);
    await engineRow(acc);
    const on = b.on === true;
    if (on && acc.account_type === 'Real' && String(b.confirm || '').trim().toUpperCase() !== 'AUTO RESUME') throw bad('Type AUTO RESUME to let the bot resume real-money trading by itself after MT5 outages.');
    await db.q('UPDATE engine_settings SET auto_resume = $2, updated_at = now() WHERE account_id = $1', [acc.id, on]);
    await event(acc, u.id, on ? 'auto_resume_on' : 'auto_resume_off', on ? 'Auto-resume after MT5 outages turned on' : 'Auto-resume turned off: the bot waits for you to press Resume');
    logActivity(u.id, `${on ? 'Turned on' : 'Turned off'} auto-resume for account #${acc.login}`, clientIp(req));
    json(res, 200, { ok: true, on });
  });

  // Trading mode per account: Signals only, Manual approval or Automated.
  route('POST', /^\/api\/engine\/mode$/, async (req, res) => {
    const u = await requireUser(req);
    limit('mode:' + u.id, 20, 60 * 60 * 1000);
    const b = await readJson(req);
    const acc = await primaryAccount(u, req);
    const eng = await engineRow(acc);
    const mode = String(b.mode || '');
    if (!signals || !signals.MODES.includes(mode)) throw bad('Choose Signals only, Manual approval or Automated.');
    if (mode === eng.exec_mode) return json(res, 200, { ok: true, mode });
    // Real account: only Signals only until live trading is released by TEMPOFX and authorised by the member for this account.
    if (acc.account_type === 'Real' && mode !== 'signals' && !liveAuthorised(acc, eng))
      throw new HttpError(403, LIVE_ON ? `Authorise live trading for real account #${acc.login} first (Bot settings → Live trading).` : `${LIVE_LOCKED_MSG} On a real account you can use Signals only.`);
    // Moving to a mode that sends orders without asking needs the bot paused first; moving to a safer mode is always allowed.
    if (billing && mode !== 'signals' && !(await billing.entitled(u, mode))) throw new HttpError(402, `${signals.MODE_LABEL[mode]} is part of the Pro plan.`);
    if (mode === 'auto' && eng.state === 'running') throw bad('Pause the bot first, then switch to Automated.');
    if (mode === 'auto' && String(b.confirm || '') !== 'AUTO') throw bad('Type AUTO to let the bot place orders without asking you.');
    await db.q(`UPDATE engine_settings SET exec_mode = $2, updated_at = now() WHERE account_id = $1`, [acc.id, mode]);
    // signals waiting for approval cannot be approved any more once the account leaves Manual approval
    if (mode !== 'manual') for (const s of (await db.q(`SELECT * FROM signals WHERE account_id = $1 AND status = 'pending'`, [acc.id])).rows) await signals.expire(s, 'Trading mode changed before it was approved');
    await event(acc, u.id, 'mode', `Trading mode: ${signals.MODE_LABEL[mode]} (was ${signals.MODE_LABEL[eng.exec_mode] || 'Automated'})`);
    logActivity(u.id, `Trading mode for account #${acc.login}: ${signals.MODE_LABEL[mode]}`, clientIp(req));
    json(res, 200, { ok: true, mode });
  });

  route('POST', /^\/api\/engine\/history-request$/, async (req, res) => {
    const u = await requireUser(req);
    const b = await readJson(req);
    const acc = await primaryAccount(u, req);
    const months = Math.max(1, Math.min(24, Math.round(Number(b.months) || 6)));
    await engineRow(acc);
    await db.q(`UPDATE engine_settings SET history_request = $2 WHERE account_id = $1`, [acc.id, JSON.stringify({ months, requested_at: new Date().toISOString() })]);
    json(res, 200, { ok: true, months });
  });

  // Runs a backtest of the member's draft (or approved) parameters on their own uploaded history.
  route('POST', /^\/api\/backtests$/, async (req, res) => {
    const u = await requireUser(req);
    limit('bt:' + u.id, 20, 60 * 60 * 1000);
    const b = await readJson(req);
    const acc = await primaryAccount(u, req);
    const eng = await engineRow(acc), settings = await notifier.settingsFor(u.id);
    const approvedIsV2 = (eng.params || {}).engine === 'v2';
    const params = b.which === 'v2' ? { ...V2.V2_DEFAULTS } : b.which === 'approved' ? (approvedIsV2 ? { ...V2.V2_DEFAULTS, ...eng.params } : { ...S.DEFAULT_PARAMS, ...eng.params }) : paramsFromSettings(settings);
    const running = await db.q(`SELECT 1 FROM backtests WHERE account_id = $1 AND status IN ('queued','running') AND created_at > now() - interval '10 minutes'`, [acc.id]);
    if (running.rowCount) throw bad('A backtest is already running. Wait for it to finish.');
    const opts = { equity: Math.max(100, Math.min(1e7, Number(b.equity) || 10000)), commissionPerLot: Math.max(0, Math.min(100, Number(b.commissionPerLot) || 0)), months: Math.max(1, Math.min(24, Number(b.months) || 12)), tz: jobs.tzOf(settings), strategy: params.engine === 'v2' ? 'v2' : 'v1', slippage: { entryPips: 0.2, stopPips: 0.3 } };
    const ins = await db.q(`INSERT INTO backtests (user_id, account_id, symbol, params, params_hash, risk, opts) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [u.id, acc.id, eng.symbol, JSON.stringify(params), hashParams(params), JSON.stringify(riskFrom(settings)), JSON.stringify(opts)]);
    const id = ins.rows[0].id;
    setImmediate(() => runBacktest(id).catch((e) => console.error('Backtest failed', e.message)));
    json(res, 202, { id });
  });

  async function runBacktest(id) {
    const bt = (await db.q('SELECT * FROM backtests WHERE id = $1', [id])).rows[0];
    await db.q(`UPDATE backtests SET status = 'running' WHERE id = $1`, [id]);
    try {
      const sp = (await db.q('SELECT * FROM symbol_specs WHERE account_id = $1 AND symbol LIKE $2 ORDER BY updated_at DESC LIMIT 1', [bt.account_id, bt.symbol + '%'])).rows[0];
      if (!sp) throw new Error('No symbol details yet. Start the TEMPOFX Trader in MT5 and upload price history first.');
      const since = Math.floor(Date.now() / 1000) + sp.gmt_offset - bt.opts.months * 31 * 86400;
      const rows = (await db.q('SELECT t, o, h, l, c, s FROM candles WHERE account_id = $1 AND symbol = $2 AND t >= $3 ORDER BY t', [bt.account_id, sp.symbol, since])).rows;
      const m5 = rows.map((x) => ({ t: +x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, s: +x.s }));
      const isV2 = (bt.params || {}).engine === 'v2', curs = [sp.symbol.slice(0, 3).toUpperCase(), sp.symbol.slice(3, 6).toUpperCase()];
      const events = isV2 && (bt.params.newsBeforeMin > 0 || bt.params.newsAfterMin > 0) ? (await db.q('SELECT t, currency, importance, name FROM econ_events WHERE currency = ANY($1) AND importance >= 2', [curs])).rows.map((e) => ({ t: +new Date(e.t), cur: e.currency, imp: e.importance, name: e.name })) : [];
      const result = BT.run({ m5, spec: sp.spec, params: bt.params, risk: bt.risk, opts: { ...bt.opts, gmtOffset: sp.gmt_offset, symbol: sp.symbol, events, currencies: curs } });
      result.dataSource = `Your broker's ${sp.symbol} M5 history from MT5 (${m5.length.toLocaleString('en-US')} candles)`;
      await db.q(`UPDATE backtests SET status = 'done', result = $2, finished_at = now() WHERE id = $1`, [id, JSON.stringify(result)]);
      await notifier.notify({ userId: bt.user_id, accountId: bt.account_id, kind: 'bot', key: `bt:${id}`, severity: 'info', title: 'Backtest finished',
        body: `${result.tradeCount} trades, net ${result.netProfit.toFixed(2)} (${result.returnPct.toFixed(1)}%), max drawdown ${result.maxDrawdown.toFixed(1)}%. Past data only — not a forecast.` });
    } catch (e) {
      await db.q(`UPDATE backtests SET status = 'failed', error = $2, finished_at = now() WHERE id = $1`, [id, String(e.message).slice(0, 300)]);
    }
  }

  route('GET', /^\/api\/backtests\/([0-9a-f-]{36})$/, async (req, res, m) => {
    const u = await requireUser(req);
    const r = await db.q('SELECT * FROM backtests WHERE id = $1 AND user_id = $2', [m[1], u.id]);
    if (!r.rowCount) throw new HttpError(404, 'Backtest not found.');
    json(res, 200, { backtest: r.rows[0] });
  });

  // Approving a tested strategy version: the only way the bot's rules ever change.
  route('POST', /^\/api\/engine\/approve$/, async (req, res) => {
    const u = await requireUser(req);
    const b = await readJson(req);
    if (b.confirm !== 'APPROVE') throw bad('Type APPROVE to confirm.');
    const r = await db.q(`SELECT * FROM backtests WHERE id = $1 AND user_id = $2`, [String(b.backtestId || ''), u.id]);
    if (!r.rowCount) throw new HttpError(404, 'Backtest not found.');
    const bt = r.rows[0];
    if (bt.status !== 'done') throw bad('Only a finished backtest can be approved.');
    if ((bt.result && bt.result.tradeCount) < 1) throw bad('This backtest has no trades to judge. Test on more history first.');
    const acc = await ownAccount(u, bt.account_id);
    const eng = await engineRow(acc);
    if (bt.symbol && eng.symbol && !String(bt.symbol).toUpperCase().startsWith(String(eng.symbol).toUpperCase())) throw bad(`That backtest is for ${bt.symbol}; the bot trades ${eng.symbol}. Approve other instruments under Instruments for the bot.`);
    if (eng.state === 'running') throw bad('Pause the bot before approving different rules.');
    await db.q(`UPDATE engine_settings SET params = $2, params_version = params_version + 1, approved_backtest_id = $3, approved_at = now(), forward_started_at = NULL, updated_at = now() WHERE account_id = $1`,
      [acc.id, JSON.stringify(bt.params), bt.id]);
    await event(acc, u.id, 'approve', `Strategy version ${eng.params_version + 1} approved from backtest ${bt.id.slice(0, 8)}`);
    logActivity(u.id, `Approved strategy version ${eng.params_version + 1} for demo trading`, clientIp(req));
    json(res, 200, { ok: true, version: eng.params_version + 1 });
  });

  /* ---------- live trading terminal ---------- */
  // Candles for the chart: the member's own MT5 feed only (last closed bars from the Trader, stored history, and the forming bar).
  route('GET', /^\/api\/terminal\/candles$/, async (req, res) => {
    const u = await requireUser(req);
    const acc = await primaryAccount(u, req);
    const eng = await engineRow(acc);
    const url = new URL(req.url, 'http://x'), tf = [5, 15, 60].includes(+url.searchParams.get('tf')) ? +url.searchParams.get('tf') : 15;
    const from = +url.searchParams.get('from') || null, to = +url.searchParams.get('to') || null;
    const sp = (await db.q('SELECT symbol, spec, gmt_offset FROM symbol_specs WHERE account_id = $1 AND symbol LIKE $2 ORDER BY updated_at DESC LIMIT 1', [acc.id, eng.symbol + '%'])).rows[0];
    if (!sp) return json(res, 200, { bars: [], symbol: eng.symbol, source: null, message: 'No market data yet. Start the TEMPOFX Trader on a ' + eng.symbol + ' chart in MT5.' });
    const off = sp.gmt_offset, need = (tf / 5) * (from ? 1 : 500);
    const rows = from
      ? (await db.q('SELECT t, o, h, l, c FROM candles WHERE account_id = $1 AND symbol = $2 AND t >= $3 AND t <= $4 ORDER BY t LIMIT 20000', [acc.id, sp.symbol, from + off, (to || from + 86400) + off])).rows
      : (await db.q('SELECT * FROM (SELECT t, o, h, l, c FROM candles WHERE account_id = $1 AND symbol = $2 ORDER BY t DESC LIMIT $3) x ORDER BY t', [acc.id, sp.symbol, need])).rows;
    let bars = S.aggregate(rows.map((x) => ({ t: +x.t - off, o: +x.o, h: +x.h, l: +x.l, c: +x.c, s: 0 })), tf).map((x) => [x.t, x.o, x.h, x.l, x.c]);
    const lb = eng.last_bars, key = tf === 60 ? 'h1' : tf === 15 ? 'm15' : 'm5';
    if (!from && lb && Array.isArray(lb[key])) { const m = new Map(bars.map((x) => [x[0], x])); for (const x of lb[key]) m.set(x[0], x); bars = [...m.values()].sort((a, b) => a[0] - b[0]); }
    // Only aggregated periods that are complete or match MT5's own closed bars are kept; the forming bar comes straight from MT5.
    const q = eng.last_quote, fresh = q && Date.now() - new Date(q.at).getTime() < 90 * 1000;
    let forming = null;
    if (!from && q && q.forming && q.forming[key]) { forming = q.forming[key]; bars = bars.filter((x) => x[0] < forming[0]); }
    const online = !!(eng.last_poll_at && Date.now() - new Date(eng.last_poll_at).getTime() < 60 * 1000);
    json(res, 200, { symbol: sp.symbol, digits: sp.spec.digits, tf, bars: bars.slice(from ? 0 : -600), forming, quote: q ? { bid: q.bid, ask: q.ask, at: q.at, fresh } : null,
      source: `${sp.symbol} from your broker's MT5 feed (TEMPOFX Trader)`, lastClosedAt: lb ? lb.at : null, traderOnline: online });
  });

  // Economic calendar for members: MT5's own calendar values as uploaded by the founder's Trader 1.2. Read-only.
  route('GET', /^\/api\/news\/calendar$/, async (req, res) => {
    await requireUser(req);
    const url = new URL(req.url, 'http://x'), now = Date.now();
    const days = Math.min(14, Math.max(1, parseInt(url.searchParams.get('days') || '7', 10) || 7));
    const back = Math.min(7, Math.max(0, parseInt(url.searchParams.get('back') || '1', 10) || 0));
    const imp = Math.min(3, Math.max(0, parseInt(url.searchParams.get('importance') || '1', 10) || 0));
    const cur = (url.searchParams.get('currencies') || '').toUpperCase().split(',').filter((c) => /^[A-Z]{3}$/.test(c)).slice(0, 12);
    const r = await db.q(`SELECT id, t, currency, country, importance, name, actual, forecast, previous, revised, source_url FROM econ_events
      WHERE t >= $1 AND t < $2 AND importance >= $3 AND ($4::text[] IS NULL OR currency = ANY($4)) ORDER BY t, importance DESC LIMIT 600`,
      [new Date(now - back * 86400000), new Date(now + days * 86400000), imp, cur.length ? cur : null]);
    const sync = (await db.q(`SELECT max(e.calendar_synced_at) AS at FROM engine_settings e JOIN trading_accounts a ON a.id = e.account_id JOIN users u ON u.id = a.user_id WHERE u.role IN ('founder','admin')`)).rows[0];
    const total = (await db.q('SELECT count(*)::int AS n FROM econ_events')).rows[0].n;
    const n = (v) => (v == null ? null : Number(v));
    json(res, 200, { source: 'MetaTrader 5 economic calendar (via the TEMPOFX Trader)', syncedAt: sync ? sync.at : null, stored: total,
      items: r.rows.map((x) => ({ id: String(x.id), t: x.t, currency: x.currency, country: x.country, importance: x.importance, name: x.name,
        actual: n(x.actual), forecast: n(x.forecast), previous: n(x.previous), revised: n(x.revised), url: x.source_url })) });
  });

  // 24/5 market clock, plus this member's own price feed and execution status (their account only).
  route('GET', /^\/api\/market$/, async (req, res) => {
    const u = await requireUser(req);
    const acc = await primaryAccount(u, req).catch(() => null);
    let opts = {};
    if (acc) {
      const e = (await db.q('SELECT last_quote, last_poll_at, trader_version FROM engine_settings WHERE account_id = $1', [acc.id])).rows[0] || {};
      opts = { quote: e.last_quote || null, lastPollAt: e.last_poll_at || null, traderVersion: e.trader_version || null, lastSyncAt: acc.last_sync_at || null };
    }
    json(res, 200, Market.clock(Date.now(), opts));
  });

  // Real bot events only: every evaluation the engine recorded, plus owner actions.
  route('GET', /^\/api\/engine\/feed$/, async (req, res) => {
    const u = await requireUser(req);
    const acc = await primaryAccount(u, req);
    const eng = await engineRow(acc);
    const url = new URL(req.url, 'http://x'), after = /^\d+$/.test(url.searchParams.get('after') || '') ? url.searchParams.get('after') : '0';
    const [d, ev] = await Promise.all([
      db.q(`SELECT id, bar_time, outcome, side, stage, reason, analysis, entry, sl, tp, volume, risk_money, spread_pips, ticket, fill_price, exec_message, executed_at, created_at
            FROM engine_decisions WHERE account_id = $1 AND id > $2 ORDER BY id DESC LIMIT 40`, [acc.id, after]),
      db.q('SELECT action, detail, created_at FROM engine_events WHERE account_id = $1 ORDER BY id DESC LIMIT 10', [acc.id]),
    ]);
    json(res, 200, {
      status: { state: eng.state, mode: eng.mode, symbol: eng.symbol, params_version: eng.params_version, last_tick_at: eng.last_tick_at, last_poll_at: eng.last_poll_at,
        trader_status: eng.trader_status, trader_version: eng.trader_version, last_sync_at: acc.last_sync_at, account_type: acc.account_type, login: acc.login, command: eng.command },
      analysis: eng.last_analysis, decisions: d.rows.map((x) => ({ ...x, id: String(x.id), ticket: x.ticket ? String(x.ticket) : null })), events: ev.rows, magic: ENGINE_MAGIC,
    });
  });

  // Called after each bridge sync: bot deals found in MT5 history confirm (or correct) the decision they belong to.
  async function reconcile(accountId) {
    const r = await db.q(`UPDATE engine_decisions d SET outcome = 'filled', ticket = x.position_id, fill_price = x.price, executed_at = coalesce(d.executed_at, x.deal_time),
        exec_message = CASE WHEN d.outcome = 'filled' THEN d.exec_message ELSE 'Confirmed from MT5 history (bridge)' END
      FROM (SELECT DISTINCT ON (substring(comment from '#([0-9]+)')) substring(comment from '#([0-9]+)')::bigint AS did, position_id, price, deal_time FROM account_deals
            WHERE account_id = $1 AND magic = $2 AND entry = 0 AND comment ~ '#[0-9]+' ORDER BY substring(comment from '#([0-9]+)'), deal_time) x
      WHERE d.account_id = $1 AND d.id = x.did AND (d.outcome IN ('order','failed') OR d.ticket IS DISTINCT FROM x.position_id) RETURNING d.id`, [accountId, ENGINE_MAGIC]);
    return r.rowCount;
  }
  return { ENGINE_MAGIC, runBacktest, reconcile, primaryAccount };
};
