'use strict';
/*
 * Backtester: replays the exact live strategy (src/strategy.js) over the member's own broker M5 history.
 * - Decisions use closed candles only; higher timeframes only include candles that had fully closed (no look-ahead).
 * - Entries fill at the next M5 candle's open, buys at the ask (open + recorded spread), sells at the bid.
 * - If a candle touches both stop loss and take profit, the stop loss is assumed first (conservative).
 * - A candle that opens beyond the stop fills at its open (gap). Commission per lot is charged; swap is not modelled.
 * Results describe the past on this data only. They do not predict future results.
 */
const S = require('./strategy');
const A = require('../public/analytics.js');

const STAGE = (r) => (r.stage === 'h1' ? 'H1 direction unclear' : r.stage === 'm15' ? (/no pullback/.test(r.reason) ? 'M15: no pullback to the MA' : /RSI did not/.test(r.reason) ? 'M15: RSI did not reach the pullback zone' : /not held/.test(r.reason) ? 'M15: structure not held' : /turning/.test(r.reason) ? 'M15: RSI not turning' : 'M15: other') : r.stage === 'm5' ? (/waiting/.test(r.reason) ? 'M5: no breakout yet' : 'M5: breakout without RSI confirmation') : 'Other');
const GATE = (g) => (/Daily loss/.test(g) ? 'Daily loss limit' : /Drawdown/.test(g) ? 'Drawdown limit' : /already open/.test(g) ? 'Position already open' : /session/.test(g) ? 'Outside session hours' : /Spread/.test(g) ? 'Spread too wide' : 'Other');

