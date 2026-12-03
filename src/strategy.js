'use strict';
/*
 * TEMPOFX MTF strategy v1 — the single implementation used by the live engine AND the backtester.
 *
 * Rules (closed candles only):
 *  H1  direction: price above (below) the 50 MA, the MA rising (falling) over the last 5 bars,
 *      and structure making higher highs and higher lows (lower highs and lower lows) over 20 bars.
 *  M15 pullback: within the last 6 bars price came back to the M15 50 MA (within 0.25 ATR),
 *      RSI 14 dipped into 40–50 (rose into 50–60 for sells), the last close is back on the trend side
 *      of the MA, and RSI is turning in the trend direction.
 *  M5  entry: the last closed candle breaks the high (low) of the previous 5 candles and RSI 14 is above (below) 50.
 *  Stop loss: beyond the M15 pullback swing (plus 0.1 ATR), and at least ATR multiple × ATR(M15) away.
 *  Take profit: reward-to-risk multiple × stop distance (1:2 by default).
 *  Size: equity × risk % ÷ money lost per lot at the stop. Rounded down to the broker's lot step.
 *        If even the minimum lot would risk more than allowed, the trade is skipped.
 * The engine only ever reads these parameters; it never changes them. Changes require a backtest and owner approval.
 */

const DEFAULT_PARAMS = {
  version: 'MTF v1', ma: 50, maType: 'EMA', rsi: 14, atr: 14, atrMult: 1.5, rr: 2,
  rsiLow: 40, rsiHigh: 60, slopeBars: 5, structureBars: 20, pullbackBars: 6, breakoutBars: 5, touchAtr: 0.25,
};

/* ---------- indicators (match MetaTrader's built-ins) ---------- */
function sma(v, n) {
  const out = new Array(v.length).fill(null); let s = 0;
  for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; if (i >= n - 1) out[i] = s / n; }
  return out;
}
function ema(v, n) {
  const out = new Array(v.length).fill(null), k = 2 / (n + 1);
  for (let i = 0; i < v.length; i++) out[i] = i === 0 ? v[0] : v[i] * k + out[i - 1] * (1 - k);
  for (let i = 0; i < Math.min(n - 1, v.length); i++) out[i] = null; // not trusted until warmed up
  return out;
}
// RSI with Wilder smoothing (MetaTrader iRSI).
function rsi(c, n) {
  const out = new Array(c.length).fill(null); let g = 0, l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i] - c[i - 1], up = d > 0 ? d : 0, dn = d < 0 ? -d : 0;
    if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } }
    else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  }
  return out;
}
// ATR as a simple average of true range (MetaTrader iATR).
function atr(b, n) {
  const tr = b.map((x, i) => (i === 0 ? x.h - x.l : Math.max(x.h - x.l, Math.abs(x.h - b[i - 1].c), Math.abs(x.l - b[i - 1].c))));
  return sma(tr, n);
}
function indicators(bars, p) {
  const c = bars.map((b) => b.c);
  return { ma: (p.maType === 'SMA' ? sma : ema)(c, p.ma), rsi: rsi(c, p.rsi), atr: atr(bars, p.atr) };
}

// Builds closed higher-timeframe candles from M5 candles. Only periods fully finished by `until` (bar open time + 5 min) are returned.
function aggregate(m5, minutes, until) {
  const sec = minutes * 60, out = []; let cur = null;
  for (const b of m5) {
    const k = Math.floor(b.t / sec) * sec;
    if (!cur || cur.t !== k) { if (cur) out.push(cur); cur = { t: k, o: b.o, h: b.h, l: b.l, c: b.c, s: b.s }; }
    else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.s = b.s; }
  }
  if (cur) out.push(cur);
  return until == null ? out : out.filter((x) => x.t + sec <= until);
}

const r5 = (v) => (v == null ? null : Math.round(v * 1e5) / 1e5);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

/* ---------- the three timeframe checks ---------- */
function h1Check(bars, p, ind, at) {
  const need = Math.max(p.ma, p.structureBars) + p.slopeBars + 2, i = at == null ? bars.length - 1 : at;
  if (i + 1 < need) return { bias: null, ok: false, reason: `Not enough H1 history (${i + 1} of ${need} candles)` };
  const I = ind || indicators(bars, p), ma = I.ma[i], slope = ma - I.ma[i - p.slopeBars], close = bars[i].c;
  const half = Math.floor(p.structureBars / 2);
  const recent = bars.slice(i - half + 1, i + 1), older = bars.slice(i - 2 * half + 1, i - half + 1);
  const hh = Math.max(...recent.map((b) => b.h)) > Math.max(...older.map((b) => b.h)), hl = Math.min(...recent.map((b) => b.l)) > Math.min(...older.map((b) => b.l));
  const lh = Math.max(...recent.map((b) => b.h)) < Math.max(...older.map((b) => b.h)), ll = Math.min(...recent.map((b) => b.l)) < Math.min(...older.map((b) => b.l));
  const info = { close: r5(close), ma: r5(ma), slope: r5(slope), rsi: r1(I.rsi[i]), atr: r5(I.atr[i]), structure: hh && hl ? 'higher highs and higher lows' : lh && ll ? 'lower highs and lower lows' : 'mixed' };
  if (close > ma && slope > 0 && hh && hl) return { bias: 'BUY', ok: true, reason: 'H1 bullish: above the 50 MA, MA rising, higher highs and higher lows', ...info };
  if (close < ma && slope < 0 && lh && ll) return { bias: 'SELL', ok: true, reason: 'H1 bearish: below the 50 MA, MA falling, lower highs and lower lows', ...info };
  const why = close > ma ? (slope <= 0 ? 'price above the 50 MA but the MA is not rising' : 'price above the 50 MA but structure is not making higher highs and higher lows')
    : close < ma ? (slope >= 0 ? 'price below the 50 MA but the MA is not falling' : 'price below the 50 MA but structure is not making lower highs and lower lows') : 'price sitting on the 50 MA';
  return { bias: null, ok: false, reason: 'H1 direction unclear: ' + why, ...info };
}

