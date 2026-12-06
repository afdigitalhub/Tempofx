/*
 * AF trading schedule — one timetable shared by AF Trading Journal and TEMPOFX.
 * Runs in the browser and on both servers, so the dashboard, the in-app alarms and the
 * phone (push) notifications always agree on the same times.
 *
 * Times are wall-clock times in the trader's time zone (default Africa/Accra, GMT+0).
 * Days use 1 = Monday … 7 = Sunday.
 * Nothing here places or suggests a trade: alarms and news alerts are reminders only.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AFSchedule = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = 1;
  const DAY = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* ---------- time zones ---------- */
  const fmtCache = new Map();
  function parts(date, tz) {
    let f = fmtCache.get(tz);
    if (!f) {
      f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' });
      fmtCache.set(tz, f);
    }
    const o = {};
    for (const p of f.formatToParts(new Date(date))) o[p.type] = p.value;
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second, wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(o.weekday) + 1 };
  }
  function validTz(tz) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch (e) { return false; } }
  function tzOffset(ms, tz) { const p = parts(ms, tz); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000; }
  // The instant (ms) of a local wall-clock time in tz.
  function localToUtc(y, m, d, hh, mm, tz) {
    const guess = Date.UTC(y, m - 1, d, hh, mm);
    let t = guess - tzOffset(guess, tz);
    t = guess - tzOffset(t, tz);
    return t;
  }
  function addDays(y, m, d, n) { const x = new Date(Date.UTC(y, m - 1, d + n)); return [x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()]; }
  const dayKey = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const hm = (s) => { const [h, mi] = String(s).split(':').map(Number); return { h, mi }; };
  const isHM = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));

  /* ---------- defaults (Adonle's official schedule, Ghana time) ---------- */
  const DEFAULTS = {
    v: VERSION,
    timezone: 'Africa/Accra',
    sessions: [
      { id: 'afternoon', name: 'Afternoon session', start: '13:00', end: '17:00', days: [1, 2, 3, 4, 5], enabled: true,
        prep: { on: true, min: 5, text: 'Your afternoon trading session begins in 5 minutes. Check economic news, review BTCUSD, EURUSD and XAUUSD, analyse H1 direction, prepare M15 setups and wait for M5 confirmation. Protect your capital. No forced trades.' },
        close: { on: true, min: 5, text: 'Your afternoon session is ending. Record your trades, screenshots, results, mistakes and lessons in AF Trading Journal.' } },
      { id: 'evening', name: 'Evening session', start: '20:30', end: '23:00', days: [1, 2, 3, 4, 5], enabled: true,
        prep: { on: true, min: 5, text: 'Your evening trading session begins in 5 minutes. Check upcoming US economic news, review your charts, assess market structure and prepare for valid setups. Remember your risk management rules.' },
        close: { on: true, min: 5, text: 'Your evening session is ending. Record your performance, close or safely manage positions according to your trading plan, and prepare for the next session.' } },
    ],
    news: { on: true, currencies: ['USD'], impact: ['high'], before: [60, 30, 15], atRelease: true },
    alarm: { sound: 'chime', volume: 80, ringSeconds: 30, snoozeMin: 5, vibrate: true },
    push: 'journal', // which app sends phone notifications: journal | tempofx | both | none
    checklist: [
      'Check today\'s economic news (US high-impact events)',
      'Review BTCUSD, EURUSD and XAUUSD',
      'H1: mark direction and market structure',
      'M15: mark pullback, support/resistance and liquidity',
      'M5: wait for entry confirmation only',
      'Risk per trade, stop loss and take profit planned',
      'Calm and ready. No forced trades',
    ],
  };
  const GENERIC = { days: [1, 2, 3, 4, 5], prep: { on: true, min: 5, text: 'Your trading session begins soon. Check the news, review your charts and wait for valid setups only. Protect your capital.' },
    close: { on: true, min: 5, text: 'Your session is ending. Record your trades, results and lessons in AF Trading Journal.' } };
  const SOUNDS = [['chime', 'Chime'], ['bell', 'Bell'], ['digital', 'Digital alarm'], ['beep', 'Beep'], ['rise', 'Rising tone'], ['soft', 'Soft pulse']];
  const PUSH = [['journal', 'AF Trading Journal'], ['tempofx', 'TEMPOFX'], ['both', 'Both apps'], ['none', 'Off (in-app alarms only)']];
  const IMPACTS = ['high', 'medium', 'low'];
  const KEY_EVENT = /\b(CPI|Consumer Price|Inflation|Non-?Farm|NFP|FOMC|Federal Funds|Fed Chair|Powell|Federal Reserve|Fed\b|Unemployment|Jobless|GDP|PCE)\b/i;

  /* ---------- validation: anything saved goes through here ---------- */
  function normalize(input) {
    const src = input && typeof input === 'object' ? input : {};
    const out = clone(DEFAULTS);
    const err = (m) => { throw Object.assign(new Error(m), { status: 400 }); };
    const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
    const text = (v, d, max = 400) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : d);
    if (src.timezone !== undefined) { if (!validTz(src.timezone)) err('Unknown time zone.'); out.timezone = src.timezone; }
    if (Array.isArray(src.sessions)) {
      if (src.sessions.length > 6) err('At most 6 sessions.');
      out.sessions = src.sessions.map((s, i) => {
        const base = DEFAULTS.sessions.find((x) => x.id === s.id) || GENERIC;
        const id = /^[a-z0-9-]{1,24}$/.test(String(s.id || '')) ? s.id : 'session-' + (i + 1);
        if (!isHM(s.start) || !isHM(s.end)) err('Session times must look like 13:00.');
        if (s.start === s.end) err('A session must end at a different time from when it starts.');
        const days = Array.isArray(s.days) ? [...new Set(s.days.map(Number).filter((d) => d >= 1 && d <= 7))].sort() : base.days;
        const rem = (r, b) => ({ on: r ? r.on !== false : b.on, min: int(r && r.min, 0, 120, b.min), text: text(r && r.text, b.text) });
        return { id, name: text(s.name, 'Session ' + (i + 1), 40), start: s.start, end: s.end, days, enabled: s.enabled !== false, prep: rem(s.prep, base.prep), close: rem(s.close, base.close) };
      });
      if (new Set(out.sessions.map((s) => s.id)).size !== out.sessions.length) err('Two sessions have the same id.');
    }
    if (src.news && typeof src.news === 'object') {
      const n = src.news;
      out.news.on = n.on !== false;
      if (Array.isArray(n.currencies)) out.news.currencies = [...new Set(n.currencies.map((c) => String(c).toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c)))].slice(0, 10);
      if (Array.isArray(n.impact)) out.news.impact = IMPACTS.filter((x) => n.impact.includes(x));
      if (Array.isArray(n.before)) out.news.before = [...new Set(n.before.map(Number).filter((x) => Number.isInteger(x) && x > 0 && x <= 240))].sort((a, b) => b - a).slice(0, 6);
      out.news.atRelease = n.atRelease !== false;
    }
    if (src.alarm && typeof src.alarm === 'object') {
      const a = src.alarm;
      out.alarm = { sound: SOUNDS.some(([k]) => k === a.sound) ? a.sound : DEFAULTS.alarm.sound, volume: int(a.volume, 0, 100, 80),
        ringSeconds: int(a.ringSeconds, 5, 120, 30), snoozeMin: int(a.snoozeMin, 1, 30, 5), vibrate: a.vibrate !== false };
    }
    if (src.push !== undefined) out.push = PUSH.some(([k]) => k === src.push) ? src.push : DEFAULTS.push;
    if (Array.isArray(src.checklist)) out.checklist = src.checklist.map((x) => text(x, '', 120)).filter(Boolean).slice(0, 15);
    return out;
  }

  /* ---------- sessions ---------- */
  // Every session that starts on the local day y-m-d (if that weekday is on), as instants.
  function sessionsOnDay(S, y, m, d) {
    const tz = S.timezone;
    const wd = parts(localToUtc(y, m, d, 12, 0, tz), tz).wd;
    const out = [];
    for (const s of S.sessions) {
      if (!s.enabled || !s.days.includes(wd)) continue;
      const a = hm(s.start), b = hm(s.end);
      const start = localToUtc(y, m, d, a.h, a.mi, tz);
      const endDay = (b.h * 60 + b.mi) <= (a.h * 60 + a.mi) ? addDays(y, m, d, 1) : [y, m, d]; // ends after midnight
      const end = localToUtc(endDay[0], endDay[1], endDay[2], b.h, b.mi, tz);
      out.push({ session: s, day: dayKey(y, m, d), start, end });
    }
    return out.sort((p, q) => p.start - q.start);
  }
  // Sessions whose start falls in [fromMs - 1 day, toMs + 1 day], clipped to those overlapping [fromMs, toMs].
  function sessionsBetween(S, fromMs, toMs) {
    const tz = S.timezone;
    const p = parts(fromMs - DAY, tz);
    let cur = [p.y, p.m, p.d];
    const out = [];
    for (let i = 0; i < 400; i++) {
      const list = sessionsOnDay(S, ...cur);
      for (const x of list) if (x.end > fromMs && x.start < toMs) out.push(x);
      if (localToUtc(...cur, 0, 0, tz) > toMs) break;
      cur = addDays(...cur, 1);
    }
    return out;
  }
  // What the dashboard shows: today's sessions, the one running now, and the next one.
  function status(S, nowMs = Date.now()) {
    const tz = S.timezone;
    const p = parts(nowMs, tz);
    const todayKey = dayKey(p.y, p.m, p.d);
    const around = sessionsBetween(S, nowMs - DAY, nowMs + 8 * DAY);
    const live = around.find((x) => x.start <= nowMs && nowMs < x.end) || null;
    const next = around.find((x) => x.start > nowMs) || null;
    const today = sessionsOnDay(S, p.y, p.m, p.d).map((x) => ({ ...x, state: nowMs >= x.end ? 'done' : nowMs >= x.start ? 'live' : 'upcoming' }));
    const offToday = S.sessions.filter((s) => s.enabled).map((s) => s.name).filter((n) => !today.some((t) => t.session.name === n));
    return { now: nowMs, today, todayKey, live, next, offToday, weekday: p.wd };
  }

  /* ---------- alarms (session reminders and news alerts) ---------- */
  const fmtTime = (ms, tz) => { const p = parts(ms, tz); return `${pad(p.h)}:${pad(p.mi)}`; };
  function sessionAlarms(S, fromMs, toMs) {
    const out = [];
    for (const x of sessionsBetween(S, fromMs - 3 * 3600000, toMs + 3 * 3600000)) {
      const s = x.session;
      if (s.prep.on) {
        const at = x.start - s.prep.min * 60000;
        if (at >= fromMs && at < toMs) out.push({ key: `s:${s.id}:prep:${x.day}`, kind: 'prep', at, sessionId: s.id,
          title: `${s.name} starts at ${fmtTime(x.start, S.timezone)}`, body: s.prep.text });
      }
      if (s.close.on) {
        const at = x.end - s.close.min * 60000;
        if (at >= fromMs && at < toMs) out.push({ key: `s:${s.id}:close:${x.day}`, kind: 'close', at, sessionId: s.id,
          title: `${s.name} ends at ${fmtTime(x.end, S.timezone)}`, body: s.close.text });
      }
    }
    return out;
  }
  const impactRank = { high: 3, medium: 2, low: 1, holiday: 0 };
  function newsMatches(S, ev) { return S.news.currencies.includes(ev.currency) && S.news.impact.includes(ev.impact); }
  const isKey = (ev) => KEY_EVENT.test(ev.title || '');
  function newsAlarms(S, events, fromMs, toMs) {
    if (!S.news.on) return [];
    const out = [];
    for (const ev of events || []) {
      if (!newsMatches(S, ev)) continue;
      const t = new Date(ev.at).getTime();
      if (!Number.isFinite(t)) continue;
      const offsets = [...S.news.before, ...(S.news.atRelease ? [0] : [])];
      for (const min of offsets) {
        const at = t - min * 60000;
        if (at < fromMs || at >= toMs) continue;
        const when = fmtTime(t, S.timezone);
        out.push({ key: `n:${ev.id}:${min}`, kind: 'news', at, eventId: ev.id, minutes: min,
          title: min ? `${ev.currency} ${ev.title} in ${min} min (${when})` : `${ev.currency} ${ev.title} is out now`,
          body: (min ? `${cap(ev.impact)}-impact news at ${when}. Expect fast moves and wider spreads. ` : 'Released now. Wait for the market to settle before any entry. ')
            + [ev.forecast ? `Forecast ${ev.forecast}` : '', ev.previous ? `Previous ${ev.previous}` : ''].filter(Boolean).join(' · ') + ' News alerts never place trades.' });
      }
    }
    return out;
  }
  const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  // Alarms that fell due in (nowMs - lookbackMs, nowMs]: what a server or an open app should ring right now.
  function dueAlarms(S, events, nowMs, lookbackMs) {
    const from = nowMs - lookbackMs + 1, to = nowMs + 1;
    return [...sessionAlarms(S, from, to), ...newsAlarms(S, events, from, to)].sort((a, b) => a.at - b.at);
  }
  function upcomingAlarms(S, events, nowMs, aheadMs) {
    return [...sessionAlarms(S, nowMs, nowMs + aheadMs), ...newsAlarms(S, events, nowMs, nowMs + aheadMs)].sort((a, b) => a.at - b.at);
  }
  function nextNews(S, events, nowMs, onlyMatching = true) {
    return (events || []).filter((e) => new Date(e.at).getTime() > nowMs && (!onlyMatching || newsMatches(S, e)))
      .sort((a, b) => new Date(a.at) - new Date(b.at))[0] || null;
  }

  /* ---------- formatting helpers ---------- */
  function countdown(ms) {
    if (!(ms > 0)) return '0s';
    const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (d) return `${d}d ${h}h ${pad(m)}m`;
    if (h) return `${h}h ${pad(m)}m ${pad(sec)}s`;
    return `${m}m ${pad(sec)}s`;
  }
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  return { VERSION, DEFAULTS, SOUNDS, PUSH, IMPACTS, DAYS, KEY_EVENT, normalize, parts, validTz, localToUtc, sessionsOnDay, sessionsBetween, status,
    sessionAlarms, newsAlarms, newsMatches, isKey, impactRank, dueAlarms, upcomingAlarms, nextNews, countdown, fmtTime, clone };
});
