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
  const { route, db, json, readJson, HttpError, bad, limit, sha256, requireUser, ownAccount, logActivity, clientIp, notifier, jobs } = ctx;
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
  async function engineRow(acc) {
    let r = await db.q('SELECT * FROM engine_settings WHERE account_id = $1', [acc.id]);
    if (!r.rowCount) {
      await db.q(`INSERT INTO engine_settings (account_id, user_id, params) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [acc.id, acc.user_id, JSON.stringify(S.DEFAULT_PARAMS)]);
      r = await db.q('SELECT * FROM engine_settings WHERE account_id = $1', [acc.id]);
    }
    return r.rows[0];
  }
  // The TEMPOFX order number travels in the MT5 comment (max 31 characters) so every position can be matched to its decision.
  const orderComment = (p, id) => `TFX ${String(p.version || '').slice(0, 12)} #${id}`;
  const event = (acc, userId, action, detail) => db.q('INSERT INTO engine_events (account_id, user_id, action, detail) VALUES ($1, $2, $3, $4)', [acc.id, userId, action, detail || null]).catch(() => {});

  // Authenticates the TEMPOFX Trader: trade-scope key, active member, terminal logged into exactly this account.
  async function traderAuth(req, body) {
    const mk = String(req.headers.authorization || '').match(/^Bearer\s+(tfxt_[A-Za-z0-9_-]{20,80})\s*$/);
    if (!mk) throw new HttpError(401, 'Trading key missing. Paste your trading key from TEMPOFX into the Trader inputs.');
    const hash = sha256(mk[1]);
    limit('trader:' + hash, 40, 60 * 1000);
    const { rows } = await db.q(`SELECT a.*, t.id AS token_id, u.status AS user_status FROM bridge_tokens t
      JOIN trading_accounts a ON a.id = t.account_id JOIN users u ON u.id = a.user_id
      WHERE t.token_hash = $1 AND t.scope = 'trade' AND t.revoked_at IS NULL`, [hash]);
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

  /* ---------- the Trader EA ---------- */
  route('POST', /^\/api\/engine\/tick$/, async (req, res) => {
    const b = await readJson(req, 512 * 1024);
    const acc = await traderAuth(req, b);
    const eng = await engineRow(acc);
    const settings = await notifier.settingsFor(acc.user_id), risk = riskFrom(settings), tz = jobs.tzOf(settings);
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
    await db.q(`UPDATE engine_settings SET last_tick_at = now(), last_analysis = $2, trader_version = $3, trader_status = $4, updated_at = now() WHERE account_id = $1`,
      [acc.id, JSON.stringify(analysis), String(b.version || '').slice(0, 20), String(b.status || '').slice(0, 200)]);
    await db.q(`INSERT INTO symbol_specs (account_id, symbol, spec, gmt_offset, updated_at) VALUES ($1, $2, $3, $4, now())
      ON CONFLICT (account_id, symbol) DO UPDATE SET spec = EXCLUDED.spec, gmt_offset = EXCLUDED.gmt_offset, updated_at = now()`, [acc.id, symbol, JSON.stringify(spec), off]);
    // Genuine MT5 candles for the live terminal (times converted to UTC), and the M5 candles kept for history.
    const utc = (arr) => arr.slice(-200).map((x) => [x.t - off, x.o, x.h, x.l, x.c]);
    await db.q(`UPDATE engine_settings SET last_bars = $2 WHERE account_id = $1`, [acc.id, JSON.stringify({ symbol, digits: spec.digits, h1: utc(h1), m15: utc(m15), m5: utc(m5), at: new Date().toISOString() })]);
    await saveCandles(acc.id, symbol, m5);

    const reply = (o) => json(res, 200, { state: eng.state, reason: o.reason || r.reason, ...o });
    // Money ceiling for the Trader's own re-check at the moment it sends the order (never above 0.5% of equity).
    const riskMax = (eq) => Math.floor(Math.max(0, eq) * risk.riskPct) / 100;
    const barTime = brokerToUtc(m5[m5.length - 1].t, off);
    const record = async (outcome, reason, extra = {}) => {
      const q = await db.q(`INSERT INTO engine_decisions (account_id, user_id, symbol, bar_time, outcome, side, stage, reason, analysis, entry, sl, tp, volume, risk_money, spread_pips, params_version)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) ON CONFLICT (account_id, symbol, bar_time) DO NOTHING RETURNING id`,
        [acc.id, acc.user_id, symbol, barTime, outcome, r.side, r.stage, reason, JSON.stringify({ h1: r.h1, m15: r.m15, m5: r.m5, engine: analysis.engine, score: analysis.score, scoreParts: analysis.scoreParts, target: analysis.target, session: analysis.session }), extra.entry ?? null, extra.sl ?? null, extra.tp ?? null,
          extra.volume ?? null, extra.riskMoney ?? null, Math.round(spreadPips * 100) / 100, eng.params_version]);
      return q.rowCount ? String(q.rows[0].id) : null;
    };

    // Live trading is locked: never trade a real account.
    if (b.trade_mode !== 'demo' || acc.account_type !== 'Demo') {
      if (eng.state === 'running' || eng.state === 'paused') await record('blocked', 'Live trading is locked: TEMPOFX only trades demo accounts');
      return reply({ action: 'none', reason: 'Live trading is locked: TEMPOFX only trades demo accounts' });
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
    if (!r.side) { await record('no_setup', r.reason); return reply({ action: 'none' }); }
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
    if (r.rowCount) {
      const d = r.rows[0];
      await notifier.notify({ userId: acc.user_id, accountId: acc.id, kind: 'bot', key: `bot:${id}:${ok ? 'filled' : 'failed'}`, severity: ok ? 'info' : 'critical',
        title: ok ? `Bot opened ${d.side} ${(+d.volume).toFixed(2)} ${d.symbol} (demo)` : `Bot order failed on ${d.symbol}`,
        body: ok ? `Filled at ${b.price}. Ticket ${ticket}. Stop loss and take profit were set with the order.` : `MT5 said: ${msg || 'unknown error'}. No position was opened.` });
    }
    json(res, 200, { ok: true });
  });

  // Polled every few seconds: state, emergency command, history upload request.
  route('POST', /^\/api\/engine\/poll$/, async (req, res) => {
    const b = await readJson(req);
    const acc = await traderAuth(req, b);
    const eng = await engineRow(acc);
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
    const hr = eng.history_request || null;
    const out = { state: eng.state, command: eng.command || '', history_months: hr ? hr.months : 0, symbol: eng.symbol, magic: ENGINE_MAGIC };
    // Trader 1.2: position management for the approved strategy, and economic-calendar requests.
    const pv = { ...V2.V2_DEFAULTS, ...(eng.params || {}) }, v2on = (eng.params || {}).engine === 'v2';
    if (v2on) {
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
    await db.q(`UPDATE engine_settings SET command = NULL, command_at = NULL WHERE account_id = $1`, [acc.id]);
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
    if (b.done === true) {
      await db.q('UPDATE engine_settings SET history_request = NULL WHERE account_id = $1', [acc.id]);
      const c = (await db.q('SELECT count(*)::int AS n FROM candles WHERE account_id = $1 AND symbol = $2', [acc.id, symbol])).rows[0].n;
      await notifier.notify({ userId: acc.user_id, accountId: acc.id, kind: 'bot', key: `hist:${acc.id}:${Date.now()}`, severity: 'good', title: 'Price history uploaded',
        body: `${c.toLocaleString('en-US')} M5 candles of ${symbol} are ready for backtesting.` });
    }
    json(res, 200, { ok: true, received: bars.length });
  });

  /* ---------- the member's own controls ---------- */
  async function primaryAccount(u, id) {
    if (id) return ownAccount(u, id);
    const r = await db.q('SELECT * FROM trading_accounts WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1', [u.id]);
    if (!r.rowCount) throw new HttpError(404, 'Save your Exness MT5 account first (Connected accounts).');
    return r.rows[0];
  }

  route('GET', /^\/api\/engine$/, async (req, res) => {
    const u = await requireUser(req);
    const acc = await primaryAccount(u);
    const eng = await engineRow(acc);
    const [key, decisions, today, events, hist, bts, perf] = await Promise.all([
      db.q(`SELECT hint, created_at, last_used_at FROM bridge_tokens WHERE account_id = $1 AND scope = 'trade' AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`, [acc.id]),
      db.q(`SELECT id, bar_time, outcome, side, stage, reason, entry, sl, tp, volume, risk_money, spread_pips, ticket, fill_price, exec_message, params_version, created_at
            FROM engine_decisions WHERE account_id = $1 AND outcome <> 'no_setup' ORDER BY id DESC LIMIT 60`, [acc.id]),
      db.q(`SELECT outcome, count(*)::int AS n FROM engine_decisions WHERE account_id = $1 AND created_at > now() - interval '24 hours' GROUP BY outcome`, [acc.id]),
      db.q('SELECT action, detail, created_at FROM engine_events WHERE account_id = $1 ORDER BY id DESC LIMIT 15', [acc.id]),
      db.q(`SELECT count(*)::int AS n, min(t) AS first, max(t) AS last FROM candles WHERE account_id = $1 AND symbol LIKE $2`, [acc.id, eng.symbol + '%']),
      db.q(`SELECT id, status, params, params_hash, created_at, finished_at, error, result->'summary'->'n' AS trades, result->'netProfit' AS net, result->'maxDrawdown' AS dd,
              result->'summary'->'winRate' AS win_rate, result->'summary'->'pf' AS pf, result->'from' AS "from", result->'to' AS "to", opts
            FROM backtests WHERE account_id = $1 ORDER BY created_at DESC LIMIT 20`, [acc.id]),
      db.q(`SELECT count(*)::int AS n FROM account_deals WHERE account_id = $1 AND magic = $2 AND entry IN (1,3)`, [acc.id, ENGINE_MAGIC]),
    ]);
    const spec = (await db.q('SELECT gmt_offset FROM symbol_specs WHERE account_id = $1 ORDER BY updated_at DESC LIMIT 1', [acc.id])).rows[0];
    const off = spec ? spec.gmt_offset : 0;
    const draft = paramsFromSettings(await notifier.settingsFor(u.id));
    json(res, 200, {
      account: { id: acc.id, login: acc.login, server: acc.server, account_type: acc.account_type },
      engine: { state: eng.state, mode: eng.mode, symbol: eng.symbol, params: eng.params, params_version: eng.params_version, approved_at: eng.approved_at, approved_backtest_id: eng.approved_backtest_id,
        command: eng.command, last_tick_at: eng.last_tick_at, last_poll_at: eng.last_poll_at, last_analysis: eng.last_analysis, trader_version: eng.trader_version, trader_status: eng.trader_status, history_request: eng.history_request },
      magic: ENGINE_MAGIC, key: key.rows[0] || null, decisions: decisions.rows.map((d) => ({ ...d, id: String(d.id), ticket: d.ticket ? String(d.ticket) : null })),
      today: Object.fromEntries(today.rows.map((x) => [x.outcome, x.n])), events: events.rows,
      history: { candles: hist.rows[0].n, from: hist.rows[0].first ? new Date((+hist.rows[0].first - off) * 1000) : null, to: hist.rows[0].last ? new Date((+hist.rows[0].last + 300 - off) * 1000) : null },
      backtests: bts.rows, draft: { params: draft, hash: hashParams(draft) }, approvedHash: hashParams({ ...S.DEFAULT_PARAMS, ...eng.params }), botClosedTrades: perf.rows[0].n,
    });
  });

  route('GET', /^\/api\/engine\/decisions$/, async (req, res) => {
    const u = await requireUser(req);
    const acc = await primaryAccount(u);
    const url = new URL(req.url, 'http://x'), all = url.searchParams.get('all') === '1', before = /^\d+$/.test(url.searchParams.get('before') || '') ? url.searchParams.get('before') : null;
    const r = await db.q(`SELECT id, bar_time, outcome, side, stage, reason, entry, sl, tp, volume, risk_money, spread_pips, ticket, fill_price, exec_message, created_at
      FROM engine_decisions WHERE account_id = $1 ${all ? '' : "AND outcome <> 'no_setup'"} ${before ? 'AND id < $2' : ''} ORDER BY id DESC LIMIT 100`, before ? [acc.id, before] : [acc.id]);
    json(res, 200, { items: r.rows.map((d) => ({ ...d, id: String(d.id), ticket: d.ticket ? String(d.ticket) : null })) });
  });

  route('POST', /^\/api\/engine\/state$/, async (req, res) => {
    const u = await requireUser(req);
    limit('estate:' + u.id, 30, 60 * 60 * 1000);
    const b = await readJson(req);
    const acc = await primaryAccount(u);
    const eng = await engineRow(acc);
    const action = String(b.action || '');
    if (action === 'live') throw new HttpError(403, 'Live trading is locked. It stays off until testing is complete and you confirm it in writing.');
    if (action === 'start' || action === 'resume') {
      if (acc.account_type !== 'Demo') throw new HttpError(403, 'Live trading is locked: the bot can only run on a Demo account.');
      const key = await db.q(`SELECT 1 FROM bridge_tokens WHERE account_id = $1 AND scope = 'trade' AND revoked_at IS NULL`, [acc.id]);
      if (!key.rowCount) throw bad('Create a trading key and start the TEMPOFX Trader in MT5 first.');
      if (eng.state === 'stopped' && b.confirm !== true) throw bad('The bot was emergency-stopped. Confirm to start it again.');
      await db.q(`UPDATE engine_settings SET state = 'running', command = NULL, updated_at = now() WHERE account_id = $1`, [acc.id]);
      await event(acc, u.id, action, `Demo mode · strategy version ${eng.params_version}`);
      logActivity(u.id, action === 'start' ? 'Started the TEMPOFX bot (demo)' : 'Resumed the TEMPOFX bot (demo)', clientIp(req));
      await notifier.notify({ userId: u.id, accountId: acc.id, kind: 'botStart', key: `bstart:${acc.id}:${Date.now()}`, severity: 'good', title: 'Bot started (demo)', body: `The bot is watching ${eng.symbol} on demo account #${acc.login}. It only trades when all rules and limits agree.` });
    } else if (action === 'pause') {
      await db.q(`UPDATE engine_settings SET state = 'paused', updated_at = now() WHERE account_id = $1`, [acc.id]);
      await event(acc, u.id, 'pause', 'No new trades; open positions keep their stop loss and take profit');
      logActivity(u.id, 'Paused the TEMPOFX bot', clientIp(req));
      await notifier.notify({ userId: u.id, accountId: acc.id, kind: 'botStop', key: `bpause:${acc.id}:${Date.now()}`, severity: 'warn', title: 'Bot paused', body: 'No new trades will be opened. Open positions keep their stop loss and take profit.' });
    } else if (action === 'stop') {
      await db.q(`UPDATE engine_settings SET state = 'stopped', command = 'close_all', command_at = now(), updated_at = now() WHERE account_id = $1`, [acc.id]);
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
    const acc = await primaryAccount(u);
    if (acc.account_type !== 'Demo') throw new HttpError(403, 'Live trading is locked: trading keys are only for Demo accounts.');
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

  route('POST', /^\/api\/engine\/history-request$/, async (req, res) => {
    const u = await requireUser(req);
    const b = await readJson(req);
    const acc = await primaryAccount(u);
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
    const acc = await primaryAccount(u);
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
    await db.q(`UPDATE engine_settings SET params = $2, params_version = params_version + 1, approved_backtest_id = $3, approved_at = now(), updated_at = now() WHERE account_id = $1`,
      [acc.id, JSON.stringify(bt.params), bt.id]);
    await event(acc, u.id, 'approve', `Strategy version ${eng.params_version + 1} approved from backtest ${bt.id.slice(0, 8)}`);
    logActivity(u.id, `Approved strategy version ${eng.params_version + 1} for demo trading`, clientIp(req));
    json(res, 200, { ok: true, version: eng.params_version + 1 });
  });

  /* ---------- live trading terminal ---------- */
  // Candles for the chart: the member's own MT5 feed only (last closed bars from the Trader, stored history, and the forming bar).
  route('GET', /^\/api\/terminal\/candles$/, async (req, res) => {
    const u = await requireUser(req);
    const acc = await primaryAccount(u);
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
    const acc = await primaryAccount(u).catch(() => null);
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
    const acc = await primaryAccount(u);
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
  return { ENGINE_MAGIC, runBacktest, reconcile };
};