function m15Check(bars, bias, p, ind, at) {
  const need = p.ma + p.pullbackBars + 2, i = at == null ? bars.length - 1 : at;
  if (i + 1 < need) return { ok: false, reason: `Not enough M15 history (${i + 1} of ${need} candles)` };
  const I = ind || indicators(bars, p), w0 = i - p.pullbackBars + 1;
  const win = []; for (let k = w0; k <= i; k++) win.push(k);
  const buy = bias === 'BUY';
  const touched = win.some((k) => (buy ? bars[k].l <= I.ma[k] + p.touchAtr * I.atr[k] : bars[k].h >= I.ma[k] - p.touchAtr * I.atr[k]));
  const rsis = win.map((k) => I.rsi[k]), ext = buy ? Math.min(...rsis) : Math.max(...rsis);
  const dip = buy ? ext >= p.rsiLow && ext <= 50 : ext <= p.rsiHigh && ext >= 50;
  const held = buy ? bars[i].c > I.ma[i] : bars[i].c < I.ma[i];
  const turning = buy ? I.rsi[i] > I.rsi[i - 1] : I.rsi[i] < I.rsi[i - 1];
  const swing = buy ? Math.min(...win.map((k) => bars[k].l)) : Math.max(...win.map((k) => bars[k].h));
  const info = { close: r5(bars[i].c), ma: r5(I.ma[i]), rsi: r1(I.rsi[i]), rsiExtreme: r1(ext), atr: r5(I.atr[i]), swing: r5(swing), touched, held, turning };
  if (!touched) return { ok: false, reason: 'M15: no pullback to the 50 MA yet', ...info };
  if (!dip) return { ok: false, reason: buy ? `M15: RSI did not dip into ${p.rsiLow}–50 (lowest ${r1(ext)})` : `M15: RSI did not rise into 50–${p.rsiHigh} (highest ${r1(ext)})`, ...info };
  if (!held) return { ok: false, reason: buy ? 'M15: last close is below the 50 MA — structure not held' : 'M15: last close is above the 50 MA — structure not held', ...info };
  if (!turning) return { ok: false, reason: buy ? 'M15: RSI not turning up yet' : 'M15: RSI not turning down yet', ...info };
  return { ok: true, reason: buy ? 'M15 pullback held: touched the 50 MA, RSI dipped and is turning up' : 'M15 pullback held: touched the 50 MA, RSI rose and is turning down', ...info };
}

function m5Check(bars, bias, p, ind, at) {
  const need = p.rsi + p.breakoutBars + 2, i = at == null ? bars.length - 1 : at;
  if (i + 1 < need) return { ok: false, reason: `Not enough M5 history (${i + 1} of ${need} candles)` };
  const I = ind || indicators(bars, p), prev = bars.slice(i - p.breakoutBars, i), buy = bias === 'BUY';
  const level = buy ? Math.max(...prev.map((b) => b.h)) : Math.min(...prev.map((b) => b.l));
  const broke = buy ? bars[i].c > level : bars[i].c < level, mom = buy ? I.rsi[i] > 50 : I.rsi[i] < 50;
  const info = { close: r5(bars[i].c), level: r5(level), rsi: r1(I.rsi[i]), ma: r5(I.ma[i]) };
  if (!broke) return { ok: false, reason: buy ? `M5: waiting for a closed candle above ${r5(level)}` : `M5: waiting for a closed candle below ${r5(level)}`, ...info };
  if (!mom) return { ok: false, reason: buy ? `M5: breakout but RSI ${r1(I.rsi[i])} is not above 50` : `M5: breakout but RSI ${r1(I.rsi[i])} is not below 50`, ...info };
  return { ok: true, reason: buy ? 'M5 entry: closed above the last swing high with RSI above 50' : 'M5 entry: closed below the last swing low with RSI below 50', ...info };
}

