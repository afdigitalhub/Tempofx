'use strict';
/*
 * 24/5 Forex market clock.
 * The Forex week runs from Sunday 17:00 to Friday 17:00 New York time (the industry convention brokers follow;
 * a broker's own symbol hours can differ by minutes, and the TEMPOFX Trader reports those separately).
 * Sessions follow each financial centre's own clock, so daylight-saving changes are automatic:
 *   Asian    Tokyo 09:00–18:00 or Sydney 07:00–16:00 (local time)
 *   London   08:00–17:00 London time
 *   New York 08:00–17:00 New York time
 * These are the same definitions Strategy MTF v2 and its backtests use (src/strategy_v2.js).
 */
const fmts = new Map();
function fmt(tz) {
  let f = fmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    fmts.set(tz, f);
  }
  return f;
}
function parts(tz, ms) {
  const o = {};
  for (const x of fmt(tz).formatToParts(new Date(ms))) o[x.type] = x.value;
  return { wd: o.weekday, min: (+o.hour % 24) * 60 + +o.minute, y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute };
}
// Minutes east of UTC for a time zone at a moment (e.g. New York in winter = -300).
function offsetMin(tz, ms) {
  const p = parts(tz, ms);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
  return Math.round((asUtc - Math.floor(ms / 60000) * 60000) / 60000);
}
const OPEN_NY = 17 * 60; // 17:00 New York
function isOpen(ms) {
  const n = parts('America/New_York', ms);
  return !(n.wd === 'Sat' || (n.wd === 'Sun' && n.min < OPEN_NY) || (n.wd === 'Fri' && n.min >= OPEN_NY));
}
const inW = (p, a, b) => p.min >= a && p.min < b;
function sessionsAt(ms) {
  if (!isOpen(ms)) return { asian: false, london: false, ny: false, overlap: false, name: 'Market closed' };
  const t = parts('Asia/Tokyo', ms), sy = parts('Australia/Sydney', ms), l = parts('Europe/London', ms), n = parts('America/New_York', ms);
  const asian = inW(t, 540, 1080) || inW(sy, 420, 960), london = inW(l, 480, 1020), ny = inW(n, 480, 1020);
  const name = london && ny ? 'London–New York overlap' : asian && london ? 'Asian–London overlap' : london ? 'London' : ny ? 'New York' : asian ? 'Asian' : 'Between sessions';
  return { asian, london, ny, overlap: (london && ny) || (asian && london), name };
}
const Q = 15 * 60000; // every session and market boundary falls on a quarter hour
// Next moment the market opens or closes, searched in quarter-hour steps (the boundary is always on one).
function nextChange(ms, maxDays = 8) {
  const now = isOpen(ms);
  let t = Math.floor(ms / Q) * Q + Q;
  const end = ms + maxDays * 86400000;
  while (t < end) { if (isOpen(t) !== now) return t; t += Q; }
  return null;
}
// Session windows overlapping [from, to), clipped to market hours.
function windows(from, to) {
  const out = [], open = {};
  for (let t = Math.floor(from / Q) * Q; t <= to; t += Q) {
    const s = t < to ? sessionsAt(t) : {};
    for (const k of ['asian', 'london', 'ny']) {
      if (s[k] && open[k] == null) open[k] = t;
      if (!s[k] && open[k] != null) { out.push({ session: k, from: new Date(open[k]).toISOString(), to: new Date(t).toISOString() }); open[k] = null; }
    }
  }
  return out;
}
const label = (m) => { const s = m < 0 ? '−' : '+', a = Math.abs(m); return 'UTC' + s + Math.floor(a / 60) + (a % 60 ? ':' + String(a % 60).padStart(2, '0') : ''); };
function centres(ms) {
  const c = (name, tz, std) => { const o = offsetMin(tz, ms); return { name, tz, offset: label(o), summer: o !== std }; };
  return [c('Sydney', 'Australia/Sydney', 600), c('Tokyo', 'Asia/Tokyo', 540), c('London', 'Europe/London', 0), c('New York', 'America/New_York', -300)];
}
/**
 * Full clock for the app. quote: engine_settings.last_quote (with moved_at), lastPollAt: Trader's last poll.
 */
function clock(ms, opts = {}) {
  const open = isOpen(ms), change = nextChange(ms);
  const n = parts('America/New_York', ms);
  const sinceOpen = n.wd === 'Sun' ? n.min - OPEN_NY : null;
  const toClose = open && change ? Math.round((change - ms) / 60000) : null;
  const out = {
    now: new Date(ms).toISOString(),
    open,
    state: open ? 'open' : 'closed',
    opensAt: open ? null : change && new Date(change).toISOString(),
    closesAt: open ? change && new Date(change).toISOString() : null,
    justOpened: open && sinceOpen != null && sinceOpen >= 0 && sinceOpen < 60,
    closingSoon: open && toClose != null && toClose <= 120,
    session: sessionsAt(ms),
    windows: windows(ms - 24 * 3600000, ms + 48 * 3600000),
    centres: centres(ms),
    rule: 'Forex week: Sunday 17:00 to Friday 17:00 New York time. Your broker’s exact symbol hours can differ by a few minutes.',
  };
  const q = opts.quote;
  if (q && q.at) {
    const age = (ms - new Date(q.at).getTime()) / 1000;
    const still = q.moved_at ? (ms - new Date(q.moved_at).getTime()) / 1000 : null;
    out.price = {
      symbol: q.symbol || null, bid: q.bid, ask: q.ask, receivedAt: q.at, movedAt: q.moved_at || null,
      // fresh: arrived from MT5 in the last 90 s; stale: the market should be moving but the price has not changed for 15 min
      state: age > 90 ? 'old' : open && still != null && still > 900 ? 'stale' : 'fresh',
    };
  } else out.price = null;
  if ('lastPollAt' in opts) {
    const pollAge = opts.lastPollAt ? (ms - new Date(opts.lastPollAt).getTime()) / 1000 : null;
    const syncAge = opts.lastSyncAt ? (ms - new Date(opts.lastSyncAt).getTime()) / 1000 : null;
    out.execution = {
      traderOnline: pollAge != null && pollAge < 60,
      traderVersion: opts.traderVersion || null,
      lastPollAt: opts.lastPollAt || null,
      bridgeOnline: syncAge != null && syncAge < 180,
      lastSyncAt: opts.lastSyncAt || null,
    };
  }
  return out;
}
module.exports = { isOpen, sessionsAt, nextChange, windows, offsetMin, centres, clock };
