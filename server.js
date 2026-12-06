'use strict';
/*
 * TEMPOFX server — serves the app and its private JSON API.
 * Node.js (no framework) + PostgreSQL (Neon). Secrets come only from environment variables.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./src/db');
const bridge = require('./src/bridge');
const A = require('./public/analytics.js');
const notifier = require('./src/notify');
const jobs = require('./src/jobs');
const images = require('./src/images');

const PORT = Number(process.env.PORT) || 3000;
const FOUNDER_EMAIL = (process.env.FOUNDER_EMAIL || '').trim().toLowerCase();
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_DAYS = 30;
const COOKIE = 'tfx_session';
const MAX_BODY = 200 * 1024;
const MAX_BRIDGE_BODY = 2 * 1024 * 1024;

/* ---------- small helpers ---------- */
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().slice(0, 64);

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = (msg) => new HttpError(400, msg);

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
}
function verifyPassword(pw, stored) {
  try {
    const [alg, N, r, p, salt, hash] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(hash, 'base64');
    const key = crypto.scryptSync(pw, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p, maxmem: 64 * 1024 * 1024 });
    return crypto.timingSafeEqual(key, expected);
  } catch { return false; }
}
// Used when an email doesn't exist, so login takes the same time either way.
const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString('hex'));

function strongEnough(pw) {
  return typeof pw === 'string' && pw.length >= 8 && pw.length <= 200 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
}
function newReferralCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (const b of crypto.randomBytes(6)) s += abc[b % abc.length];
  return 'TFX' + s;
}

/* ---------- rate limiting (per server instance) ---------- */
const buckets = new Map();
function limit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset < now) { b = { n: 0, reset: now + windowMs }; buckets.set(key, b); }
  b.n += 1;
  if (b.n > max) throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.');
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k); }, 60_000).unref();

/* ---------- request / response ---------- */
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};
function isHttps(req) { return req.headers['x-forwarded-proto'] === 'https'; }
function send(res, status, body, headers = {}) {
  const h = { ...SECURITY_HEADERS, ...headers };
  if (res.req && isHttps(res.req)) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  res.writeHead(status, h);
  res.end(body);
}
function json(res, status, obj, headers = {}) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
}
function readJson(req, maxBody = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const ct = String(req.headers['content-type'] || '');
    if (!ct.startsWith('application/json')) return reject(new HttpError(415, 'Send JSON.'));
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > maxBody) { reject(new HttpError(413, 'That is too large.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); resolve(v && typeof v === 'object' ? v : {}); } catch { reject(bad('Invalid request.')); } });
    req.on('error', reject);
  });
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function sessionCookie(req, token, maxAge) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
}
// Blocks cross-site form posts: a changing request must come from this same site.
function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  let host;
  try { host = new URL(origin).host; } catch { throw new HttpError(403, 'Blocked.'); }
  if (host !== req.headers.host) throw new HttpError(403, 'Blocked.');
}

