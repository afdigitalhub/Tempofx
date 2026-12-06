'use strict';
/*
 * Shared trading schedule, Command Center data, schedule alarms and news alerts.
 * AF Trading Journal holds the master copy of the trader's timetable; TEMPOFX reads and edits it with the
 * private link key the trader creates there, so both apps always follow the same times.
 * TEMPOFX's own economic calendar (MetaTrader 5's, with actual figures) is shown here and shared with the journal.
 * Alarms and news alerts are reminders only: nothing in this file can place, change or close a trade.
 */
const SCH = require('../public/schedule.js');
let webpush = null;
try { webpush = require('web-push'); } catch { webpush = null; }

const JOURNAL = (process.env.JOURNAL_URL || 'https://af-trading-journal.onrender.com').replace(/\/$/, '');
const LOOP_MS = Number(process.env.ALARM_LOOP_MS) || 30 * 1000;
const LOOKBACK = 3 * 60 * 1000;
const UI_FRESH = 30 * 1000;               // the app shows a copy at most 30 s old
const BG_FRESH = 6 * 60 * 60 * 1000;      // the background loop refreshes every 6 h, so it never keeps the journal awake
const NEWS_EVERY = 2 * 60 * 60 * 1000;
const IMPACT = ['low', 'low', 'medium', 'high'];
const num = (v) => (v == null ? null : Math.abs(v) >= 1000 ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 }) : String(+Number(v).toFixed(3)));