// Full analysis on closed candles. `ask`/`bid` are the current prices for the entry estimate.
function evaluate({ h1, m15, m5, ask, bid, params = DEFAULT_PARAMS, ind = {}, at = {} }) {
  const p = { ...DEFAULT_PARAMS, ...params };
  const H = h1Check(h1, p, ind.h1, at.h1);
  const out = { h1: H, m15: null, m5: null, side: null, stage: 'h1', reason: H.reason };
  if (!H.ok) return out;
  const M = m15Check(m15, H.bias, p, ind.m15, at.m15); out.m15 = M; out.stage = 'm15'; out.reason = M.reason;
  if (!M.ok) return out;
  const E = m5Check(m5, H.bias, p, ind.m5, at.m5); out.m5 = E; out.stage = 'm5'; out.reason = E.reason;
  if (!E.ok) return out;
  const buy = H.bias === 'BUY', a15 = M.atr, buf = 0.1 * a15, spread = Math.max(0, ask - bid);
  const entry = buy ? ask : bid;
  let sl = buy ? Math.min(M.swing - buf, entry - p.atrMult * a15) : Math.max(M.swing + buf, entry + p.atrMult * a15) + spread;
  const dist = Math.abs(entry - sl), tp = buy ? entry + p.rr * dist : entry - p.rr * dist;
  Object.assign(out, { side: H.bias, stage: 'setup', entry, sl, tp, dist, reason: `${H.bias} setup: all three timeframes agree` });
  return out;
}

/* ---------- position size ---------- */
// spec: { tickSize, tickValue, volMin, volMax, volStep, digits, point, stopsLevel }
function positionSize({ equity, riskPct, entry, sl, spec }) {
  const dist = Math.abs(entry - sl);
  if (!(equity > 0)) return { ok: false, reason: 'Account equity is not available' };
  if (!(spec && spec.tickSize > 0 && spec.tickValue > 0 && spec.volStep > 0)) return { ok: false, reason: 'Symbol details from MT5 are missing' };
  if (!(dist > 0)) return { ok: false, reason: 'Stop loss distance is zero' };
  if (spec.stopsLevel && dist < spec.stopsLevel * spec.point) return { ok: false, reason: `Stop loss is closer than the broker allows (${spec.stopsLevel} points)` };
  const riskMoney = (equity * riskPct) / 100, lossPerLot = (dist / spec.tickSize) * spec.tickValue;
  const steps = Math.floor(riskMoney / lossPerLot / spec.volStep + 1e-9);
  let volume = +(steps * spec.volStep).toFixed(8);
  if (volume < spec.volMin) return { ok: false, reason: `Smallest lot (${spec.volMin}) would risk ${(spec.volMin * lossPerLot).toFixed(2)}, above the ${riskPct}% limit of ${riskMoney.toFixed(2)}`, riskMoney, lossPerLot };
  if (spec.volMax && volume > spec.volMax) volume = spec.volMax;
  const decimals = Math.max(0, Math.min(8, Math.round(-Math.log10(spec.volStep))));
  volume = +volume.toFixed(decimals);
  return { ok: true, volume, riskMoney, actualRisk: volume * lossPerLot, lossPerLot };
}

/* ---------- risk gates applied before any order ---------- */
// ctx: { spreadPips, maxSpread, inSession, dayLossPct, maxDaily, ddPct, maxDD, openOnSymbol, onePerSymbol }
function riskGates(ctx) {
  if (ctx.dayLossPct != null && ctx.dayLossPct >= ctx.maxDaily) return `Daily loss limit reached (${ctx.dayLossPct.toFixed(2)}% of ${ctx.maxDaily}%)`;
  if (ctx.ddPct != null && ctx.ddPct >= ctx.maxDD) return `Drawdown limit reached (${ctx.ddPct.toFixed(2)}% of ${ctx.maxDD}%)`;
  if (ctx.onePerSymbol !== false && ctx.openOnSymbol) return 'A TEMPOFX position is already open on this symbol';
  if (ctx.inSession === false) return 'Outside your trading session hours';
  if (ctx.spreadPips != null && ctx.spreadPips > ctx.maxSpread) return `Spread ${ctx.spreadPips.toFixed(1)} pips is above your ${ctx.maxSpread} pip limit`;
  return null;
}

// Minutes since local midnight in a zone, for session windows like 07:00–20:00.
function inSession(date, start, end, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
  const pr = {}; for (const x of f.formatToParts(date)) pr[x.type] = x.value;
  const m = (+pr.hour % 24) * 60 + +pr.minute, toM = (s) => { const [h, mi] = String(s).split(':').map(Number); return h * 60 + mi; };
  const a = toM(start), b = toM(end);
  return a <= b ? m >= a && m < b : m >= a || m < b;
}

const pipSize = (digits, point) => (digits === 3 || digits === 5 ? point * 10 : point);

module.exports = { DEFAULT_PARAMS, sma, ema, rsi, atr, indicators, aggregate, h1Check, m15Check, m5Check, evaluate, positionSize, riskGates, inSession, pipSize };
