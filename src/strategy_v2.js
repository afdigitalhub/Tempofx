'use strict';
/*
 * TEMPOFX strategy MTF v2 — a separate strategy version. Strategy v1 (src/strategy.js) is unchanged.
 *
 * Every rule uses closed candles only. Swing points are "confirmed" only after k candles have closed on
 * their right side, so a swing is never used before the market could actually have shown it (no look-ahead).
 *
 * Decision flow (BUY shown; SELL is the mirror):
 *  1. Market open: not in the first hour after the weekly open, not after the Friday entry cut-off.
 *  2. Volatility: H1 ATR is not unusually low or unusually high compared with the last ~3 weeks.
 *  3. H1 direction: H1 structure is bullish (last break of structure was upward), price above the 50 EMA,
 *     the EMA is rising at a meaningful rate (not flat).
 *  4. M15 pullback: price pulled back 38–79% of the last M15 up-leg without breaking the leg's low
 *     (structure held), and RSI cooled into the pullback zone.
 *  5. M5 confirmation: a recent M5 break of structure upward (change of character after the pullback)
 *     with RSI above 50.
 *  6. Stop loss: below the pullback low (the level that proves the idea wrong) plus an ATR and spread buffer,
 *     never tighter than 1 × ATR(M15) and never wider than 3 × ATR(M15).
 *  7. Take profit: just before the next resistance (H1 swing zones, previous day and week highs),
 *     capped at maxRR × risk. If the room to that zone is below minRR, the setup is rejected.
 *  8. Quality score 0–100 from transparent parts (trend, pullback, confirmation, room, execution, session).
 *     Setups below minScore are rejected.
 * The caller then applies risk limits (daily, weekly, drawdown, losing streak, spread) and sizes the trade.
 */
const S = require('./strategy');

const V2_DEFAULTS = {
  version: 'MTF v2', engine: 'v2',
  ma: 50, maType: 'EMA', rsi: 14, atr: 14,
  swingH1: 3, swingM15: 3, swingM5: 2,
  slopeBars: 10, minSlopeAtr: 0.25,          // H1 EMA must move at least 0.25 ATR over 10 H1 candles
  fibMin: 0.382, fibMax: 0.786,              // M15 pullback depth of the last leg
  rsiPullLow: 35, rsiPullHigh: 55,           // RSI(M15) low during a buy pullback (mirror for sells)
  confirmBars: 3,                            // M5 break of structure must be within the last 3 M5 candles
  slBufferAtr: 0.2, minSlAtr: 1.0, maxSlAtr: 3.0,
  minRR: 2.0, maxRR: 3.0, zoneBufferAtr: 0.1, zoneLookbackH1: 300, zoneMergeAtr: 0.3, minZoneTouches: 2,
  volLookbackH1: 500, volMinPct: 10, volMaxPct: 95,
  maxSpreadToStop: 0.1,                      // spread may use at most 10% of the stop distance
  minScore: 60,
  weekOpenWaitMin: 60, fridayCutoffNY: '15:00', fridayCloseNY: '16:30',
  // risk protection (on top of the member's daily loss, drawdown and spread limits)
  weeklyLossPct: 4, halveRiskAfterLosses: 3, pauseAfterLosses: 5, slipAllowancePips: 0.3,
  // trade management (each part is tested before it is used)
  breakEvenR: 1.0, trailStartR: 0, trailAtr: 1.5, timeExitBars: 0, timeExitMinR: 0.3, weekendClose: true,
  // news protection: OFF until it has been backtested with real calendar history and approved
  newsBeforeMin: 0, newsAfterMin: 0, newsImportance: 3,
};