module.exports = function schedule({ route, db, json, readJson, HttpError, bad, limit, requireUser }) {
  async function journal(key, method, path, body, timeout = 60000) {
    const r = await fetch(JOURNAL + path, { method, headers: { 'X-AFJ-Link': key, 'User-Agent': 'TEMPOFX/1.0', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeout) });
    let data = null;
    try { data = await r.json(); } catch { data = null; }
    if (!r.ok) throw new HttpError(r.status === 401 ? 400 : 502, (data && data.error) || `AF Trading Journal answered ${r.status}.`);
    return data;
  }
  const linkOf = async (userId) => (await db.q('SELECT * FROM schedule_links WHERE user_id = $1', [userId])).rows[0] || null;
  async function store(userId, d) {
    await db.q(`UPDATE schedule_links SET settings = $2, updated_at = $3, updated_by = $4, fetched_at = now(), last_error = NULL WHERE user_id = $1`,
      [userId, JSON.stringify(SCH.normalize(d.settings)), d.updated_at || null, d.updated_by || null]);
  }

  // MT5's calendar as TEMPOFX stores it, in the shared shape.
  async function mt5News(fromMs, toMs, minImp = 1) {
    const r = await db.q(`SELECT id, t, currency, importance, name, actual, forecast, previous FROM econ_events WHERE t >= $1 AND t < $2 AND importance >= $3 ORDER BY t LIMIT 1500`,
      [new Date(fromMs), new Date(toMs), minImp]);
    return r.rows.map((x) => ({ id: String(x.id), at: x.t, currency: x.currency, title: x.name, impact: IMPACT[x.importance] || 'low', actual: num(x.actual), forecast: num(x.forecast), previous: num(x.previous) }));
  }
  async function newsStatus() {
    const s = (await db.q(`SELECT max(e.calendar_synced_at) AS at FROM engine_settings e JOIN trading_accounts a ON a.id = e.account_id JOIN users u ON u.id = a.user_id WHERE u.role IN ('founder','admin')`)).rows[0];
    return s ? s.at : null;
  }
  // Shares MT5's calendar with the journal (it then shows the same events, with actual figures).
  async function shareNews(link) {
    if (link.news_sent_at && Date.now() - new Date(link.news_sent_at).getTime() < NEWS_EVERY) return;
    const now = Date.now();
    const items = await mt5News(now - 2 * 86400000, now + 14 * 86400000, 1);
    if (!items.length) return;
    await journal(link.link_key, 'POST', '/api/link/news', { items, syncedAt: await newsStatus() });
    await db.q('UPDATE schedule_links SET news_sent_at = now() WHERE user_id = $1', [link.user_id]);
  }

  async function current(user, { fresh = UI_FRESH } = {}) {
    const link = await linkOf(user.id);
    if (!link) return { linked: false, settings: SCH.normalize({}), journalUrl: JOURNAL };
    let error = null;
    if (!link.fetched_at || Date.now() - new Date(link.fetched_at).getTime() > fresh) {
      try {
        const d = await journal(link.link_key, 'GET', '/api/link/schedule', null, 20000);
        await store(user.id, d);
        shareNews({ ...link }).catch(() => {});
        return { linked: true, settings: SCH.normalize(d.settings), updated_at: d.updated_at, updated_by: d.updated_by, keyHint: link.key_hint, journalUrl: JOURNAL, fetchedAt: new Date().toISOString() };
      } catch (e) {
        error = e.message;
        await db.q('UPDATE schedule_links SET last_error = $2 WHERE user_id = $1', [user.id, String(error).slice(0, 300)]);
      }
    }
    return { linked: true, settings: SCH.normalize(link.settings || {}), updated_at: link.updated_at, updated_by: link.updated_by, keyHint: link.key_hint, journalUrl: JOURNAL,
      fetchedAt: link.fetched_at, error: error && link.settings ? 'AF Trading Journal is waking up, so this is the last saved copy. Try again in a minute.' : error };
  }

  route('GET', /^\/api\/schedule$/, async (req, res) => {
    const u = await requireUser(req);
    json(res, 200, await current(u));
  });
  route('PUT', /^\/api\/schedule$/, async (req, res) => {
    const u = await requireUser(req);
    limit('sched:' + u.id, 120, 60 * 60 * 1000);
    const link = await linkOf(u.id);
    if (!link) throw bad('Connect AF Trading Journal first, so both apps share one schedule.');
    const b = await readJson(req);
    try { SCH.normalize(b.settings); } catch (e) { throw bad(e.message); }
    const d = await journal(link.link_key, 'PUT', '/api/link/schedule', { settings: b.settings });
    await store(u.id, d);
    await db.q('DELETE FROM schedule_alarm_log WHERE user_id = $1 AND due_at > now()', [u.id]);
    json(res, 200, { linked: true, settings: SCH.normalize(d.settings), updated_at: d.updated_at, updated_by: d.updated_by, keyHint: link.key_hint, journalUrl: JOURNAL });
  });
  route('POST', /^\/api\/schedule\/link$/, async (req, res) => {
    const u = await requireUser(req);
    limit('slink:' + u.id, 10, 60 * 60 * 1000);
    const b = await readJson(req);
    const key = String(b.key || '').trim();
    if (!/^afl_[A-Za-z0-9_-]{20,64}$/.test(key)) throw bad('That is not a link key. In AF Trading Journal open Settings → Schedule & alarms → Create link key, then copy it here.');
    const d = await journal(key, 'GET', '/api/link/schedule', null, 70000);
    await db.q(`INSERT INTO schedule_links (user_id, link_key, key_hint) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET link_key = EXCLUDED.link_key, key_hint = EXCLUDED.key_hint, linked_at = now(), news_sent_at = NULL`,
      [u.id, key, key.slice(-6)]);
    await store(u.id, d);
    shareNews(await linkOf(u.id)).catch(() => {});
    json(res, 200, { linked: true, settings: SCH.normalize(d.settings), updated_at: d.updated_at, updated_by: d.updated_by, keyHint: key.slice(-6), journalUrl: JOURNAL, name: d.name });
  });
  route('DELETE', /^\/api\/schedule\/link$/, async (req, res) => {
    const u = await requireUser(req);
    await db.q('DELETE FROM schedule_links WHERE user_id = $1', [u.id]);
    json(res, 200, { ok: true });
  });
  route('POST', /^\/api\/schedule\/snooze$/, async (req, res) => {
    const u = await requireUser(req);
    limit('snz:' + u.id, 60, 60 * 60 * 1000);
    const b = await readJson(req);
    const min = Math.min(30, Math.max(1, parseInt(b.minutes, 10) || 5));
    const r = await db.q('INSERT INTO schedule_snoozes (user_id, title, body, due_at) VALUES ($1,$2,$3, now() + make_interval(mins => $4)) RETURNING id, due_at',
      [u.id, String(b.title || 'Trading alarm').slice(0, 160), String(b.body || '').slice(0, 600), min]);
    json(res, 201, { id: r.rows[0].id, due_at: r.rows[0].due_at });
  });

  /* ---------- background: schedule alarms and news alerts as phone notifications ---------- */
  const ready = () => !!(webpush && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  async function pushTo(userId, msg) {
    const subs = (await db.q('SELECT * FROM push_subscriptions WHERE user_id = $1', [userId])).rows;
    let sent = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 900, urgency: 'high', topic: msg.tag });
        sent++;
        await db.q('UPDATE push_subscriptions SET last_ok_at = now() WHERE id = $1', [s.id]);
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) await db.q('DELETE FROM push_subscriptions WHERE id = $1', [s.id]);
      }
    }
    return sent;
  }
  const message = (a, S) => ({ title: a.title, body: a.body, tag: String(a.key).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 32), key: a.key, kind: a.kind,
    at: new Date(a.at).toISOString(), sound: S.alarm.sound, volume: S.alarm.volume, ringSeconds: S.alarm.ringSeconds, snoozeMin: S.alarm.snoozeMin, vibrate: S.alarm.vibrate, url: '/#dashboard' });
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const now = Date.now();
      const links = (await db.q(`SELECT l.*, EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = l.user_id) AS has_push FROM schedule_links l`)).rows;
      let news = null;
      for (const l of links) {
        if (!l.fetched_at || now - new Date(l.fetched_at).getTime() > BG_FRESH) {
          journal(l.link_key, 'GET', '/api/link/schedule', null, 70000).then((d) => store(l.user_id, d)).then(() => shareNews(l)).catch(() => {});
        }
        const S = SCH.normalize(l.settings || {});
        if (!l.has_push || !ready() || !['tempofx', 'both'].includes(S.push)) continue;
        if (S.news.on && !news) news = await mt5News(now - 86400000, now + 2 * 86400000, 1);
        for (const a of SCH.dueAlarms(S, news || [], now, LOOKBACK)) {
          const ins = await db.q('INSERT INTO schedule_alarm_log (user_id, alarm_key, due_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING alarm_key', [l.user_id, a.key, new Date(a.at)]);
          if (ins.rowCount) await pushTo(l.user_id, message(a, S));
        }
      }
      const due = (await db.q(`UPDATE schedule_snoozes SET sent_at = now() WHERE sent_at IS NULL AND due_at <= now() AND due_at > now() - interval '15 minutes' RETURNING *`)).rows;
      for (const z of due) {
        const l = await linkOf(z.user_id);
        await pushTo(z.user_id, message({ key: 'z:' + z.id, kind: 'snooze', at: z.due_at, title: '⏰ ' + z.title, body: z.body || '' }, SCH.normalize((l && l.settings) || {})));
      }
      await db.q(`DELETE FROM schedule_snoozes WHERE due_at < now() - interval '1 day'`);
      await db.q(`DELETE FROM schedule_alarm_log WHERE due_at < now() - interval '3 days'`);
    } catch (e) {
      console.error('Schedule alarms:', e.message);
    } finally {
      busy = false;
    }
  }
  return { start() { setInterval(tick, LOOP_MS).unref(); setTimeout(tick, 5000).unref(); }, tick, current };
};