/* ---------- sessions ---------- */
async function createSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.q(`INSERT INTO sessions (id, user_id, user_agent, expires_at) VALUES ($1, $2, $3, now() + ($4 || ' days')::interval)`,
    [sha256(token), userId, String(req.headers['user-agent'] || '').slice(0, 200), String(SESSION_DAYS)]);
  return sessionCookie(req, token, SESSION_DAYS * 86400);
}
async function currentUser(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token || token.length > 100) return null;
  const { rows } = await db.q(
    `SELECT u.*, s.id AS session_id FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND s.expires_at > now() AND u.status = 'active'`, [sha256(token)]);
  return rows[0] || null;
}
async function requireUser(req) {
  const u = await currentUser(req);
  if (!u) throw new HttpError(401, 'Please sign in.');
  return u;
}
async function requireAdmin(req) {
  const u = await requireUser(req);
  if (u.role !== 'founder') throw new HttpError(403, 'Only the TEMPOFX founder can do that.'); // the admin centre is the founder's alone
  return u;
}
// Verification comes only from the server: the founder/admin role, or verified_at set by the founder. Members cannot set it.
const isVerified = (u) => ['founder', 'admin'].includes(u.role) || !!u.verified_at;
const badgeOf = (u) => (u.role === 'founder' ? 'Founder · Admin' : u.role === 'admin' ? 'Admin' : u.verified_at ? 'Verified member' : '');
const AVATAR_RE = /^\/api\/avatars\/[0-9a-f-]{36}\?v=[0-9a-f]{12}$/;
const photoOf = (u) => (u.photo && (AVATAR_RE.test(u.photo) || PHOTO_RE.test(u.photo)) ? u.photo : '');
const publicUser = (u) => ({
  id: u.id, email: u.email, display_name: u.display_name, username: u.username, role: u.role,
  referral_code: u.referral_code, photo: photoOf(u), created_at: u.created_at, verified: isVerified(u), badge: badgeOf(u),
});
// Names that could be used to pretend to be TEMPOFX staff are kept for verified accounts.
const RESERVED_NAME = /tempo\s*_?\.?\s*fx|founder|admin|official|support|moderator|verified|staff|helpdesk/i;
function checkName(u, value, what) {
  // Names are shown to other people: plain text only, no code or markup characters.
  if (value && /[<>{}`"\\]|javascript:/i.test(value)) throw bad(`Please use only letters, numbers and normal punctuation in your ${what}.`);
  if (value && RESERVED_NAME.test(value) && !(u && isVerified(u))) throw bad(`That ${what} is reserved for official TEMPOFX accounts. Please choose another.`);
}
const logActivity = (userId, action, ip) =>
  db.q('INSERT INTO activity_log (user_id, action, ip) VALUES ($1, $2, $3)', [userId, String(action).slice(0, 160), ip || null]).catch(() => {});

/* ---------- settings validation ---------- */
const NOTIF_KINDS = ['bot', 'open', 'close', 'sl', 'tp', 'nosl', 'dailyLoss', 'dd', 'mt5', 'delay', 'restored', 'report', 'subscription', 'botStart', 'botStop'];
function cleanSettings(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw bad('Invalid settings.');
  const num = (v, min, max, def) => (typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
  const bool = (v, def) => (typeof v === 'boolean' ? v : def);
  const time = (v, def) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : def);
  const s = d.strategy || {}, r = d.risk || {}, n = d.notif || {};
  const notif = {};
  for (const k of NOTIF_KINDS) notif[k] = bool(n[k], true);
  const rp = d.reports || {};
  return {
    theme: d.theme === 'dark' || d.theme === 'light' ? d.theme : null,
    sample: bool(d.sample, false), // example figures before MT5 is connected: off unless the member turns them on
    period: ['today', 'week', 'month', '3m', 'year', 'all'].includes(d.period) ? d.period : 'week',
    notif,
    notifEmail: bool(d.notifEmail, false),
    notifPush: bool(d.notifPush, false),
    reports: { daily: bool(rp.daily, false), weekly: bool(rp.weekly, true), monthly: bool(rp.monthly, true) },
    tz: typeof d.tz === 'string' && d.tz.length <= 64 && A.validTz(d.tz) ? d.tz : 'Africa/Accra',
    strategy: {
      symbol: 'EURUSD', maType: s.maType === 'SMA' ? 'SMA' : 'EMA', ma: num(s.ma, 5, 400, 50), rsi: num(s.rsi, 2, 50, 14), atr: num(s.atr, 2, 50, 14),
      atrMult: num(s.atrMult, 0.5, 5, 1.5), rr: num(s.rr, 1, 5, 2), rsiLow: num(s.rsiLow, 10, 50, 40), rsiHigh: num(s.rsiHigh, 50, 90, 60), closedOnly: true,
    },
    risk: {
      riskPct: num(r.riskPct, 0.1, 0.5, 0.5), maxDaily: num(r.maxDaily, 0.5, 10, 2), maxDD: num(r.maxDD, 1, 30, 8),
      maxSpread: num(r.maxSpread, 0.1, 5, 1.5), onePerSymbol: bool(r.onePerSymbol, true),
      sessStart: time(r.sessStart, '07:00'), sessEnd: time(r.sessEnd, '20:00'),
      // Per-instrument limits: can only be LOWER than the main limits above (applied as the smaller of the two)
      perSymbol: Object.fromEntries(Object.entries(r.perSymbol && typeof r.perSymbol === 'object' ? r.perSymbol : {}).filter(([k, v]) => /^[A-Z0-9]{3,12}$/.test(k) && v && typeof v === 'object').slice(0, 40)
        .map(([k, v]) => [k, { riskPct: num(v.riskPct, 0.05, 0.5, null), maxSpread: num(v.maxSpread, 0.1, 50, null) }]).filter(([, v]) => v.riskPct != null || v.maxSpread != null)),
    },
  };
}

/* ---------- trading accounts ---------- */
const ACCOUNT_FIELDS = `SELECT a.id, a.broker, a.purpose, a.platform, a.account_type, a.login, a.server, a.currency, a.status, a.ownership_verified,
    a.last_sync_at, a.created_at, a.last_error, a.last_error_at, a.bridge_version, a.sync_count,
    (SELECT json_build_object('hint', t.hint, 'created_at', t.created_at, 'last_used_at', t.last_used_at)
       FROM bridge_tokens t WHERE t.account_id = a.id AND t.scope = 'read' AND t.revoked_at IS NULL ORDER BY t.created_at DESC LIMIT 1) AS key,
    (SELECT json_build_object('hint', t.hint, 'created_at', t.created_at, 'last_used_at', t.last_used_at)
       FROM bridge_tokens t WHERE t.account_id = a.id AND t.scope = 'trade' AND t.revoked_at IS NULL ORDER BY t.created_at DESC LIMIT 1) AS trade_key
  FROM trading_accounts a`;
async function ownAccount(user, id) {
  const r = await db.q('SELECT * FROM trading_accounts WHERE id = $1 AND user_id = $2', [id, user.id]);
  if (!r.rowCount) throw new HttpError(404, 'Account not found.');
  return r.rows[0];
}
const syncEvent = (accountId, kind, message) =>
  db.q('INSERT INTO sync_events (account_id, kind, message) VALUES ($1, $2, $3)', [accountId, kind, message ? String(message).slice(0, 300) : null]).catch(() => {});

/* ---------- API routes ---------- */
const routes = [];
const route = (method, pattern, handler) => routes.push({ method, pattern, handler });

route('GET', /^\/api\/health$/, async (req, res) => {
  let ok = false;
  try { await db.q('SELECT 1'); ok = true; } catch { ok = false; }
  json(res, ok ? 200 : 503, { ok, time: new Date().toISOString() });
});

route('POST', /^\/api\/auth\/register$/, async (req, res) => {
  const ip = clientIp(req);
  limit('reg:' + ip, 10, 60 * 60 * 1000);
  const b = await readJson(req);
  const email = String(b.email || '').trim().toLowerCase();
  const name = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const password = b.password;
  const refCode = String(b.ref || '').trim().toUpperCase().slice(0, 16);
  if (!name) throw bad('Please enter your name.');
  if (/[<>{}`"\\]|javascript:/i.test(name)) throw bad('Please use only letters, numbers and normal punctuation in your name.');
  if (!(FOUNDER_EMAIL && String(b.email || '').trim().toLowerCase() === FOUNDER_EMAIL)) checkName(null, name, 'name');
  if (!EMAIL_RE.test(email) || email.length > 254) throw bad('Please enter a valid email address.');
  if (!strongEnough(password)) throw bad('Password needs at least 8 characters, with a letter and a number.');
  const exists = await db.q('SELECT 1 FROM users WHERE email = $1', [email]);
  if (exists.rowCount) throw new HttpError(409, 'An account with this email already exists. Try signing in.');
  let referredBy = null;
  if (refCode) {
    const r = await db.q('SELECT id FROM users WHERE referral_code = $1', [refCode]);
    if (!r.rowCount) throw bad('That referral code was not found. Check it or leave it empty.');
    referredBy = r.rows[0].id;
  }
  const role = FOUNDER_EMAIL && email === FOUNDER_EMAIL ? 'founder' : 'trader';
  const hash = hashPassword(password);
  let user = null;
  for (let i = 0; i < 5 && !user; i++) {
    try {
      const r = await db.q(
        `INSERT INTO users (email, password_hash, display_name, role, referral_code, referred_by, last_seen_at)
         VALUES ($1, $2, $3, $4, $5, $6, now()) RETURNING *`, [email, hash, name, role, newReferralCode(), referredBy]);
      user = r.rows[0];
    } catch (e) {
      if (e.code === '23505' && /referral_code/.test(e.constraint || e.detail || '')) continue;
      if (e.code === '23505') throw new HttpError(409, 'An account with this email already exists. Try signing in.');
      throw e;
    }
  }
  if (!user) throw new Error('Could not create a referral code');
  await db.q('INSERT INTO user_settings (user_id, data) VALUES ($1, $2) ON CONFLICT DO NOTHING', [user.id, JSON.stringify(cleanSettings({}))]);
  logActivity(user.id, 'Created TEMPOFX account', ip);
  const cookie = await createSession(req, res, user.id);
  json(res, 201, { user: publicUser(user) }, { 'Set-Cookie': cookie });
});

route('POST', /^\/api\/auth\/login$/, async (req, res) => {
  const ip = clientIp(req);
  const b = await readJson(req);
  const email = String(b.email || '').trim().toLowerCase();
  limit('login:' + ip, 20, 15 * 60 * 1000);
  limit('login-email:' + email, 8, 15 * 60 * 1000);
  const { rows } = await db.q('SELECT * FROM users WHERE email = $1', [email]);
  const u = rows[0];
  const ok = verifyPassword(String(b.password || ''), u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok) throw new HttpError(401, 'Email or password is incorrect.');
  if (u.status !== 'active') throw new HttpError(403, 'This account is suspended. Contact TEMPOFX support.');
  await db.q('UPDATE users SET last_seen_at = now() WHERE id = $1', [u.id]);
  await db.q('DELETE FROM sessions WHERE user_id = $1 AND expires_at < now()', [u.id]);
  logActivity(u.id, 'Signed in', ip);
  const cookie = await createSession(req, res, u.id);
  json(res, 200, { user: publicUser(u) }, { 'Set-Cookie': cookie });
});

route('POST', /^\/api\/auth\/logout$/, async (req, res) => {
  const token = parseCookies(req)[COOKIE];
  if (token) await db.q('DELETE FROM sessions WHERE id = $1', [sha256(token)]);
  json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
});

route('POST', /^\/api\/auth\/password$/, async (req, res) => {
  const u = await requireUser(req);
  limit('pw:' + u.id, 8, 15 * 60 * 1000);
  const b = await readJson(req);
  if (!verifyPassword(String(b.current || ''), u.password_hash)) throw bad('Your current password is not correct.');
  if (!strongEnough(b.next)) throw bad('New password needs at least 8 characters, with a letter and a number.');
  await db.q('UPDATE users SET password_hash = $1 WHERE id = $2', [hashPassword(b.next), u.id]);
  await db.q('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [u.id, u.session_id]);
  logActivity(u.id, 'Changed password', clientIp(req));
  json(res, 200, { ok: true });
});

route('GET', /^\/api\/me$/, async (req, res) => {
  const u = await requireUser(req);
  db.q(`UPDATE users SET last_seen_at = now() WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '5 minutes')`, [u.id]).catch(() => {});
  const [s, a] = await Promise.all([
    db.q('SELECT data FROM user_settings WHERE user_id = $1', [u.id]),
    db.q(`${ACCOUNT_FIELDS} WHERE a.user_id = $1 ORDER BY a.created_at DESC`, [u.id]),
  ]);
  json(res, 200, { user: publicUser(u), settings: s.rows[0] ? s.rows[0].data : {}, accounts: a.rows,
    caps: { email: notifier.EMAIL_ON, push: notifier.PUSH_ON, vapid: notifier.VAPID_PUBLIC_KEY } });
});

route('PUT', /^\/api\/settings$/, async (req, res) => {
  const u = await requireUser(req);
  limit('set:' + u.id, 120, 60 * 1000);
  const b = await readJson(req);
  const data = cleanSettings(b.data);
  await db.q(`INSERT INTO user_settings (user_id, data, updated_at) VALUES ($1, $2, now())
              ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [u.id, JSON.stringify(data)]);
  const notes = Array.isArray(b.notes) ? b.notes.slice(0, 5) : [];
  for (const n of notes) if (typeof n === 'string' && n.trim()) logActivity(u.id, n.trim(), clientIp(req));
  json(res, 200, { ok: true });
});

route('PUT', /^\/api\/profile$/, async (req, res) => {
  const u = await requireUser(req);
  const b = await readJson(req);
  const sets = [], vals = [], what = [];
  if ('name' in b) {
    const name = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!name) throw bad('Display name cannot be empty.');
    checkName(u, name, 'name');
    vals.push(name); sets.push(`display_name = $${vals.length}`); what.push('name');
  }
  if ('username' in b) {
    const un = String(b.username || '').trim().toLowerCase();
    if (un && !/^[a-z0-9_.]{3,24}$/.test(un)) throw bad('Username: 3–24 letters, numbers, dots or underscores.');
    checkName(u, un, 'username');
    vals.push(un || null); sets.push(`username = $${vals.length}`); what.push('username');
  }
  if ('photo' in b) {
    if (String(b.photo || '')) throw bad('Use the Change photo button to upload a photo.');
    await db.q('DELETE FROM user_photos WHERE user_id = $1', [u.id]);
    vals.push(null); sets.push(`photo = $${vals.length}`); what.push('photo');
  }
  if (!sets.length) throw bad('Nothing to update.');
  vals.push(u.id);
  let r;
  try { r = await db.q(`UPDATE users SET ${sets.join(', ')} WHERE id = $${vals.length} RETURNING *`, vals); }
  catch (e) { if (e.code === '23505') throw new HttpError(409, 'That username is taken. Try another.'); throw e; }
  logActivity(u.id, 'Updated profile ' + what.join(' and '), clientIp(req));
  json(res, 200, { user: publicUser(r.rows[0]) });
});

// Profile photo: the browser sends the resized photo as raw bytes; the server checks it, removes hidden metadata
// (e.g. GPS location) and stores it in the database so it survives restarts, refreshes and new sign-ins.
const PHOTO_MAX = 3 * 1024 * 1024;
function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    const tooBig = () => new HttpError(413, 'That photo is too large. Please choose one under 3 MB.');
    if (Number(req.headers['content-length']) > max) { req.resume(); return reject(tooBig()); } // answer clearly; the rest is discarded
    let size = 0, over = false; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (over) { if (size > max * 4) req.destroy(); return; }
      if (size > max) { over = true; chunks.length = 0; reject(tooBig()); } else chunks.push(c);
    });
    req.on('end', () => { if (!over) resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}
route('POST', /^\/api\/profile\/photo$/, async (req, res) => {
  const u = await requireUser(req);
  limit('photo:' + u.id, 20, 60 * 60 * 1000);
  const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(ct)) throw new HttpError(415, 'Please choose a JPG, PNG or WebP photo.');
  const buf = await readRaw(req, PHOTO_MAX);
  if (!buf.length) throw bad('The photo was empty. Please try again.');
  let img;
  try { img = images.cleanImage(buf, ct); } catch (e) { throw bad(e.message); }
  const hash = sha256(img.data);
  const url = `/api/avatars/${u.id}?v=${hash.slice(0, 12)}`;
  const r = await db.tx(async (c) => {
    await c.query(`INSERT INTO user_photos (user_id, mime, data, sha256, width, height, bytes, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, now())
                   ON CONFLICT (user_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, sha256 = EXCLUDED.sha256, width = EXCLUDED.width, height = EXCLUDED.height, bytes = EXCLUDED.bytes, updated_at = now()`,
      [u.id, img.mime, img.data, hash, img.w, img.h, img.data.length]);
    return c.query('UPDATE users SET photo = $2 WHERE id = $1 RETURNING *', [u.id, url]);
  });
  logActivity(u.id, 'Updated profile photo', clientIp(req));
  json(res, 200, { user: publicUser(r.rows[0]) });
});
route('DELETE', /^\/api\/profile\/photo$/, async (req, res) => {
  const u = await requireUser(req);
  await db.q('DELETE FROM user_photos WHERE user_id = $1', [u.id]);
  const r = await db.q('UPDATE users SET photo = NULL WHERE id = $1 RETURNING *', [u.id]);
  logActivity(u.id, 'Removed profile photo', clientIp(req));
  json(res, 200, { user: publicUser(r.rows[0]) });
});
// Photos are shown only to signed-in members. The address changes whenever the photo changes, so it can be cached.
route('GET', /^\/api\/avatars\/([0-9a-f-]{36})$/, async (req, res, m) => {
  await requireUser(req);
  const r = await db.q('SELECT mime, data, sha256 FROM user_photos WHERE user_id = $1', [m[1]]);
  if (!r.rowCount) throw new HttpError(404, 'No photo.');
  const p = r.rows[0];
  res.writeHead(200, { 'Content-Type': p.mime, 'Content-Length': p.data.length, 'Cache-Control': 'private, max-age=31536000, immutable', ETag: '"' + p.sha256.slice(0, 16) + '"',
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'", 'Content-Disposition': 'inline' });
  res.end(p.data);
});

route('GET', /^\/api\/activity$/, async (req, res) => {
  const u = await requireUser(req);
  const { rows } = await db.q('SELECT action, created_at FROM activity_log WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30', [u.id]);
  json(res, 200, { items: rows });
});

route('POST', /^\/api\/accounts$/, async (req, res) => {
  const u = await requireUser(req);
  const b = await readJson(req);
  if ('password' in b || 'pass' in b) throw bad('TEMPOFX never accepts trading passwords.');
  const type = b.type === 'Real' ? 'Real' : 'Demo';
  const login = String(b.login || '').trim();
  const server = String(b.server || '').trim().slice(0, 60);
  const currency = ['USD', 'USC', 'EUR', 'GBP'].includes(b.currency) ? b.currency : 'USD';
  // Any broker that offers MetaTrader 5: the read-only Bridge reads the account the same way. Exness is the default.
  const broker = String(b.broker || 'Exness').trim().replace(/\s+/g, ' ');
  if (!/^[A-Za-z0-9][A-Za-z0-9 .&()-]{1,39}$/.test(broker)) throw bad('Please enter the broker name (letters and numbers, up to 40 characters).');
  if (b.platform && String(b.platform).toUpperCase() !== 'MT5') throw bad('TEMPOFX connects MetaTrader 5 (MT5) accounts only.');
  if (!/^\d{5,12}$/.test(login)) throw bad('Account number should be 5–12 digits.');
  if (!/^[A-Za-z0-9 ._-]{3,60}$/.test(server)) throw bad('Please enter the server name exactly as MT5 shows it.');
  const count = await db.q('SELECT count(*)::int AS n FROM trading_accounts WHERE user_id = $1', [u.id]);
  if (count.rows[0].n >= 5) throw bad('You can connect up to 5 accounts.');
  let r;
  try {
    r = await db.q(`INSERT INTO trading_accounts (user_id, account_type, login, server, currency, broker) VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id`, [u.id, type, login, server, currency, broker]);
    r = await db.q(`${ACCOUNT_FIELDS} WHERE a.id = $1`, [r.rows[0].id]);
  } catch (e) { if (e.code === '23505') throw new HttpError(409, 'This account is already saved.'); throw e; }
  logActivity(u.id, `Saved ${broker} MT5 ${type} account #${login}`, clientIp(req));
  json(res, 201, { account: r.rows[0] });
});

route('DELETE', /^\/api\/accounts\/([0-9a-f-]{36})$/, async (req, res, m) => {
  const u = await requireUser(req);
  const r = await db.q('DELETE FROM trading_accounts WHERE id = $1 AND user_id = $2 RETURNING login', [m[1], u.id]);
  if (!r.rowCount) throw new HttpError(404, 'Account not found.');
  logActivity(u.id, `Disconnected account #${r.rows[0].login}`, clientIp(req));
  json(res, 200, { ok: true });
});

route('GET', /^\/api\/referrals$/, async (req, res) => {
  const u = await requireUser(req);
  const { rows } = await db.q(
    `SELECT u.display_name, u.created_at, EXISTS (SELECT 1 FROM trading_accounts t WHERE t.user_id = u.id) AS verified
     FROM users u WHERE u.referred_by = $1 ORDER BY u.created_at DESC LIMIT 200`, [u.id]);
  const mask = (n) => { const p = String(n || 'Trader').split(' '); return p[0] + (p[1] ? ' ' + p[1][0] + '.' : ''); };
  json(res, 200, {
    code: u.referral_code, total: rows.length, verified: rows.filter((x) => x.verified).length,
    history: rows.map((x) => ({ name: mask(x.display_name), joined: x.created_at, verified: x.verified })),
  });
});

route('GET', /^\/api\/admin\/overview$/, async (req, res) => {
  const admin = await requireAdmin(req);
  const [c, list, acts, errs] = await Promise.all([
    db.q(`SELECT (SELECT count(*)::int FROM users) AS users,
                 (SELECT count(*)::int FROM users WHERE last_seen_at > now() - interval '7 days') AS active7d,
                 (SELECT count(*)::int FROM trading_accounts) AS accounts,
                 (SELECT count(*)::int FROM trading_accounts WHERE last_sync_at > now() - interval '10 minutes') AS syncing,
                 (SELECT count(*)::int FROM engine_settings WHERE state = 'running') AS bots_running,
                 (SELECT count(*)::int FROM engine_settings e JOIN trading_accounts a ON a.id = e.account_id WHERE a.account_type = 'Real' AND e.live_authorised_at IS NOT NULL AND e.live_withdrawn_at IS NULL) AS live_accounts,
                 (SELECT count(*)::int FROM trading_accounts WHERE account_type = 'Real') AS real_accounts,
                 (SELECT count(DISTINCT p.id)::int FROM community_posts p JOIN community_reports r ON r.post_id = p.id WHERE p.hidden_at IS NULL) AS reported_posts,
                 (SELECT count(*)::int FROM community_posts WHERE hidden_at IS NULL AND created_at > now() - interval '7 days') AS posts7d,
                 (SELECT count(*)::int FROM subscriptions WHERE status = 'active') AS active_plans`),
    db.q('SELECT id, email, display_name, role, status, created_at, last_seen_at, photo, verified_at FROM users ORDER BY created_at DESC LIMIT 50'),
    db.q(`SELECT a.action, a.created_at, u.email FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
          WHERE a.action ~* '^(Created TEMPOFX account|Signed in|Changed password|Suspended|Reactivated)' OR a.user_id = $1
          ORDER BY a.created_at DESC LIMIT 25`, [admin.id]),
    db.q('SELECT path, message, created_at FROM error_log ORDER BY created_at DESC LIMIT 20'),
  ]);
  const [del, jr] = await Promise.all([
    db.q(`SELECT channel, status, count(*)::int AS n FROM deliveries WHERE created_at > now() - interval '7 days' GROUP BY channel, status`),
    db.q('SELECT name, last_run_at, last_ok_at, last_error FROM job_runs ORDER BY name'),
  ]);
  // Founder sees platform health only: no member's trades, alerts, reports or account numbers.
  const mask = (s) => String(s || '').replace(/#\d{3,}/g, '#•••');
  json(res, 200, { ...c.rows[0], db: true, list: list.rows.map((x) => ({ ...x, photo: photoOf(x), verified: isVerified(x), badge: badgeOf(x) })), activity: acts.rows.map((a) => ({ ...a, action: mask(a.action) })), errors: errs.rows,
    deliveries: del.rows, jobs: jr.rows, caps: { email: notifier.EMAIL_ON, push: notifier.PUSH_ON, live: String(process.env.LIVE_TRADING || 'off').toLowerCase() === 'on', payments: billing.PAYMENTS_ON() } });
});

route('POST', /^\/api\/admin\/users\/([0-9a-f-]{36})\/status$/, async (req, res, m) => {
  const admin = await requireAdmin(req);
  const b = await readJson(req);
  const status = b.status === 'suspended' ? 'suspended' : 'active';
  if (m[1] === admin.id) throw bad('You cannot change your own status.');
  const r = await db.q(`UPDATE users SET status = $1 WHERE id = $2 AND role <> 'founder' RETURNING email`, [status, m[1]]);
  if (!r.rowCount) throw new HttpError(404, 'User not found.');
  if (status === 'suspended') await db.q('DELETE FROM sessions WHERE user_id = $1', [m[1]]);
  logActivity(admin.id, `${status === 'suspended' ? 'Suspended' : 'Reactivated'} ${r.rows[0].email}`, clientIp(req));
  json(res, 200, { ok: true });
});

// Only the founder can verify or unverify a member. Founders and admins are verified by their role.
route('POST', /^\/api\/admin\/users\/([0-9a-f-]{36})\/verify$/, async (req, res, m) => {
  const admin = await requireAdmin(req);
  if (admin.role !== 'founder') throw new HttpError(403, 'Only the founder can verify members.');
  const b = await readJson(req);
  const on = b.verified === true;
  const r = await db.q(`UPDATE users SET verified_at = CASE WHEN $2 THEN coalesce(verified_at, now()) ELSE NULL END, verified_by = CASE WHEN $2 THEN $3::uuid ELSE NULL END
                        WHERE id = $1 AND role NOT IN ('founder','admin') RETURNING email`, [m[1], on, admin.id]);
  if (!r.rowCount) throw new HttpError(404, 'Member not found (founders and admins are verified by role).');
  logActivity(admin.id, `${on ? 'Verified' : 'Removed verification from'} ${r.rows[0].email}`, clientIp(req));
  json(res, 200, { ok: true, verified: on });
});

/* ---------- MT5 bridge (Phase 2) ---------- */
// The owner creates a bridge key for one of their saved accounts. Only its SHA-256 is stored.
route('POST', /^\/api\/accounts\/([0-9a-f-]{36})\/key$/, async (req, res, m) => {
  const u = await requireUser(req);
  limit('key:' + u.id, 10, 60 * 60 * 1000);
  const acc = await ownAccount(u, m[1]);
  const key = 'tfxb_' + crypto.randomBytes(24).toString('base64url');
  await db.tx(async (c) => {
    await c.query(`UPDATE bridge_tokens SET revoked_at = now() WHERE account_id = $1 AND scope = 'read' AND revoked_at IS NULL`, [acc.id]);
    await c.query(`INSERT INTO bridge_tokens (account_id, token_hash, hint, scope) VALUES ($1, $2, $3, 'read')`, [acc.id, sha256(key), key.slice(-4)]);
  });
  syncEvent(acc.id, 'key_created', 'New bridge key created; any older key stopped working.');
  logActivity(u.id, `Created a bridge key for account #${acc.login}`, clientIp(req));
  json(res, 201, { key, hint: key.slice(-4) });
});

route('POST', /^\/api\/accounts\/([0-9a-f-]{36})\/key\/revoke$/, async (req, res, m) => {
  const u = await requireUser(req);
  const acc = await ownAccount(u, m[1]);
  const r = await db.q(`UPDATE bridge_tokens SET revoked_at = now() WHERE account_id = $1 AND scope = 'read' AND revoked_at IS NULL`, [acc.id]);
  if (r.rowCount) {
    await db.q(`UPDATE trading_accounts SET status = 'pending_bridge' WHERE id = $1`, [acc.id]);
    syncEvent(acc.id, 'key_revoked', 'Bridge key revoked by the owner.');
    logActivity(u.id, `Revoked the bridge key for account #${acc.login}`, clientIp(req));
  }
  json(res, 200, { ok: true });
});

// Called by the TEMPOFX Bridge Expert Advisor inside MT5. Read-only data in; nothing is ever sent back to trade.
route('POST', /^\/api\/bridge\/sync$/, async (req, res) => {
  const auth = String(req.headers.authorization || '');
  const mk = auth.match(/^Bearer\s+(tfxb_[A-Za-z0-9_-]{20,80})\s*$/);
  if (!mk) throw new HttpError(401, 'Bridge key missing. Paste your key from TEMPOFX into the EA inputs.');
  const hash = sha256(mk[1]);
  limit('bridge:' + hash, 60, 60 * 1000);
  const { rows } = await db.q(
    `SELECT a.*, t.id AS token_id, u.status AS user_status FROM bridge_tokens t
     JOIN trading_accounts a ON a.id = t.account_id JOIN users u ON u.id = a.user_id
     WHERE t.token_hash = $1 AND t.scope = 'read' AND t.revoked_at IS NULL`, [hash]);
  const acc = rows[0];
  if (!acc || acc.user_status !== 'active') throw new HttpError(401, 'Bridge key not recognised. Create a new key in TEMPOFX.');
  let p;
  try { p = bridge.parsePayload(await readJson(req, MAX_BRIDGE_BODY)); }
  catch (e) { if (e instanceof bridge.PayloadError) throw bad(e.message); throw e; }

  // Ownership check: the terminal must be logged into exactly the account this key was made for.
  const reject = async (msg) => {
    await db.q('UPDATE trading_accounts SET last_error = $2, last_error_at = now() WHERE id = $1', [acc.id, msg]);
    if (acc.last_error !== msg) syncEvent(acc.id, 'error', msg);
    throw new HttpError(403, msg);
  };
  if (p.login !== acc.login) await reject(`MT5 is logged into account #${p.login}, but this key belongs to #${acc.login}. Log MT5 into #${acc.login}.`);
  if (p.server.toLowerCase() !== acc.server.toLowerCase()) await reject(`MT5 is on server "${p.server}", but TEMPOFX has "${acc.server}" saved for this account. Fix the server name in TEMPOFX.`);
  if ((p.trade_mode === 'real') !== (acc.account_type === 'Real')) await reject(`This key is for a ${acc.account_type} account, but MT5 reports a ${p.trade_mode === 'real' ? 'Real' : 'Demo'} account.`);

  const wasSilent = !acc.last_sync_at || Date.now() - new Date(acc.last_sync_at).getTime() > 10 * 60 * 1000;
  let cursor = Number(acc.deals_cursor) || 0, prevTickets = [], newDeals = [];
  await db.tx(async (c) => {
    await c.query(`INSERT INTO account_snapshots (account_id, balance, equity, margin, margin_free, margin_level, currency, leverage, company, trade_mode, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
      ON CONFLICT (account_id) DO UPDATE SET balance = EXCLUDED.balance, equity = EXCLUDED.equity, margin = EXCLUDED.margin,
        margin_free = EXCLUDED.margin_free, margin_level = EXCLUDED.margin_level, currency = EXCLUDED.currency, leverage = EXCLUDED.leverage,
        company = EXCLUDED.company, trade_mode = EXCLUDED.trade_mode, updated_at = now()`,
      [acc.id, p.balance, p.equity, p.margin, p.margin_free, p.margin_level, p.currency, p.leverage, p.company, p.trade_mode]);
    prevTickets = (await c.query('SELECT ticket FROM account_positions WHERE account_id = $1', [acc.id])).rows.map((x) => String(x.ticket));
    await c.query('DELETE FROM account_positions WHERE account_id = $1', [acc.id]);
    if (p.positions.length) {
      const P = p.positions, col = (k) => P.map((x) => x[k]);
      await c.query(`INSERT INTO account_positions (account_id, ticket, symbol, side, volume, price_open, sl, tp, price_current, swap, profit, opened_at, magic, comment)
        SELECT $1::uuid, * FROM unnest($2::bigint[], $3::text[], $4::text[], $5::numeric[], $6::numeric[], $7::numeric[], $8::numeric[], $9::numeric[], $10::numeric[], $11::numeric[], $12::timestamptz[], $13::bigint[], $14::text[])
        ON CONFLICT (account_id, ticket) DO NOTHING`,
        [acc.id, col('ticket'), col('symbol'), col('side'), col('volume'), col('price_open'), col('sl'), col('tp'), col('price_current'), col('swap'), col('profit'), col('opened_at'), col('magic'), col('comment')]);
    }
    if (p.orders) {
      await c.query('DELETE FROM account_orders WHERE account_id = $1', [acc.id]);
      if (p.orders.length) {
        const O = p.orders, col = (k) => O.map((x) => x[k]);
        await c.query(`INSERT INTO account_orders (account_id, ticket, symbol, type, volume, price_open, sl, tp, price_current, placed_at, expires_at, magic, comment)
          SELECT $1::uuid, * FROM unnest($2::bigint[], $3::text[], $4::text[], $5::numeric[], $6::numeric[], $7::numeric[], $8::numeric[], $9::numeric[], $10::timestamptz[], $11::timestamptz[], $12::bigint[], $13::text[])
          ON CONFLICT (account_id, ticket) DO NOTHING`,
          [acc.id, col('ticket'), col('symbol'), col('type'), col('volume'), col('price_open'), col('sl'), col('tp'), col('price_current'), col('placed_at'), col('expires_at'), col('magic'), col('comment')]);
      }
      await c.query('UPDATE account_snapshots SET orders_at = now() WHERE account_id = $1', [acc.id]);
    } else {
      // An older Bridge (1.0) does not report pending orders: never show stale ones as if they were current.
      await c.query('DELETE FROM account_orders WHERE account_id = $1', [acc.id]);
      await c.query('UPDATE account_snapshots SET orders_at = NULL WHERE account_id = $1', [acc.id]);
    }
    if (p.deals.length) {
      const L = p.deals, col = (k) => L.map((x) => x[k]);
      await c.query(`INSERT INTO account_deals (account_id, ticket, position_id, order_id, deal_time, deal_type, entry, reason, symbol, volume, price, sl, tp, commission, swap, fee, profit, magic, comment)
        SELECT $1::uuid, * FROM unnest($2::bigint[], $3::bigint[], $4::bigint[], $5::timestamptz[], $6::int[], $7::int[], $8::int[], $9::text[], $10::numeric[], $11::numeric[], $12::numeric[], $13::numeric[], $14::numeric[], $15::numeric[], $16::numeric[], $17::numeric[], $18::bigint[], $19::text[])
        ON CONFLICT (account_id, ticket) DO NOTHING RETURNING ticket, position_id, entry, deal_type, deal_time`,
        [acc.id, col('ticket'), col('position_id'), col('order_id'), col('deal_time'), col('deal_type'), col('entry'), col('reason'), col('symbol'), col('volume'), col('price'), col('sl'), col('tp'), col('commission'), col('swap'), col('fee'), col('profit'), col('magic'), col('comment')]).then((r) => { newDeals = r.rows; });
      cursor = Math.max(cursor, p.lastDealTime);
    }
    await c.query(`UPDATE trading_accounts SET status = 'connected', ownership_verified = true, last_sync_at = now(), last_error = NULL, last_error_at = NULL,
        bridge_version = $2, currency = $3, deals_cursor = GREATEST(deals_cursor, $4), sync_count = sync_count + 1 WHERE id = $1`,
      [acc.id, p.version || null, p.currency, cursor]);
    await c.query('UPDATE bridge_tokens SET last_used_at = now() WHERE id = $1', [acc.token_id]);
    await c.query(`INSERT INTO equity_points (account_id, ts, balance, equity) SELECT $1, now(), $2, $3
      WHERE NOT EXISTS (SELECT 1 FROM equity_points WHERE account_id = $1 AND ts > now() - interval '10 minutes')`, [acc.id, p.balance, p.equity]);
  });
  if (wasSilent) {
    syncEvent(acc.id, acc.last_sync_at ? 'reconnected' : 'connected', `MT5 #${p.login} on ${p.server} synced (${p.positions.length} open, ${p.deals.length} new deals).`);
    if (!acc.last_sync_at) logActivity(acc.user_id, `${acc.broker || 'Exness'} MT5 account #${acc.login} connected and verified`, clientIp(req));
  }
  json(res, 200, { ok: true, cursor, received: { positions: p.positions.length, deals: p.deals.length } });
  afterSync(acc, p, prevTickets, newDeals, wasSilent).catch((e) => {
    console.error('After-sync alerts failed:', e.message);
    db.q('INSERT INTO error_log (path, message) VALUES ($1, $2)', ['after-sync', String(e.message).slice(0, 300)]).catch(() => {});
  });
});

// Turns a sync into alerts. Each alert has a unique key, so repeated syncs of the same event never alert twice.
async function afterSync(acc, p, prevTickets, newDeals, wasSilent) {
  const settings = await notifier.settingsFor(acc.user_id), tz = jobs.tzOf(settings), R = settings.risk || {}, cur = p.currency;
  const first = Number(acc.sync_count) === 0, base = { userId: acc.user_id, accountId: acc.id, settings };
  const m = (v, sign) => jobs.money(v, cur, sign), price = (v) => (v ? (+v).toFixed(+v < 20 ? 5 : +v < 1000 ? 3 : 2) : 'not set');
  if (!first && wasSilent && ['offline', 'delayed'].includes(acc.sync_state)) {
    await notifier.notify({ ...base, kind: 'restored', key: `restored:${acc.id}:${new Date().toISOString().slice(0, 16)}`, severity: 'good', title: 'MT5 sync restored', body: `MT5 #${acc.login} is sending updates again. Figures are live.` });
  }
  await db.q(`UPDATE trading_accounts SET sync_state = 'live' WHERE id = $1`, [acc.id]);
  // Bot orders seen in MT5 history confirm the bot's recorded decisions (or correct them).
  if (newDeals.length) await engine.reconcile(acc.id).catch((e) => console.error('Reconcile failed', e.message));
  const prev = new Set(prevTickets);
  for (const x of p.positions) {
    if (!first && !prev.has(x.ticket)) await notifier.notify({ ...base, kind: 'open', key: `open:${acc.id}:${x.ticket}`, title: `Trade opened: ${x.side} ${x.volume.toFixed(2)} ${x.symbol}`, body: `Entry ${price(x.price_open)} · stop loss ${price(x.sl)} · take profit ${price(x.tp)}.` });
    if (!x.sl) await notifier.notify({ ...base, kind: 'nosl', key: `nosl:${acc.id}:${x.ticket}`, severity: 'warn', title: `No stop loss on ${x.side} ${x.symbol}`, body: `Position ${x.ticket} (${x.volume.toFixed(2)} lot) is open without a stop loss. Your rules require one on every trade. Add it in MT5.` });
  }
  if (!first) {
    const recent = Date.now() - 48 * 3600 * 1000;
    const pids = [...new Set(newDeals.filter((d) => (d.entry === 1 || d.entry === 3) && (d.deal_type === 0 || d.deal_type === 1) && new Date(d.deal_time).getTime() > recent).map((d) => String(d.position_id)))];
    for (const pid of pids) {
      const ds = (await db.q('SELECT * FROM account_deals WHERE account_id = $1 AND position_id = $2', [acc.id, pid])).rows;
      const t = bridge.buildTrades(ds, '').trades[0];
      if (!t) continue;
      const kind = t.res === 'SL' ? 'sl' : t.res === 'TP' ? 'tp' : 'close';
      const title = kind === 'sl' ? `Stop loss reached: ${t.sym} ${m(t.net, true)}` : kind === 'tp' ? `Take profit reached: ${t.sym} ${m(t.net, true)}` : `Trade closed: ${t.sym} ${m(t.net, true)}`;
      await notifier.notify({ ...base, kind, key: `closed:${acc.id}:${pid}`, severity: t.net >= 0 ? 'good' : 'warn', title,
        body: `${t.side} ${t.lot.toFixed(2)} ${t.sym} from ${price(t.entry)} to ${price(t.exit)}. Profit ${m(t.gross, true)}, commission ${m(t.comm)}, swap ${m(t.swap)}, net ${m(t.net, true)}.` });
    }
  }
  // Daily loss: today's change in equity, not counting deposits or withdrawals made today.
  const day = A.periodBounds('daily', new Date(), tz), dk = A.dayKey(new Date(), tz);
  const q1 = (await db.q(`SELECT coalesce(sum(profit + commission + swap + fee) FILTER (WHERE deal_time < $2), 0) AS start_bal,
      coalesce(sum(profit) FILTER (WHERE deal_time >= $2 AND deal_type IN (2,3,6)), 0) AS today_flows,
      coalesce(sum(profit) FILTER (WHERE deal_type IN (2,3,6)), 0) AS flows_total FROM account_deals WHERE account_id = $1`, [acc.id, day.start])).rows[0];
  const startBal = +q1.start_bal, dayResult = p.equity - +q1.today_flows - startBal, maxDaily = R.maxDaily || 2;
  if (startBal > 0 && dayResult <= -(maxDaily / 100) * startBal) {
    await notifier.notify({ ...base, kind: 'dailyLoss', key: `dailyloss:${acc.id}:${dk}`, severity: 'critical', title: 'Daily loss limit reached',
      body: `Today's result is ${m(dayResult, true)} (${((dayResult / startBal) * 100).toFixed(2)}%), past your ${maxDaily}% limit. Stop trading for today.` });
  }
  // Drawdown: equity below its highest point, with deposits and withdrawals moving the high point so they never count as profit or loss.
  const flowsTotal = +q1.flows_total;
  let peak = acc.peak_equity == null ? p.equity : +acc.peak_equity + (flowsTotal - (+acc.flows_total || 0));
  peak = Math.max(peak, p.equity);
  await db.q('UPDATE trading_accounts SET peak_equity = $2, flows_total = $3 WHERE id = $1', [acc.id, peak, flowsTotal]);
  const dd = peak > 0 ? ((peak - p.equity) / peak) * 100 : 0, maxDD = R.maxDD || 8;
  if (dd >= maxDD) {
    await notifier.notify({ ...base, kind: 'dd', key: `dd:${acc.id}:${dk}`, severity: 'critical', title: 'Drawdown limit reached',
      body: `Equity is ${dd.toFixed(2)}% below its high of ${m(peak)}; your limit is ${maxDD}%. Pause and review before trading again.` });
  }
}

// Everything synced for one of the signed-in user's own accounts.
route('GET', /^\/api\/accounts\/([0-9a-f-]{36})\/data$/, async (req, res, m) => {
  const u = await requireUser(req);
  const acc = await ownAccount(u, m[1]);
  const [snap, pos, deals, ev, ord] = await Promise.all([
    db.q('SELECT * FROM account_snapshots WHERE account_id = $1', [acc.id]),
    db.q('SELECT * FROM account_positions WHERE account_id = $1 ORDER BY opened_at DESC', [acc.id]),
    db.q('SELECT * FROM (SELECT * FROM account_deals WHERE account_id = $1 ORDER BY deal_time DESC LIMIT 20000) d ORDER BY deal_time', [acc.id]),
    db.q('SELECT kind, message, created_at FROM sync_events WHERE account_id = $1 ORDER BY created_at DESC LIMIT 20', [acc.id]),
    db.q('SELECT * FROM account_orders WHERE account_id = $1 ORDER BY placed_at DESC', [acc.id]),
  ]);
  const eq = (await db.q(`SELECT ts, balance, equity FROM equity_points WHERE account_id = $1 AND ts > now() - interval '120 days' ORDER BY ts`, [acc.id])).rows;
  const step = Math.max(1, Math.ceil(eq.length / 1500));
  const label = `${acc.broker || 'Exness'} MT5 · ${acc.account_type} #${acc.login}`;
  const accRow = (await db.q(`${ACCOUNT_FIELDS} WHERE a.id = $1`, [acc.id])).rows[0];
  const { trades, flows } = bridge.buildTrades(deals.rows, label);
  const n = (v) => (v == null ? null : Number(v));
  const s = snap.rows[0];
  json(res, 200, {
    snapshot: s ? { balance: n(s.balance), equity: n(s.equity), margin: n(s.margin), margin_free: n(s.margin_free), margin_level: n(s.margin_level),
      currency: s.currency, leverage: s.leverage, company: s.company, trade_mode: s.trade_mode, updated_at: s.updated_at, orders_at: s.orders_at } : null,
    // Pending orders: null when this Bridge version does not report them (update to Bridge 1.1), [] when there are none.
    orders: s && s.orders_at ? ord.rows.map((x) => ({ ticket: String(x.ticket), symbol: x.symbol, type: x.type, volume: n(x.volume), price_open: n(x.price_open), sl: n(x.sl), tp: n(x.tp),
      price_current: n(x.price_current), placed_at: x.placed_at, expires_at: x.expires_at, magic: String(x.magic || 0), comment: x.comment })) : null,
    positions: pos.rows.map((x) => ({ ticket: String(x.ticket), symbol: x.symbol, side: x.side, volume: n(x.volume), price_open: n(x.price_open), sl: n(x.sl), tp: n(x.tp),
      price_current: n(x.price_current), swap: n(x.swap), profit: n(x.profit), opened_at: x.opened_at, magic: String(x.magic || 0), comment: x.comment })),
    trades, flows, events: ev.rows, account: accRow, server_time: new Date().toISOString(),
    equity: eq.filter((x, i) => i % step === 0 || i === eq.length - 1).map((x) => ({ t: x.ts, b: Number(x.balance), e: Number(x.equity) })),
  });
});

/* ---------- notifications (Phase 3) ---------- */
route('GET', /^\/api\/notifications$/, async (req, res) => {
  const u = await requireUser(req);
  const url = new URL(req.url, 'http://x'), before = Number(url.searchParams.get('before')) || null;
  const [items, unread] = await Promise.all([
    db.q(`SELECT id, kind, title, body, severity, data, read_at, created_at FROM notifications WHERE user_id = $1 ${before ? 'AND id < $2' : ''}
          ORDER BY id DESC LIMIT 50`, before ? [u.id, before] : [u.id]),
    db.q('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [u.id]),
  ]);
  json(res, 200, { items: items.rows.map((x) => ({ ...x, id: String(x.id) })), unread: unread.rows[0].n });
});
route('GET', /^\/api\/notifications\/unread$/, async (req, res) => {
  const u = await requireUser(req);
  const r = await db.q('SELECT count(*)::int AS n, max(id) AS last FROM notifications WHERE user_id = $1 AND read_at IS NULL', [u.id]);
  json(res, 200, { unread: r.rows[0].n, last: r.rows[0].last ? String(r.rows[0].last) : null });
});
route('POST', /^\/api\/notifications\/(\d{1,18})\/read$/, async (req, res, m) => {
  const u = await requireUser(req);
  await db.q('UPDATE notifications SET read_at = coalesce(read_at, now()) WHERE id = $1 AND user_id = $2', [m[1], u.id]);
  json(res, 200, { ok: true });
});
route('POST', /^\/api\/notifications\/read-all$/, async (req, res) => {
  const u = await requireUser(req);
  const r = await db.q('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [u.id]);
  json(res, 200, { ok: true, updated: r.rowCount });
});
// Sends a test alert through every channel the user has turned on, to check delivery.
route('POST', /^\/api\/notifications\/test$/, async (req, res) => {
  const u = await requireUser(req);
  limit('ntest:' + u.id, 5, 60 * 60 * 1000);
  const id = await notifier.notify({ userId: u.id, kind: 'test', key: `test:${Date.now()}`, title: 'Test notification', body: 'If you can read this, TEMPOFX alerts reach you on this channel.', severity: 'good', force: true });
  json(res, 200, { ok: true, id: id ? String(id) : null });
});
route('GET', /^\/api\/notifications\/deliveries$/, async (req, res) => {
  const u = await requireUser(req);
  const r = await db.q(`SELECT d.channel, d.status, d.attempts, d.last_error, d.sent_at, d.created_at, n.title FROM deliveries d
    JOIN notifications n ON n.id = d.notification_id WHERE n.user_id = $1 ORDER BY d.id DESC LIMIT 30`, [u.id]);
  json(res, 200, { items: r.rows });
});

/* ---------- browser push ---------- */
route('POST', /^\/api\/push\/subscribe$/, async (req, res) => {
  const u = await requireUser(req);
  if (!notifier.PUSH_ON) throw new HttpError(503, 'Phone notifications are not switched on for TEMPOFX yet.');
  const b = await readJson(req);
  const ep = String(b.endpoint || ''), keys = b.keys || {};
  if (!/^https:\/\/[^\s]{10,800}$/.test(ep) || !/^[A-Za-z0-9_-]{40,200}$/.test(String(keys.p256dh || '')) || !/^[A-Za-z0-9_-]{10,60}$/.test(String(keys.auth || ''))) throw bad('Invalid push subscription.');
  await db.q(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent`,
    [u.id, ep, keys.p256dh, keys.auth, String(req.headers['user-agent'] || '').slice(0, 200)]);
  logActivity(u.id, 'Turned on phone notifications on a device', clientIp(req));
  json(res, 201, { ok: true });
});
route('POST', /^\/api\/push\/unsubscribe$/, async (req, res) => {
  const u = await requireUser(req);
  const b = await readJson(req);
  await db.q('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [u.id, String(b.endpoint || '')]);
  json(res, 200, { ok: true });
});

/* ---------- reports ---------- */
route('GET', /^\/api\/reports$/, async (req, res) => {
  const u = await requireUser(req);
  const r = await db.q(`SELECT id, account_id, period_type, period_start, period_end, tz, created_at,
      data->'net' AS net, data->'trades' AS trades, data->'winRate' AS win_rate, data->'startBalance' AS start_balance, data->'endBalance' AS end_balance, data->>'currency' AS currency
    FROM reports WHERE user_id = $1 ORDER BY period_start DESC, period_type LIMIT 200`, [u.id]);
  json(res, 200, { items: r.rows });
});
const ownReport = async (u, id) => {
  const r = await db.q('SELECT * FROM reports WHERE id = $1 AND user_id = $2', [id, u.id]);
  if (!r.rowCount) throw new HttpError(404, 'Report not found.');
  return r.rows[0];
};
route('GET', /^\/api\/reports\/([0-9a-f-]{36})$/, async (req, res, m) => {
  const u = await requireUser(req);
  const r = await ownReport(u, m[1]);
  json(res, 200, { report: { id: r.id, type: r.period_type, ...r.data } });
});
route('GET', /^\/api\/reports\/([0-9a-f-]{36})\/csv$/, async (req, res, m) => {
  const u = await requireUser(req);
  const r = await ownReport(u, m[1]);
  const name = `TEMPOFX_${r.period_type}_report_${new Date(r.period_start).toISOString().slice(0, 10)}.csv`;
  send(res, 200, A.reportCsv(r.data, r.data.account || ''), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' });
});
// Builds any finished reports that are due right now (also runs automatically every 5 minutes).
route('POST', /^\/api\/reports\/refresh$/, async (req, res) => {
  const u = await requireUser(req);
  limit('rrefresh:' + u.id, 6, 60 * 60 * 1000);
  const made = await jobs.scheduledReports();
  json(res, 200, { ok: true, made });
});

const academy = require('./src/academy')({ route, db, json, readJson, HttpError, bad, limit, requireUser, clientIp });
const billing = require('./src/billing')({ route, db, json, readJson, HttpError, bad, limit, requireUser, logActivity, clientIp, notifier });
const prop = require('./src/prop')({ route, db, json, readJson, HttpError, bad, limit, requireUser, logActivity, clientIp, entitled: billing.entitled });
const signals = require('./src/signals')({ route, db, json, readJson, HttpError, bad, limit, requireUser, notifier, logActivity, clientIp, academy, billing });
const engine = require('./src/engine')({ route, db, json, readJson, HttpError, bad, limit, sha256, requireUser, ownAccount, logActivity, clientIp, notifier, jobs, academy, signals, prop, billing });
require('./src/instruments')({ route, db, json, readJson, bad, HttpError, limit, requireUser, logActivity, clientIp, engine, notifier, jobs });
require('./src/chart')({ route, db, json, readJson, HttpError, bad, limit, sha256, requireUser, logActivity, clientIp });
require('./src/journal')({ route, db, json, readJson, bad, limit, requireUser, primaryAccount: engine.primaryAccount });
require('./src/community')({ route, db, json, readJson, HttpError, bad, limit, requireUser, logActivity, clientIp, isVerified, badgeOf, photoOf, primaryAccount: engine.primaryAccount });
const schedule = require('./src/schedule')({ route, db, json, readJson, HttpError, bad, limit, requireUser });

/* ---------- static files ---------- */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.mq5': 'text/plain; charset=utf-8',
  '.woff': 'font/woff', '.woff2': 'font/woff2',
};
function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 404, 'Not found');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    const ext = path.extname(file);
    const noCache = ext === '.html' || file.endsWith('sw.js') || ext === '.webmanifest';
    send(res, 200, req.method === 'HEAD' ? undefined : buf, {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': noCache ? 'no-cache' : ext === '.woff' || ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      ...(file.endsWith('sw.js') ? { 'Service-Worker-Allowed': '/' } : {}),
      ...(ext === '.mq5' ? { 'Content-Disposition': `attachment; filename="${path.basename(file)}"` } : {}),
    });
  });
}

// TradingView Lightweight Charts (Apache-2.0), served from the installed package so the page needs no outside scripts.
let vendorFile = null;
for (const f of ['lightweight-charts.standalone.production.js', 'lightweight-charts.standalone.production.mjs']) {
  const full = path.join(__dirname, 'node_modules', 'lightweight-charts', 'dist', f);
  if (!vendorFile && f.endsWith('.js') && fs.existsSync(full)) vendorFile = full;
}
function serveVendor(req, res) {
  if (!vendorFile) return send(res, 404, '/* chart library not installed */', { 'Content-Type': 'text/javascript' });
  fs.readFile(vendorFile, (err, buf) => (err ? send(res, 404, '') : send(res, 200, buf, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=86400' })));
}

/* ---------- server ---------- */
const server = http.createServer(async (req, res) => {
  res.req = req;
  if (process.env.JOBS !== 'off') jobs.maybeTick();
  const url = new URL(req.url, 'http://local');
  const p = url.pathname;
  // Render terminates HTTPS; send plain-HTTP visitors to HTTPS.
  if (req.headers['x-forwarded-proto'] === 'http') return send(res, 301, '', { Location: `https://${req.headers.host}${req.url}` });
  if (p === '/vendor/lightweight-charts.js') return serveVendor(req, res);
  if (!p.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return serveStatic(req, res, p);
  }
  try {
    if (req.method !== 'GET') checkOrigin(req);
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = p.match(r.pattern);
      if (m) return await r.handler(req, res, m);
    }
    throw new HttpError(404, 'Not found.');
  } catch (e) {
    if (e instanceof HttpError) return json(res, e.status, { error: e.message });
    console.error('API error', p, e && e.message);
    db.q('INSERT INTO error_log (path, message) VALUES ($1, $2)', [p.slice(0, 120), String((e && e.message) || e).slice(0, 300)]).catch(() => {});
    return json(res, 500, { error: 'Something went wrong on our side. Please try again.' });
  }
});

db.migrate()
  .then(() => server.listen(PORT, () => {
    console.log(`TEMPOFX running on port ${PORT} · email ${notifier.EMAIL_ON ? 'on' : 'off'} · push ${notifier.PUSH_ON ? 'on' : 'off'} · charts ${vendorFile ? 'on' : 'missing'}`);
    if (process.env.JOBS !== 'off') { setTimeout(jobs.maybeTick, 20 * 1000).unref(); setInterval(jobs.maybeTick, 5 * 60 * 1000).unref(); }
    if (process.env.JOBS !== 'off') schedule.start();
    if (process.env.JOBS !== 'off') require('./src/research')({ db }); // private strategy research (operator-only, no API)
  }))
  .catch((e) => { console.error('Startup failed:', e.message); process.exit(1); });

module.exports = { cleanSettings, hashPassword, verifyPassword, strongEnough };
