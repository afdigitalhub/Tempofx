'use strict';
/*
 * Backtester: replays the exact live strategy (src/strategy.js) over the member's own broker M5 history.
 * - Decisions use closed candles only; higher timeframes only include candles that had fully closed (no look-ahead).
 * - Entries fill at the next M5 candle's open, buys at the ask (open + recorded spread), sells at the bid.
 * - If a candle touches both stop loss and take profit, the stop loss is assumed first (conservative).
 * - A candle that opens beyond the stop fills at its open (gap). Commission per lot is charged; swap is not modelled.
 * Optional realism (used for research comparisons, applied equally to every strategy compared):
 *   slippage on market entries and stop exits, weekend-gap fills at the real reopening price,
 *   a trading window (warm-up candles before it are used for indicators only), risk-breach accounting.
 * Strategy v2 (src/strategy_v2.js) adds its own trade management and protection; v1 behaves exactly as before.
 * Results describe the past on this data only. They do not predict future results.
 */
const S = require('./strategy');
const V2 = require('./strategy_v2');
const A = require('../public/analytics.js');

const STAGE = (r) => (r.stage === 'h1' ? 'H1 direction unclear' : r.stage === 'm15' ? (/no pullback/.test(r.reason) ? 'M15: no pullback to the MA' : /RSI did not/.test(r.reason) ? 'M15: RSI did not reach the pullback zone' : /not held/.test(r.reason) ? 'M15: structure not held' : /turning/.test(r.reason) ? 'M15: RSI not turning' : 'M15: other') : r.stage === 'm5' ? (/waiting/.test(r.reason) ? 'M5: no breakout yet' : 'M5: breakout without RSI confirmation') : 'Other');
const GATE = (g) => (/Daily loss/.test(g) ? 'Daily loss limit' : /Drawdown/.test(g) ? 'Drawdown limit' : /already open/.test(g) ? 'Position already open' : /session/.test(g) ? 'Outside session hours' : /Spread/.test(g) ? 'Spread too wide' : 'Other');

const V2KEY = (r) => {
  const x = r.reason || '';
  if (r.stage === 'market') return /closed/.test(x) ? 'Market closed' : /weekly open/.test(x) ? 'Just after the weekly open' : /Friday/.test(x) ? 'Friday cut-off (weekend risk)' : 'Market';
  if (r.stage === 'data') return 'Warming up (not enough history)';
  if (r.stage === 'volatility') return /quiet/.test(x) ? 'Volatility too low' : /wild/.test(x) ? 'Volatility too high' : 'Volatility: not enough history';
  if (r.stage === 'h1') return /flat/.test(x) ? 'H1: trend too flat' : /below the 50|above the 50/.test(x) ? 'H1: price on the wrong side of the EMA' : 'H1: no confirmed structure';
  if (r.stage === 'm15') return /not held/.test(x) ? 'M15: structure not held' : /only/.test(x) ? 'M15: pullback too shallow' : /too deep/.test(x) ? 'M15: pullback too deep' : /RSI/.test(x) ? 'M15: RSI did not cool' : /no completed/.test(x) ? 'M15: no completed leg' : 'M15: waiting for a pullback';
  if (r.stage === 'm5') return /RSI/.test(x) ? 'M5: break without momentum' : 'M5: waiting for a break of structure';
  return 'Other';
};
// Forex trading day: starts at 17:00 New York (the daily rollover, when brokers charge or pay swap).
const nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' });
function tradingDay(ms) { const o = {}; for (const x of nyFmt.formatToParts(new Date(ms))) o[x.type] = x.value; const d = Date.UTC(+o.year, +o.month - 1, +o.day) / 86400000; return +o.hour >= 17 ? d + 1 : d; }
// Swap nights between two times, counting the broker's triple-swap weekday (usually Wednesday) as 3.
function swapNights(openMs, closeMs, tripleDay) { let n = 0; for (let d = tradingDay(openMs), e = tradingDay(closeMs); d < e; d++) n += new Date(d * 86400000).getUTCDay() === tripleDay ? 3 : 1; return n; }
const QKEY = (r) => (r.stage === 'target' ? 'Target blocked by a nearby zone' : r.stage === 'score' ? 'Quality score below minimum' : /too wide/.test(r.reason) ? 'Stop too wide (structure too far)' : /Spread/.test(r.reason) ? 'Spread too large for the stop' : 'Stop on the wrong side');