/* ---------- time: New York clock for the Forex week, session map with daylight saving ---------- */
const fmtCache = new Map();
function parts(tz, ms) {
  let f = fmtCache.get(tz);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', hour: '2-digit', minute: '2-digit' }); fmtCache.set(tz, f); }
  const o = {}; for (const x of f.formatToParts(new Date(ms))) o[x.type] = x.value;
  return { wd: o.weekday, min: (+o.hour % 24) * 60 + +o.minute };
}
const hm = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
const hourCache = new Map();
// Sessions by each city's own clock, so daylight-saving changes are automatic.
function sessionAt(utcMs) {
  const key = Math.floor(utcMs / 3600000);
  let s = hourCache.get(key);
  if (!s) {
    const t = parts('Asia/Tokyo', utcMs), l = parts('Europe/London', utcMs), n = parts('America/New_York', utcMs), sy = parts('Australia/Sydney', utcMs);
    const inW = (p, a, b) => p.min >= a && p.min < b;
    const asian = inW(t, 9 * 60, 18 * 60) || inW(sy, 7 * 60, 16 * 60), london = inW(l, 8 * 60, 17 * 60), ny = inW(n, 8 * 60, 17 * 60);
    s = { asian, london, ny, overlap: london && ny, name: london && ny ? 'London–New York overlap' : london ? 'London' : ny ? 'New York' : asian ? 'Asian' : 'Off-session' };
    hourCache.set(key, s);
    if (hourCache.size > 200000) hourCache.clear();
  }
  return s;
}
// Forex week: Sunday 17:00 New York to Friday 17:00 New York. Brokers can differ; the live Trader reads the broker's own hours.
function weekClock(utcMs, p) {
  const n = parts('America/New_York', utcMs);
  const open = !(n.wd === 'Sat' || (n.wd === 'Sun' && n.min < 17 * 60) || (n.wd === 'Fri' && n.min >= 17 * 60));
  const minsSinceOpen = n.wd === 'Sun' ? n.min - 17 * 60 : null;
  return { open, wd: n.wd, nyMin: n.min,
    justOpened: minsSinceOpen != null && minsSinceOpen >= 0 && minsSinceOpen < p.weekOpenWaitMin,
    afterFridayCutoff: n.wd === 'Fri' && n.min >= hm(p.fridayCutoffNY),
    fridayClose: n.wd === 'Fri' && n.min >= hm(p.fridayCloseNY) };
}

/* ---------- market structure: confirmed swings, break of structure (BOS) and change of character (CHoCH) ---------- */
function structure(bars, k) {
  const n = bars.length;
  const state = new Array(n).fill(null), lastHigh = new Array(n).fill(null), lastLow = new Array(n).fill(null);
  const prevHigh = new Array(n).fill(null), prevLow = new Array(n).fill(null), event = new Array(n).fill(null);
  const swings = []; // confirmed swings in order: { i, at (index when confirmed), p, type }
  let st = null, hi = null, lo = null, pHi = null, pLo = null, hiBroken = false, loBroken = false, ev = null;
  for (let i = 0; i < n; i++) {
    const j = i - k; // a candle k bars back can now be confirmed as a swing
    if (j >= k) {
      let isH = true, isL = true;
      for (let d = 1; d <= k; d++) {
        if (!(bars[j].h > bars[j - d].h && bars[j].h >= bars[j + d].h)) isH = false;
        if (!(bars[j].l < bars[j - d].l && bars[j].l <= bars[j + d].l)) isL = false;
      }
      if (isH) { pHi = hi; hi = { i: j, p: bars[j].h }; hiBroken = false; swings.push({ i: j, at: i, p: bars[j].h, type: 'H' }); }
      if (isL) { pLo = lo; lo = { i: j, p: bars[j].l }; loBroken = false; swings.push({ i: j, at: i, p: bars[j].l, type: 'L' }); }
    }
    const c = bars[i].c;
    if (hi && !hiBroken && c > hi.p) { ev = { type: st === 'down' ? 'CHoCH' : 'BOS', dir: 'up', i, level: hi.p }; st = 'up'; hiBroken = true; }
    else if (lo && !loBroken && c < lo.p) { ev = { type: st === 'up' ? 'CHoCH' : 'BOS', dir: 'down', i, level: lo.p }; st = 'down'; loBroken = true; }
    state[i] = st; lastHigh[i] = hi; lastLow[i] = lo; prevHigh[i] = pHi; prevLow[i] = pLo; event[i] = ev;
  }
  return { state, lastHigh, lastLow, prevHigh, prevLow, event, swings };
}

