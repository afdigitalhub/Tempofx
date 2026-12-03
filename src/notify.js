'use strict';
// Notifications: in-app always; email (Resend) and browser push (Web Push) only when configured and chosen by the user.
// Every alert has an event key, so the same event can never create two alerts.
const db = require('./db');

let webpush = null;
try { webpush = require('web-push'); } catch { webpush = null; }

const EMAIL_ON = !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
const PUSH_ON = !!(webpush && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
if (PUSH_ON) {
  try { webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:support@tempofx.app', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY); }
  catch (e) { console.error('Push setup failed:', e.message); }
}
const PUBLIC_URL = (process.env.PUBLIC_URL || 'https://tempofx.onrender.com').replace(/\/$/, '');
const MAX_ATTEMPTS = 5;

async function settingsFor(userId) {
  const r = await db.q('SELECT data FROM user_settings WHERE user_id = $1', [userId]);
  return (r.rows[0] && r.rows[0].data) || {};
}

// Creates an alert once per (user, eventKey). Returns the new id, or null when it already existed or the user turned that kind off.
async function notify({ userId, accountId = null, kind, key, title, body = '', severity = 'info', data = null, settings = null, force = false }) {
  const s = settings || (await settingsFor(userId));
  if (!force && s.notif && s.notif[kind] === false) return null;
  const r = await db.q(
    `INSERT INTO notifications (user_id, account_id, kind, event_key, title, body, severity, data)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (user_id, event_key) DO NOTHING RETURNING id`,
    [userId, accountId, kind, String(key).slice(0, 200), String(title).slice(0, 160), String(body || '').slice(0, 600), severity, data ? JSON.stringify(data) : null]);
  if (!r.rowCount) return null;
  const id = r.rows[0].id;
  if (EMAIL_ON && s.notifEmail === true) await db.q(`INSERT INTO deliveries (notification_id, channel) VALUES ($1, 'email') ON CONFLICT DO NOTHING`, [id]);
  if (PUSH_ON && s.notifPush === true) {
    const subs = await db.q('SELECT 1 FROM push_subscriptions WHERE user_id = $1 LIMIT 1', [userId]);
    if (subs.rowCount) await db.q(`INSERT INTO deliveries (notification_id, channel) VALUES ($1, 'push') ON CONFLICT DO NOTHING`, [id]);
  }
  processDeliveries().catch((e) => console.error('Delivery run failed:', e.message));
  return id;
}

const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function sendEmail(to, n) {
  const link = PUBLIC_URL + '/#notifications';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM, to: [to], subject: `TEMPOFX: ${n.title}`,
      text: `${n.title}\n\n${n.body || ''}\n\nOpen TEMPOFX: ${link}\n\nYou can change which alerts you receive in Profile & preferences.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px"><h2 style="color:#003912;margin:0 0 8px">${esc(n.title)}</h2><p style="color:#222325;font-size:15px;line-height:1.5">${esc(n.body)}</p><p><a href="${link}" style="background:#1DBF73;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Open TEMPOFX</a></p><p style="color:#666;font-size:12px">You can change which alerts you receive in Profile &amp; preferences. TEMPOFX never asks for your broker password.</p></div>`,
    }),
  });
  if (!res.ok) throw new Error(`Email service answered ${res.status}: ${(await res.text()).slice(0, 160)}`);
}

async function sendPush(userId, n) {
  const subs = (await db.q('SELECT * FROM push_subscriptions WHERE user_id = $1', [userId])).rows;
  if (!subs.length) throw new Error('No device has push turned on.');
  const payload = JSON.stringify({ title: n.title, body: n.body || '', url: '/#notifications', tag: n.kind });
  let ok = 0, lastErr = '';
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600 });
      ok++;
      await db.q('UPDATE push_subscriptions SET last_ok_at = now() WHERE id = $1', [s.id]);
    } catch (e) {
      lastErr = `Push service answered ${e.statusCode || ''} ${e.message || ''}`.trim();
      if (e.statusCode === 404 || e.statusCode === 410) await db.q('DELETE FROM push_subscriptions WHERE id = $1', [s.id]);
    }
  }
  if (!ok) throw new Error(lastErr || 'Push failed.');
}

let running = false;
// Sends due email/push deliveries. Failures are retried after 5, 10, 20, 40 minutes, then marked failed.
async function processDeliveries() {
  if (running) return;
  running = true;
  try {
    const { rows } = await db.q(
      `SELECT d.id, d.channel, d.attempts, n.user_id, n.title, n.body, n.kind, u.email
       FROM deliveries d JOIN notifications n ON n.id = d.notification_id JOIN users u ON u.id = n.user_id
       WHERE d.status = 'pending' AND d.next_attempt_at <= now() ORDER BY d.id LIMIT 25`);
    for (const d of rows) {
      try {
        if (d.channel === 'email') { if (!EMAIL_ON) throw new Error('Email is not configured.'); await sendEmail(d.email, d); }
        else { if (!PUSH_ON) throw new Error('Push is not configured.'); await sendPush(d.user_id, d); }
        await db.q(`UPDATE deliveries SET status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = NULL WHERE id = $1`, [d.id]);
      } catch (e) {
        const attempts = d.attempts + 1;
        await db.q(`UPDATE deliveries SET attempts = $2, last_error = $3, status = $4,
                    next_attempt_at = now() + ($5 || ' minutes')::interval WHERE id = $1`,
          [d.id, attempts, String(e.message).slice(0, 300), attempts >= MAX_ATTEMPTS ? 'failed' : 'pending', String(5 * 2 ** (attempts - 1))]);
      }
    }
  } finally {
    running = false;
  }
}

module.exports = { notify, processDeliveries, settingsFor, EMAIL_ON, PUSH_ON, VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || '' };