function run({ m5, spec, params = S.DEFAULT_PARAMS, risk, opts = {} }) {
  const isV2 = opts.strategy === 'v2';
  const p = isV2 ? { ...V2.V2_DEFAULTS, ...params } : { ...S.DEFAULT_PARAMS, ...params };
  const slipE = (opts.slippage && +opts.slippage.entryPips) || 0, slipS = (opts.slippage && +opts.slippage.stopPips) || 0;
  const tradeFrom = opts.tradeFrom ? +new Date(opts.tradeFrom) : 0, tradeTo = opts.tradeTo ? +new Date(opts.tradeTo) : Infinity;
  const startEquity = opts.equity || 10000, comm = opts.commissionPerLot || 0, tz = opts.tz || 'UTC', off = opts.gmtOffset || 0;
  const symbol = opts.symbol || 'EURUSD';
  if (!m5 || m5.length < 3000) throw new Error('Not enough history: at least 3,000 M5 candles (about two weeks) are needed.');
  const h1 = S.aggregate(m5, 60), m15 = S.aggregate(m5, 15);
  const ind = isV2 ? null : { h1: S.indicators(h1, p), m15: S.indicators(m15, p), m5: S.indicators(m5, p) };
  const ctx2 = isV2 ? V2.prepare({ m5, h1, m15, params: p, events: opts.events, currencies: opts.currencies }) : null;
  // Swap from the broker's own rates (sent by Trader v1.2). Points mode and deposit-currency mode are supported; otherwise not modelled.
  const swapOn = opts.swap !== false && spec.swapMode != null && (spec.swapMode === 1 || spec.swapMode === 4) && (spec.swapLong != null || spec.swapShort != null);
  const swapMoney = (side, vol, nights) => { if (!swapOn || !nights) return 0; const rate = side === 'BUY' ? +spec.swapLong || 0 : +spec.swapShort || 0; return spec.swapMode === 1 ? nights * rate * (spec.point / spec.tickSize) * spec.tickValue * vol : nights * rate * vol; };
  const pip = S.pipSize(spec.digits, spec.point);
  const sE = slipE * pip, sS = slipS * pip;
  const breaches = [], exits = {}, scoreBuckets = {};
  let lossStreak = 0, pauseDay = null; const weekStart = new Map();
  const weekKey = (utcMs) => Math.floor((Math.floor(utcMs / 86400000) + 3) / 7);
  let jH = -1, jM = -1, balance = startEquity, peak = startEquity, pos = null, pending = null;
  const startT = Math.max((m5[0].t - off) * 1000, tradeFrom || 0);
  const trades = [], curve = [{ t: startT, v: balance }];
  const stats = { evaluations: 0, setups: 0, taken: 0, noSetup: {}, rejected: {}, skippedSize: 0 };
  const dayStart = new Map(); // day key -> balance at start of day
  const dayKey = (utcMs) => A.dayKey(new Date(utcMs), tz);
  const money = (entry, exit, side, vol) => ((side === 'BUY' ? exit - entry : entry - exit) / spec.tickSize) * spec.tickValue * vol;

  const closePos = (price, tUtc, res, gap) => {
    const gross = money(pos.entry, price, pos.side, pos.volume), c = -comm * pos.volume;
    const sw = swapOn ? Math.round(swapMoney(pos.side, pos.volume, swapNights(pos.openUtc, tUtc, spec.swap3Day == null ? 3 : +spec.swap3Day)) * 100) / 100 : 0;
    const net = Math.round((gross + c + sw) * 100) / 100;
    if (res === 'SL' && pos.moved) res = (pos.side === 'BUY' ? pos.sl >= pos.entry : pos.sl <= pos.entry) ? (Math.abs(pos.sl - pos.entry) < pip * 0.5 ? 'BE' : 'Trail') : 'SL';
    exits[res] = (exits[res] || 0) + 1;
    const lossPct = net < 0 ? (-net / pos.balAtEntry) * 100 : 0;
    if (lossPct > risk.riskPct * 1.02 + 1e-9) breaches.push({ open: new Date(pos.openUtc).toISOString(), close: new Date(tUtc).toISOString(), side: pos.side, net, lossPct: Math.round(lossPct * 100) / 100, cause: gap ? 'price gap past the stop (often the weekend reopening)' : 'slippage / spread at the stop' });
    if (net < -0.005) lossStreak++; else if (net > 0.005) lossStreak = 0;
    if (pos.score != null) { const b = pos.score >= 80 ? '80–100' : pos.score >= 70 ? '70–79' : pos.score >= 60 ? '60–69' : 'below 60'; const x = scoreBuckets[b] || (scoreBuckets[b] = { n: 0, wins: 0, net: 0 }); x.n++; if (net > 0) x.wins++; x.net = Math.round((x.net + net) * 100) / 100; }
    balance = Math.round((balance + net) * 100) / 100;
    peak = Math.max(peak, balance);
    trades.push({ id: 'BT' + (trades.length + 1), sym: symbol, side: pos.side, entry: pos.entry, exit: price, sl: pos.sl, tp: pos.tp, lot: pos.volume,
      open: new Date(pos.openUtc), close: new Date(tUtc), gross: Math.round(gross * 100) / 100, comm: Math.round(c * 100) / 100, swap: sw, fees: 0, net, res,
      pips: (pos.side === 'BUY' ? price - pos.entry : pos.entry - price), slp: pos.dist, strat: p.version, real: false, backtest: true, score: pos.score, riskPct: pos.riskPct, balAtEntry: pos.balAtEntry });
    curve.push({ t: tUtc, v: balance });
    pos = null;
  };

  for (let i = 0; i < m5.length; i++) {
    const b = m5[i], spr = (b.s || 0) * spec.point, openUtc = (b.t - off) * 1000, closeUtc = (b.t + 300 - off) * 1000;
    const dk = dayKey(openUtc); if (!dayStart.has(dk)) dayStart.set(dk, balance);
    const wkk = weekKey(openUtc); if (!weekStart.has(wkk)) weekStart.set(wkk, balance);
    // 1) fill the order decided at the previous candle's close (adverse slippage, if modelled)
    if (pending) {
      const entry = pending.side === 'BUY' ? b.o + spr + sE : b.o - sE;
      const shift = isV2 ? 0 : entry - pending.ref; // v1 keeps the planned distance from the fill; v2 keeps its structure levels
      pos = { side: pending.side, entry, sl: pending.sl + shift, tp: pending.tp + shift, dist: isV2 ? Math.abs(entry - pending.sl) : pending.dist, volume: pending.volume, openUtc,
        balAtEntry: balance, score: pending.score, riskPct: pending.riskPct, best: entry, atr: pending.atr, bars: 0, moved: false };
      pending = null;
      stats.taken++;
      if (isV2 && (pos.side === 'BUY' ? pos.sl >= b.o : pos.sl <= b.o + spr)) closePos(pos.side === 'BUY' ? b.o - sE : b.o + spr + sE, openUtc, 'SL', true); // gapped past the stop on entry
    }
    // weekend management (v2): close before the Friday close; never hold into the weekend gap
    if (pos && isV2 && p.weekendClose) { const wc = V2.weekClock(openUtc, p); if (wc.fridayClose || !wc.open) closePos(pos.side === 'BUY' ? b.o - sE : b.o + spr + sE, openUtc, 'Weekend'); }
    // 2) manage the open position on this candle (bid prices; buys exit at bid, sells at ask)
    if (pos) {
      if (pos.side === 'BUY') {
        if (b.o <= pos.sl) closePos(b.o, openUtc, 'SL', true);
        else if (b.l <= pos.sl) closePos(pos.sl - sS, closeUtc, 'SL');
        else if (b.h >= pos.tp) closePos(pos.tp, closeUtc, 'TP');
      } else {
        const ao = b.o + spr, ah = b.h + spr, al = b.l + spr;
        if (ao >= pos.sl) closePos(ao, openUtc, 'SL', true);
        else if (ah >= pos.sl) closePos(pos.sl + sS, closeUtc, 'SL');
        else if (al <= pos.tp) closePos(pos.tp, closeUtc, 'TP');
      }
    }
    // trade management after the candle closes (v2): applies from the next candle, so there is no intrabar guessing
    if (pos && isV2) {
      pos.bars++;
      const fav = pos.side === 'BUY' ? b.h - pos.entry : pos.entry - (b.l + spr), favR = pos.dist > 0 ? fav / pos.dist : 0;
      pos.best = pos.side === 'BUY' ? Math.max(pos.best, b.h) : Math.min(pos.best, b.l + spr);
      if (p.breakEvenR > 0 && favR >= p.breakEvenR) { const be = pos.entry; if (pos.side === 'BUY' ? be > pos.sl : be < pos.sl) { pos.sl = be; pos.moved = true; } }
      if (p.trailStartR > 0 && favR >= p.trailStartR && pos.atr) { const tr = pos.side === 'BUY' ? pos.best - p.trailAtr * pos.atr : pos.best + p.trailAtr * pos.atr; if (pos.side === 'BUY' ? tr > pos.sl : tr < pos.sl) { pos.sl = tr; pos.moved = true; } }
      if (p.timeExitBars > 0 && pos.bars >= p.timeExitBars && pos.dist > 0 && (pos.side === 'BUY' ? pos.best - pos.entry : pos.entry - pos.best) / pos.dist < p.timeExitMinR) closePos(pos.side === 'BUY' ? b.c - sE : b.c + spr + sE, closeUtc, 'Time');
    }
    // 3) advance the higher-timeframe pointers to candles that have closed by this M5 close
    const closeBroker = b.t + 300;
    while (jH + 1 < h1.length && h1[jH + 1].t + 3600 <= closeBroker) jH++;
    while (jM + 1 < m15.length && m15[jM + 1].t + 900 <= closeBroker) jM++;
    if (jH < 0 || jM < 0 || i === m5.length - 1) continue;
    if (closeUtc < tradeFrom || closeUtc > tradeTo) continue; // warm-up candles: indicators only
    // 4) evaluate at this candle's close
    stats.evaluations++;
    const ask = b.c + spr, bid = b.c;
    const r = isV2 ? V2.evaluate(ctx2, { i, jH, jM, ask, bid, closeUtc, pip }) : S.evaluate({ h1, m15, m5, ask, bid, params: p, ind, at: { h1: jH, m15: jM, m5: i } });
    if (!r.side) {
      if (isV2 && ['risk', 'target', 'score'].includes(r.stage)) { stats.qualityRejected = stats.qualityRejected || {}; const k = QKEY(r); stats.qualityRejected[k] = (stats.qualityRejected[k] || 0) + 1; continue; }
      const k = isV2 ? V2KEY(r) : STAGE(r); stats.noSetup[k] = (stats.noSetup[k] || 0) + 1; continue;
    }
    stats.setups++;
    const dS = dayStart.get(dk), dayLossPct = dS > 0 ? Math.max(0, ((dS - balance) / dS) * 100) : 0, ddPct = peak > 0 ? ((peak - balance) / peak) * 100 : 0;
    const gate = S.riskGates({ spreadPips: spr / pip, maxSpread: risk.maxSpread, inSession: isV2 ? true : S.inSession(new Date(closeUtc), risk.sessStart, risk.sessEnd, tz), // v2 follows the 24/5 market clock
      dayLossPct, maxDaily: risk.maxDaily, ddPct, maxDD: risk.maxDD, openOnSymbol: !!pos, onePerSymbol: risk.onePerSymbol });
    if (gate) { const k = GATE(gate); stats.rejected[k] = (stats.rejected[k] || 0) + 1; continue; }
    let riskPct = risk.riskPct, sizeDist = null;
    if (isV2) {
      const wS = weekStart.get(wkk), wLoss = wS > 0 ? ((wS - balance) / wS) * 100 : 0;
      if (wLoss >= p.weeklyLossPct) { stats.rejected['Weekly loss limit'] = (stats.rejected['Weekly loss limit'] || 0) + 1; continue; }
      if (pauseDay === dk) { stats.rejected['Paused after a losing streak'] = (stats.rejected['Paused after a losing streak'] || 0) + 1; continue; }
      if (lossStreak >= p.pauseAfterLosses && pauseDay !== dk && !pos) { pauseDay = dk; lossStreak = p.halveRiskAfterLosses; stats.rejected['Paused after a losing streak'] = (stats.rejected['Paused after a losing streak'] || 0) + 1; continue; }
      if (lossStreak >= p.halveRiskAfterLosses) riskPct = risk.riskPct / 2;
      if (ddPct >= risk.maxDD / 2) riskPct = Math.min(riskPct, risk.riskPct / 2); // halve risk once half the drawdown limit is used
      sizeDist = r.dist + spr + (p.slipAllowancePips || 0) * pip; // size for the stop, the spread and expected slippage
    }
    const size = S.positionSize({ equity: balance, riskPct, entry: r.entry, sl: isV2 ? (r.side === 'BUY' ? r.entry - sizeDist : r.entry + sizeDist) : r.sl, spec });
    if (!size.ok) { stats.rejected['Lot size limit'] = (stats.rejected['Lot size limit'] || 0) + 1; stats.skippedSize++; continue; }
    pending = { side: r.side, ref: r.entry, sl: r.sl, tp: r.tp, dist: r.dist, volume: size.volume, score: r.score, riskPct, atr: isV2 && r.m15 ? r.m15.atr : null };
  }
  if (pos) { const last = m5[m5.length - 1]; closePos(pos.side === 'BUY' ? last.c : last.c + (last.s || 0) * spec.point, (last.t + 300 - off) * 1000, 'End'); }

  const flows = [{ t: new Date(startT - 1000), amt: startEquity }];
  const summary = A.summarize(trades), dd = A.drawdown(A.events(trades, flows));
  const an = trades.length ? A.analyze(trades, flows, { tz }) : null;
  const notes = A.insights(trades, flows, { riskPct: risk.riskPct, maxDD: risk.maxDD, tz }).filter((x) => x.id !== 'trend' && x.id !== 'dd-change');
  const weaknesses = [];
  if (trades.length < 30) weaknesses.push({ level: 'info', title: 'Small sample', text: `Only ${trades.length} trades in this test. Results from fewer than 30 trades can change a lot with more data.` });
  const topReject = Object.entries(stats.rejected).sort((a, b) => b[1] - a[1])[0];
  if (topReject && stats.setups) weaknesses.push({ level: 'info', title: `Most setups blocked by: ${topReject[0].toLowerCase()}`, text: `${topReject[1]} of ${stats.setups} setups (${((topReject[1] / stats.setups) * 100).toFixed(0)}%) were rejected for this reason.` });
  if (an) for (const s of an.sessions.filter((x) => x.n >= 5 && x.net < 0)) weaknesses.push({ level: 'warn', title: `Loses in the ${s.name.toLowerCase()}`, text: `${s.n} trades opened ${s.hours} lost ${s.net.toFixed(2)} in total.` });
  if (summary.n && summary.pf != null && summary.pf < 1) weaknesses.push({ level: 'warn', title: 'Losing overall on this data', text: `Profit factor ${summary.pf.toFixed(2)}: losses were larger than wins in this test.` });
  if (summary.n && summary.lossStreak >= 5) weaknesses.push({ level: 'warn', title: `Losing streak of ${summary.lossStreak}`, text: `At ${risk.riskPct}% risk that streak cost about ${(summary.lossStreak * risk.riskPct).toFixed(1)}% of the account.` });
  for (const n of notes) if (n.level === 'warn') weaknesses.push({ level: 'warn', title: n.title, text: n.text });

  return {
    params: p, risk, opts: { equity: startEquity, commissionPerLot: comm, tz, symbol }, from: new Date((m5[0].t - off) * 1000).toISOString(), to: new Date((m5[m5.length - 1].t + 300 - off) * 1000).toISOString(),
    bars: { m5: m5.length, m15: m15.length, h1: h1.length }, startEquity, endEquity: balance, netProfit: Math.round((balance - startEquity) * 100) / 100,
    returnPct: ((balance - startEquity) / startEquity) * 100, maxDrawdown: dd.max, summary: { ...summary, best: undefined, worst: undefined },
    stats, weaknesses, curve: thin(curve, 600), trades: trades.slice(-500).map((t) => ({ ...t, open: t.open.toISOString(), close: t.close.toISOString() })), tradeCount: trades.length,
    sessions: an ? an.sessions.map((s) => ({ name: s.name, n: s.n, net: s.net, winRate: s.winRate })) : [],
    exits, breaches, scoreBuckets: isV2 ? scoreBuckets : undefined, monthly: monthly(trades),
    assumptions: { strategy: isV2 ? 'v2' : 'v1', commissionPerLot: comm, slippageEntryPips: slipE, slippageStopPips: slipS, spread: 'recorded MT5 spread for each M5 candle',
      swap: swapOn ? `broker rates: long ${spec.swapLong}, short ${spec.swapShort} (${spec.swapMode === 1 ? 'points' : 'account currency'} per lot per night; triple on weekday ${spec.swap3Day == null ? 3 : spec.swap3Day})` : 'not modelled (broker swap rates not available yet)', fills: 'next candle open; stop hit on a candle = stop price; gap past the stop = reopening price; both SL and TP on one candle = SL',
      lookAhead: 'decisions use closed candles only; swings are used only after they are confirmed', tradeFrom: tradeFrom ? new Date(tradeFrom).toISOString() : null },
  };
}
function monthly(trades) {
  const m = new Map();
  for (const t of trades) { const k = t.close.toISOString().slice(0, 7), x = m.get(k) || { month: k, n: 0, wins: 0, net: 0 }; x.n++; if (t.net > 0) x.wins++; x.net = Math.round((x.net + t.net) * 100) / 100; m.set(k, x); }
  return [...m.values()];
}
function thin(pts, max) { if (pts.length <= max) return pts; const k = Math.ceil(pts.length / max); return pts.filter((_, i) => i % k === 0 || i === pts.length - 1); }

module.exports = { tradingDay, swapNights, run };