/* ---------- support and resistance from confirmed H1 swings, previous day and previous week ---------- */
function zonesAt(ctx, jH) {
  if (ctx.zoneCache.j === jH) return ctx.zoneCache.z;
  const { h1, sH1, p, iH } = ctx, atrH = iH.atr[jH] || 0;
  const from = h1[Math.max(0, jH - p.zoneLookbackH1)].t;
  const pts = [];
  for (const s of sH1.swings) { if (s.at > jH) break; if (h1[s.i].t >= from) pts.push(s.p); }
  pts.sort((a, b) => a - b);
  const zones = [];
  for (const x of pts) {
    const last = zones[zones.length - 1];
    if (last && x - last.hi <= p.zoneMergeAtr * atrH) { last.hi = x; last.n++; } else zones.push({ lo: x, hi: x, n: 1, kind: 'swing zone' });
  }
  const out = zones.filter((z) => z.n >= p.minZoneTouches);
  // previous broker day and week highs/lows (strong reference levels for most traders)
  const all0 = out.concat(refLevels(ctx, jH));
  const all = all0;
  ctx.zoneCache = { j: jH, z: all };
  return all;
}

function refLevels(ctx, jH) {
  const { h1 } = ctx, c = ctx.dayLevels, dayOf = (q) => Math.floor(h1[q].t / 86400), weekOf = (d) => Math.floor((d + 3) / 7);
  const day = dayOf(jH);
  if (c.day === day) return c.levels;
  const byDay = new Map();
  for (let q = jH; q >= 0 && q > jH - 24 * 16; q--) {
    const d = dayOf(q); if (d === day) continue;
    const x = byDay.get(d) || { h: -Infinity, l: Infinity, n: 0 }; x.h = Math.max(x.h, h1[q].h); x.l = Math.min(x.l, h1[q].l); x.n++; byDay.set(d, x);
  }
  const days = [...byDay.keys()].sort((a, b) => b - a);
  const pd = days.find((d) => byDay.get(d).n >= 6); // skip the short Sunday session
  let pwH = -Infinity, pwL = Infinity; const wk = weekOf(day);
  for (const d of days) if (weekOf(d) === wk - 1) { pwH = Math.max(pwH, byDay.get(d).h); pwL = Math.min(pwL, byDay.get(d).l); }
  const lv = [];
  if (pd != null) lv.push({ lo: byDay.get(pd).h, hi: byDay.get(pd).h, n: 1, kind: 'previous day high' }, { lo: byDay.get(pd).l, hi: byDay.get(pd).l, n: 1, kind: 'previous day low' });
  if (Number.isFinite(pwH)) lv.push({ lo: pwH, hi: pwH, n: 1, kind: 'previous week high' }, { lo: pwL, hi: pwL, n: 1, kind: 'previous week low' });
  Object.assign(c, { day, levels: lv });
  return lv;
}

// Index helper: how many confirmed swings exist by each candle (swings are stored in confirmation order).
function swingCounts(st, n) { const a = new Int32Array(n); let k = 0; for (let i = 0; i < n; i++) { while (k < st.swings.length && st.swings[k].at <= i) k++; a[i] = k; } return a; }
// The last completed leg by candle j: for an up-leg, the last confirmed swing high and the confirmed swing low before it.
function lastLeg(st, cnt, j, up) {
  const end = cnt[j]; let legEnd = null;
  for (let k = end - 1; k >= 0 && k >= end - 40; k--) {
    const s = st.swings[k];
    if (!legEnd) { if (s.type === (up ? 'H' : 'L')) legEnd = s; continue; }
    if (s.type === (up ? 'L' : 'H') && s.i < legEnd.i) return { start: s, end: legEnd };
  }
  return null;
}

/* ---------- prepare once per data set ---------- */
function prepare({ m5, h1, m15, params, events, currencies }) {
  const p = { ...V2_DEFAULTS, ...params };
  const ind = { h1: S.indicators(h1, p), m15: S.indicators(m15, p), m5: S.indicators(m5, p) };
  const ctx = { p, m5, h1, m15, iH: ind.h1, iM: ind.m15, i5: ind.m5, sH1: structure(h1, p.swingH1), sM15: structure(m15, p.swingM15), sM5: structure(m5, p.swingM5),
    zoneCache: { j: -1, z: [] }, dayLevels: { day: null }, volCache: { j: -1, pct: null } };
  ctx.cM15 = swingCounts(ctx.sM15, m15.length);
  ctx.events = (events || []).filter((e) => !currencies || currencies.includes(e.cur)).sort((a, b) => a.t - b.t);
  return ctx;
}

function atrPercentile(ctx, jH) {
  if (ctx.volCache.j === jH) return ctx.volCache.pct;
  const a = ctx.iH.atr, cur = a[jH], n = ctx.p.volLookbackH1;
  let below = 0, tot = 0;
  for (let q = Math.max(0, jH - n); q < jH; q++) if (a[q] != null) { tot++; if (a[q] < cur) below++; }
  const pct = tot >= 100 && cur != null ? (below / tot) * 100 : null;
  ctx.volCache = { j: jH, pct };
  return pct;
}

