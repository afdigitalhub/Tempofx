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

const PORT = Number(process.env.PORT) || 3000;
const FOUNDER_EMAIL = (process.env.FOUNDER_EMAIL || '').trim().toLowerCase();
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_DAYS = 30;
const COOKIE = 'tfx_session';
const MAX_BODY = 200 * 1024;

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
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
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
function readJson(req) {
  return new Promise((resolve, reject) => {
    const ct = String(req.headers['content-type'] || '');
    if (!ct.startsWith('application/json')) return reject(new HttpError(415, 'Send JSON.'));
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new HttpError(413, 'That is too large.')); req.destroy(); } else chunks.push(c); });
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
  if (!['founder', 'admin'].includes(u.role)) throw new HttpError(403, 'Only administrators can do that.');
  return u;
}
const publicUser = (u) => ({
  id: u.id, email: u.email, display_name: u.display_name, username: u.username, role: u.role,
  referral_code: u.referral_code, photo: u.photo || '', created_at: u.created_at,
});
const logActivity = (userId, action, ip) =>
  db.q('INSERT INTO activity_log (user_id, action, ip) VALUES ($1, $2, $3)', [userId, String(action).slice(0, 160), ip || null]).catch(() => {});

/* ---------- settings validation ---------- */
function cleanSettings(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw bad('Invalid settings.');
  const num = (v, min, max, def) => (typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
  const bool = (v, def) => (typeof v === 'boolean' ? v : def);
  const time = (v, def) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : def);
  const s = d.strategy || {}, r = d.risk || {}, n = d.notif || {};
  const notif = {};
  for (const k of ['botStart', 'botStop', 'open', 'close', 'sl', 'tp', 'daily', 'risk', 'mt5', 'sync']) notif[k] = bool(n[k], true);
  return {
    theme: d.theme === 'dark' || d.theme === 'light' ? d.theme : null,
    demo: bool(d.demo, true),
    period: ['today', 'week', 'month', '3m', 'year', 'all'].includes(d.period) ? d.period : 'week',
    notif,
    strategy: {
      symbol: 'EURUSD', ma: num(s.ma, 5, 400, 50), rsi: num(s.rsi, 2, 50, 14), atr: num(s.atr, 2, 50, 14),
      atrMult: num(s.atrMult, 0.5, 5, 1.5), rr: num(s.rr, 1, 5, 2), rsiLow: num(s.rsiLow, 10, 50, 40), rsiHigh: num(s.rsiHigh, 50, 90, 60), closedOnly: true,
    },
    risk: {
      riskPct: num(r.riskPct, 0.1, 0.5, 0.5), maxDaily: num(r.maxDaily, 0.5, 10, 2), maxDD: num(r.maxDD, 1, 30, 8),
      maxSpread: num(r.maxSpread, 0.1, 5, 1.5), onePerSymbol: bool(r.onePerSymbol, true),
      sessStart: time(r.sessStart, '07:00'), sessEnd: time(r.sessEnd, '20:00'),
    },
  };
}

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
    db.q(`SELECT id, broker, platform, account_type, login, server, currency, status, ownership_verified, last_sync_at, created_at
          FROM trading_accounts WHERE user_id = $1 ORDER BY created_at DESC`, [u.id]),
  ]);
  json(res, 200, { user: publicUser(u), settings: s.rows[0] ? s.rows[0].data : {}, accounts: a.rows });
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
    vals.push(name); sets.push(`display_name = $${vals.length}`); what.push('name');
  }
  if ('username' in b) {
    const un = String(b.username || '').trim().toLowerCase();
    if (un && !/^[a-z0-9_.]{3,24}$/.test(un)) throw bad('Username: 3–24 letters, numbers, dots or underscores.');
    vals.push(un || null); sets.push(`username = $${vals.length}`); what.push('username');
  }
  if ('photo' in b) {
    const p = String(b.photo || '');
    if (p && (!PHOTO_RE.test(p) || p.length > 120000)) throw bad('Please choose a smaller JPG or PNG photo.');
    vals.push(p || null); sets.push(`photo = $${vals.length}`); what.push('photo');
  }
  if (!sets.length) throw bad('Nothing to update.');
  vals.push(u.id);
  let r;
  try { r = await db.q(`UPDATE users SET ${sets.join(', ')} WHERE id = $${vals.length} RETURNING *`, vals); }
  catch (e) { if (e.code === '23505') throw new HttpError(409, 'That username is taken. Try another.'); throw e; }
  logActivity(u.id, 'Updated profile ' + what.join(' and '), clientIp(req));
  json(res, 200, { user: publicUser(r.rows[0]) });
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
  if (!/^\d{5,12}$/.test(login)) throw bad('Account number should be 5–12 digits.');
  if (!/^[A-Za-z0-9 ._-]{3,60}$/.test(server)) throw bad('Please enter the server name exactly as MT5 shows it.');
  const count = await db.q('SELECT count(*)::int AS n FROM trading_accounts WHERE user_id = $1', [u.id]);
  if (count.rows[0].n >= 5) throw bad('You can connect up to 5 accounts.');
  let r;
  try {
    r = await db.q(`INSERT INTO trading_accounts (user_id, account_type, login, server, currency) VALUES ($1, $2, $3, $4, $5)
      RETURNING id, broker, platform, account_type, login, server, currency, status, ownership_verified, last_sync_at, created_at`, [u.id, type, login, server, currency]);
  } catch (e) { if (e.code === '23505') throw new HttpError(409, 'This account is already saved.'); throw e; }
  logActivity(u.id, `Saved Exness MT5 ${type} account #${login}`, clientIp(req));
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
  await requireAdmin(req);
  const [c, list, acts, errs] = await Promise.all([
    db.q(`SELECT (SELECT count(*)::int FROM users) AS users,
                 (SELECT count(*)::int FROM users WHERE last_seen_at > now() - interval '7 days') AS active7d,
                 (SELECT count(*)::int FROM trading_accounts) AS accounts`),
    db.q('SELECT id, email, display_name, role, status, created_at, last_seen_at FROM users ORDER BY created_at DESC LIMIT 50'),
    db.q(`SELECT a.action, a.created_at, u.email FROM activity_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.created_at DESC LIMIT 25`),
    db.q('SELECT path, message, created_at FROM error_log ORDER BY created_at DESC LIMIT 20'),
  ]);
  json(res, 200, { ...c.rows[0], db: true, list: list.rows, activity: acts.rows, errors: errs.rows });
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

/* ---------- static files ---------- */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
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
      'Cache-Control': noCache ? 'no-cache' : 'public, max-age=3600',
      ...(file.endsWith('sw.js') ? { 'Service-Worker-Allowed': '/' } : {}),
    });
  });
}

/* ---------- server ---------- */
const server = http.createServer(async (req, res) => {
  res.req = req;
  const url = new URL(req.url, 'http://local');
  const p = url.pathname;
  // Render terminates HTTPS; send plain-HTTP visitors to HTTPS.
  if (req.headers['x-forwarded-proto'] === 'http') return send(res, 301, '', { Location: `https://${req.headers.host}${req.url}` });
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
  .then(() => server.listen(PORT, () => console.log(`TEMPOFX running on port ${PORT}`)))
  .catch((e) => { console.error('Startup failed:', e.message); process.exit(1); });

module.exports = { cleanSettings, hashPassword, verifyPassword, strongEnough };