function run({ m5, spec, params = S.DEFAULT_PARAMS, risk, opts = {} }) {
  const p = { ...S.DEFAULT_PARAMS, ...params };
  const startEquity = opts.equity || 10000, comm = opts.commissionPerLot || 0, tz = opts.tz || 'UTC', off = opts.gmtOffset || 0;
  const symbol = opts.symbol || 'EURUSD';
  if (!m5 || m5.length < 3000) throw new Error('Not enough history: at least 3,000 M5 candles (about two weeks) are needed.');
  const h1 = S.aggregate(m5, 60), m15 = S.aggregate(m5, 15);
  const ind = { h1: S.indicators(h1, p), m15: S.indicators(m15, p), m5: S.indicators(m5, p) };
  const pip = S.pipSize(spec.digits, spec.point);
  let jH = -1, jM = -1, balance = startEquity, peak = startEquity, pos = null, pending = null;
  const trades = [], curve = [{ t: (m5[0].t - off) * 1000, v: balance }];
  const stats = { evaluations: 0, setups: 0, taken: 0, noSetup: {}, rejected: {}, skippedSize: 0 };
  const dayStart = new Map(); // day key -> balance at start of day
  const dayKey = (utcMs) => A.dayKey(new Date(utcMs), tz);
  const money = (entry, exit, side, vol) => ((side === 'BUY' ? exit - entry : entry - exit) / spec.tickSize) * spec.tickValue * vol;

  const closePos = (price, tUtc, res) => {
    const gross = money(pos.entry, price, pos.side, pos.volume), c = -comm * pos.volume, net = Math.round((gross + c) * 100) / 100;
    balance = Math.round((balance + net) * 100) / 100;
    peak = Math.max(peak, balance);
    trades.push({ id: 'BT' + (trades.length + 1), sym: symbol, side: pos.side, entry: pos.entry, exit: price, sl: pos.sl, tp: pos.tp, lot: pos.volume,
      open: new Date(pos.openUtc), close: new Date(tUtc), gross: Math.round(gross * 100) / 100, comm: Math.round(c * 100) / 100, swap: 0, fees: 0, net, res,
      pips: (pos.side === 'BUY' ? price - pos.entry : pos.entry - price), slp: pos.dist, strat: p.version, real: false, backtest: true });
    curve.push({ t: tUtc, v: balance });
    pos = null;
  };

  for (let i = 0; i < m5.length; i++) {
    const b = m5[i], spr = (b.s || 0) * spec.point, openUtc = (b.t - off) * 1000, closeUtc = (b.t + 300 - off) * 1000;
    const dk = dayKey(openUtc); if (!dayStart.has(dk)) dayStart.set(dk, balance);
    // 1) fill the order decided at the previous candle's close
    if (pending) {
      const entry = pending.side === 'BUY' ? b.o + spr : b.o;
      const shift = entry - pending.ref; // keep the planned stop/target distance from the actual fill
      pos = { side: pending.side, entry, sl: pending.sl + shift, tp: pending.tp + shift, dist: pending.dist, volume: pending.volume, openUtc };
      pending = null;
      stats.taken++;
    }
    // 2) manage the open position on this candle (bid prices; buys exit at bid, sells at ask)
    if (pos) {
      if (pos.side === 'BUY') {
        if (b.o <= pos.sl) closePos(b.o, openUtc, 'SL');
        else if (b.l <= pos.sl) closePos(pos.sl, closeUtc, 'SL');
        else if (b.h >= pos.tp) closePos(pos.tp, closeUtc, 'TP');
      } else {
        const ao = b.o + spr, ah = b.h + spr, al = b.l + spr;
        if (ao >= pos.sl) closePos(ao, openUtc, 'SL');
        else if (ah >= pos.sl) closePos(pos.sl, closeUtc, 'SL');
        else if (al <= pos.tp) closePos(pos.tp, closeUtc, 'TP');
      }
    }
    // 3) advance the higher-timeframe pointers to candles that have closed by this M5 close
    const closeBroker = b.t + 300;
    while (jH + 1 < h1.length && h1[jH + 1].t + 3600 <= closeBroker) jH++;
    while (jM + 1 < m15.length && m15[jM + 1].t + 900 <= closeBroker) jM++;
    if (jH < 0 || jM < 0 || i === m5.length - 1) continue;
    // 4) evaluate at this candle's close
    stats.evaluations++;
    const ask = b.c + spr, bid = b.c;
    const r = S.evaluate({ h1, m15, m5, ask, bid, params: p, ind, at: { h1: jH, m15: jM, m5: i } });
    if (!r.side) { const k = STAGE(r); stats.noSetup[k] = (stats.noSetup[k] || 0) + 1; continue; }
    stats.setups++;
    const dS = dayStart.get(dk), dayLossPct = dS > 0 ? Math.max(0, ((dS - balance) / dS) * 100) : 0, ddPct = peak > 0 ? ((peak - balance) / peak) * 100 : 0;
    const gate = S.riskGates({ spreadPips: spr / pip, maxSpread: risk.maxSpread, inSession: S.inSession(new Date(closeUtc), risk.sessStart, risk.sessEnd, tz),
      dayLossPct, maxDaily: risk.maxDaily, ddPct, maxDD: risk.maxDD, openOnSymbol: !!pos, onePerSymbol: risk.onePerSymbol });
    if (gate) { const k = GATE(gate); stats.rejected[k] = (stats.rejected[k] || 0) + 1; continue; }
    const size = S.positionSize({ equity: balance, riskPct: risk.riskPct, entry: r.entry, sl: r.sl, spec });
    if (!size.ok) { stats.rejected['Lot size limit'] = (stats.rejected['Lot size limit'] || 0) + 1; stats.skippedSize++; continue; }
    pending = { side: r.side, ref: r.entry, sl: r.sl, tp: r.tp, dist: r.dist, volume: size.volume };
  }
  if (pos) { const last = m5[m5.length - 1]; closePos(pos.side === 'BUY' ? last.c : last.c + (last.s || 0) * spec.point, (last.t + 300 - off) * 1000, 'End'); }

  const flows = [{ t: new Date((m5[0].t - off) * 1000 - 1000), amt: startEquity }];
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
  };
}
function thin(pts, max) { if (pts.length <= max) return pts; const k = Math.ceil(pts.length / max); return pts.filter((_, i) => i % k === 0 || i === pts.length - 1); }

module.exports = { run };