const r5 = (v) => (v == null ? null : Math.round(v * 1e5) / 1e5);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- evaluate at the close of M5 candle i (jH, jM = last CLOSED H1 / M15 candles) ---------- */
function evaluate(ctx, { i, jH, jM, ask, bid, closeUtc, pip }) {
  const { p, h1, m15, m5, iH, iM, i5, sH1, sM15, sM5 } = ctx;
  const out = { engine: 'v2', side: null, stage: 'market', reason: '', checks: [], score: null };
  const no = (stage, reason) => Object.assign(out, { stage, reason });
  const wk = weekClock(closeUtc, p), sess = sessionAt(closeUtc);
  out.session = sess.name;
  if (!wk.open) return no('market', 'Market closed (weekend)');
  if (wk.justOpened) return no('market', `First ${p.weekOpenWaitMin} minutes after the weekly open: spreads are often wide`);
  if (wk.afterFridayCutoff) return no('market', `No new trades after ${p.fridayCutoffNY} New York time on Friday (weekend gap risk)`);
  // Research option (off unless a tested strategy version turns it on): no new trades in the New York afternoon, after London has closed.
  if (p.noNyOnly === true && sess.ny && !sess.london) return no('market', 'New York afternoon (London closed): no new trades in this strategy version');
  if ((p.newsBeforeMin > 0 || p.newsAfterMin > 0) && ctx.events.length) {
    const lo = closeUtc - p.newsAfterMin * 60000, hi = closeUtc + p.newsBeforeMin * 60000;
    const ev = ctx.events.find((e) => e.t >= lo && e.t <= hi && e.imp >= p.newsImportance);
    if (ev) return no('market', `High-impact news nearby: ${ev.name} (${ev.cur}) at ${new Date(ev.t).toISOString().slice(11, 16)} UTC`);
  }
  if (jH < Math.max(p.ma, p.volLookbackH1 / 5) + p.slopeBars || jM < p.ma + 10 || i < 60) return no('data', 'Not enough history yet');

  // 2) volatility regime
  const vp = atrPercentile(ctx, jH);
  out.volPct = vp == null ? null : Math.round(vp);
  if (vp == null) return no('volatility', 'Not enough H1 history to judge volatility');
  if (vp < p.volMinPct) return no('volatility', `Market too quiet: H1 volatility in the lowest ${p.volMinPct}% of the last 3 weeks`);
  if (vp > p.volMaxPct) return no('volatility', `Market too wild: H1 volatility in the highest ${100 - p.volMaxPct}% of the last 3 weeks`);

  // 3) H1 direction
  const hc = h1[jH].c, ma = iH.ma[jH], atrH = iH.atr[jH], slope = ma - iH.ma[jH - p.slopeBars], slopeAtr = atrH ? slope / atrH : 0;
  const st = sH1.state[jH], evH = sH1.event[jH];
  const bias = st === 'up' && hc > ma && slopeAtr >= p.minSlopeAtr ? 'BUY' : st === 'down' && hc < ma && slopeAtr <= -p.minSlopeAtr ? 'SELL' : null;
  out.h1 = { ok: !!bias, bias, close: r5(hc), ma: r5(ma), slopeAtr: r1(slopeAtr), structure: st ? (st === 'up' ? 'bullish' : 'bearish') : 'unclear', lastBreak: evH ? `${evH.type} ${evH.dir}` : null, atr: r5(atrH), rsi: r1(iH.rsi[jH]) };
  if (!bias) {
    const why = !st ? 'no confirmed structure yet' : st === 'up' ? (hc <= ma ? 'bullish structure but price below the 50 EMA' : `bullish but the EMA is too flat (${r1(slopeAtr)} ATR over ${p.slopeBars} candles)`)
      : (hc >= ma ? 'bearish structure but price above the 50 EMA' : `bearish but the EMA is too flat (${r1(slopeAtr)} ATR over ${p.slopeBars} candles)`);
    return no('h1', 'H1 direction unclear: ' + why);
  }
  const buy = bias === 'BUY';

  // 4) M15 pullback inside the last leg, structure held
  const leg = lastLeg(sM15, ctx.cM15, jM, buy);
  if (!leg) return no('m15', buy ? 'M15: no completed up-leg to pull back from yet' : 'M15: no completed down-leg to pull back from yet');
  const legStart = leg.start, legEnd = leg.end;
  let ext = buy ? Infinity : -Infinity, rsiExt = buy ? Infinity : -Infinity, extIdx = -1;
  for (let q = legEnd.i + 1; q <= jM; q++) {
    if (buy) { if (m15[q].l < ext) { ext = m15[q].l; extIdx = q; } rsiExt = Math.min(rsiExt, iM.rsi[q]); }
    else { if (m15[q].h > ext) { ext = m15[q].h; extIdx = q; } rsiExt = Math.max(rsiExt, iM.rsi[q]); }
  }
  if (!Number.isFinite(ext)) return no('m15', 'M15: waiting for a pullback after the last swing');
  const legSize = Math.abs(legEnd.p - legStart.p), depth = legSize > 0 ? Math.abs(legEnd.p - ext) / legSize : 0;
  const held = buy ? ext > legStart.p : ext < legStart.p;
  const rsiOk = buy ? rsiExt >= p.rsiPullLow && rsiExt <= p.rsiPullHigh : rsiExt <= 100 - p.rsiPullLow && rsiExt >= 100 - p.rsiPullHigh;
  const atr15 = iM.atr[jM];
  out.m15 = { ok: false, depth: Math.round(depth * 100), held, rsiExtreme: r1(rsiExt), atr: r5(atr15), swing: r5(ext), ma: r5(iM.ma[jM]), rsi: r1(iM.rsi[jM]) };
  if (!held) return no('m15', buy ? 'M15: pullback broke below the start of the up-leg (structure not held)' : 'M15: pullback broke above the start of the down-leg (structure not held)');
  if (depth < p.fibMin) return no('m15', `M15: pullback only ${Math.round(depth * 100)}% of the last leg (needs ${Math.round(p.fibMin * 100)}%+)`);
  if (depth > p.fibMax) return no('m15', `M15: pullback too deep (${Math.round(depth * 100)}% of the last leg)`);
  if (!rsiOk) return no('m15', buy ? `M15: RSI did not cool into ${p.rsiPullLow}–${p.rsiPullHigh} (lowest ${r1(rsiExt)})` : `M15: RSI did not cool into ${100 - p.rsiPullHigh}–${100 - p.rsiPullLow} (highest ${r1(rsiExt)})`);
  out.m15.ok = true;

  // 5) M5 confirmation: recent break of structure in the trade direction, momentum agrees
  const ev = sM5.event[i];
  // the M5 break must come after the M15 pullback extreme: it confirms the turn, not an older move
  const recent = ev && ev.dir === (buy ? 'up' : 'down') && i - ev.i < p.confirmBars && m5[ev.i].t >= m15[extIdx].t;
  const mom = buy ? i5.rsi[i] > 50 : i5.rsi[i] < 50;
  const c5 = m5[i], range = c5.h - c5.l, strongClose = range > 0 ? (buy ? (c5.c - c5.l) / range : (c5.h - c5.c) / range) : 0.5;
  out.m5 = { ok: false, confirm: ev ? `${ev.type} ${ev.dir}` : null, level: ev ? r5(ev.level) : null, rsi: r1(i5.rsi[i]), closeStrength: Math.round(strongClose * 100) };
  if (!recent) return no('m5', buy ? 'M5: waiting for a break above the last M5 swing high' : 'M5: waiting for a break below the last M5 swing low');
  if (!mom) return no('m5', `M5: break of structure but RSI ${r1(i5.rsi[i])} does not confirm`);
  out.m5.ok = true;

  // 6) stop loss from structure + ATR, spread-aware
  const spread = Math.max(0, ask - bid), entry = buy ? ask : bid;
  const buf = p.slBufferAtr * atr15 + spread;
  let sl = buy ? ext - buf : ext + buf + spread;
  if (Math.abs(entry - sl) < p.minSlAtr * atr15) sl = buy ? entry - p.minSlAtr * atr15 : entry + p.minSlAtr * atr15;
  const dist = Math.abs(entry - sl);
  if (buy ? sl >= entry : sl <= entry) return no('risk', 'Stop loss would be on the wrong side of the entry');
  if (dist > p.maxSlAtr * atr15) return no('risk', `Stop too wide: ${r1(dist / atr15)} × ATR (max ${p.maxSlAtr}) — structure too far away`);
  if (spread > p.maxSpreadToStop * dist) return no('risk', `Spread ${r1(spread / pip)} pips is more than ${Math.round(p.maxSpreadToStop * 100)}% of the stop distance`);

  // 7) take profit before the next opposing zone
  const zones = zonesAt(ctx, jH), zbuf = p.zoneBufferAtr * atr15;
  let nearest = null;
  for (const z of zones) {
    const edge = buy ? z.lo : z.hi;
    if (buy ? edge > entry + zbuf : edge < entry - zbuf) { if (!nearest || (buy ? edge < nearest.edge : edge > nearest.edge)) nearest = { edge, kind: z.kind, n: z.n }; }
  }
  const capTp = buy ? entry + p.maxRR * dist : entry - p.maxRR * dist;
  let tp = capTp, tpWhy = `${p.maxRR}R cap (no zone closer)`;
  if (nearest) {
    const zt = buy ? nearest.edge - zbuf : nearest.edge + zbuf;
    if (buy ? zt < capTp : zt > capTp) { tp = zt; tpWhy = `before ${nearest.kind} at ${r5(nearest.edge)}`; }
  }
  const rr = Math.abs(tp - entry) / dist;
  out.target = { tp: r5(tp), rr: Math.round(rr * 100) / 100, why: tpWhy };
  if (rr < p.minRR) return no('target', `Target blocked: ${tpWhy.replace('before ', '')} leaves only 1:${rr.toFixed(2)} (needs 1:${p.minRR})`);

  // 8) quality score (transparent parts)
  const sc = {
    trend: Math.round(clamp((Math.abs(slopeAtr) - p.minSlopeAtr) / 0.75, 0, 1) * 15 + (sH1.prevHigh[jH] && sH1.prevLow[jH] && (buy ? sH1.lastHigh[jH].p > sH1.prevHigh[jH].p && sH1.lastLow[jH].p > sH1.prevLow[jH].p : sH1.lastHigh[jH].p < sH1.prevHigh[jH].p && sH1.lastLow[jH].p < sH1.prevLow[jH].p) ? 10 : 0)),
    pullback: Math.round(20 - clamp(Math.abs(depth - 0.55) / 0.25, 0, 1) * 12),
    confirmation: Math.round((ev.type === 'CHoCH' ? 8 : 5) + clamp(strongClose, 0, 1) * 7),
    room: Math.round(clamp((rr - p.minRR) / (p.maxRR - p.minRR || 1), 0, 1) * 20),
    execution: Math.round(clamp(1 - spread / (p.maxSpreadToStop * dist), 0, 1) * 10),
    session: sess.overlap ? 10 : sess.london || sess.ny ? 8 : sess.asian ? 3 : 0,
  };
  const score = Object.values(sc).reduce((a, b) => a + b, 0);
  Object.assign(out, { score, scoreParts: sc });
  if (score < p.minScore) return no('score', `Setup quality ${score}/100 is below the minimum ${p.minScore}`);
  return Object.assign(out, { side: bias, stage: 'setup', entry, sl, tp, dist, reason: `${bias} setup · quality ${score}/100 · target ${tpWhy}, 1:${rr.toFixed(2)}` });
}

// Live decision at the latest CLOSED M5 candle, built exactly like the backtester builds it (same aggregation, same indices).
function evaluateLatest({ m5, params, ask, bid, off, pip, events, currencies }) {
  const h1 = S.aggregate(m5, 60), m15 = S.aggregate(m5, 15);
  const i = m5.length - 1, closeBroker = m5[i].t + 300;
  let jH = -1, jM = -1;
  while (jH + 1 < h1.length && h1[jH + 1].t + 3600 <= closeBroker) jH++;
  while (jM + 1 < m15.length && m15[jM + 1].t + 900 <= closeBroker) jM++;
  if (jH < 0 || jM < 0) return { engine: 'v2', side: null, stage: 'data', reason: 'Not enough history yet' };
  const ctx = prepare({ m5, h1, m15, params, events, currencies });
  return evaluate(ctx, { i, jH, jM, ask, bid, closeUtc: (closeBroker - off) * 1000, pip });
}

module.exports = { V2_DEFAULTS, prepare, evaluate, evaluateLatest, structure, sessionAt, weekClock, hm };
