'use strict';
/*
 * Stage 5: subscriptions with Paystack. PAYMENTS STAY OFF until the founder switches them on in the server environment
 * (PAYMENTS=on and PAYSTACK_SECRET_KEY set by the founder; the key is never sent to the browser or stored in GitHub).
 * While payments are off, nobody can be charged, and every member keeps full access (founding phase), unless the founder
 * also sets SUBSCRIPTIONS_ENFORCE=on.
 * A payment counts only after TEMPOFX's server verifies it with Paystack's API (amount, currency and reference must match);
 * a webhook is accepted only with a valid Paystack signature.
 */
const crypto = require('crypto');
const PERIOD_DAYS = { month: 30, year: 365 };
const GRACE_DAYS = 3;

module.exports = function register(ctx) {
  const { route, db, json, readJson, bad, HttpError, limit, requireUser, logActivity, clientIp, notifier } = ctx;
  const PAYMENTS_ON = () => String(process.env.PAYMENTS || 'off').toLowerCase() === 'on' && !!process.env.PAYSTACK_SECRET_KEY;
  const ENFORCE = () => String(process.env.SUBSCRIPTIONS_ENFORCE || 'off').toLowerCase() === 'on';
  const API = () => (process.env.PAYSTACK_API || 'https://api.paystack.co').replace(/\/$/, '');
  const isAdmin = (u) => ['founder', 'admin'].includes(u.role);
  const n = (v) => (v == null ? null : Number(v));

  async function current(userId) {
    return (await db.q(`SELECT s.*, p.name AS plan_name, p.features FROM subscriptions s JOIN plans p ON p.id = s.plan_id
      WHERE s.user_id = $1 AND s.status IN ('active','past_due') ORDER BY s.current_end DESC NULLS LAST LIMIT 1`, [userId])).rows[0] || null;
  }
  // Access control: which features a member may use.
  async function entitled(u, feature) {
    if (!u) return false;
    if (isAdmin(u) || !ENFORCE()) return true;
    const s = await current(u.id);
    const feats = s ? s.features : (await db.q(`SELECT features FROM plans WHERE id = 'free'`)).rows[0]?.features || [];
    return Array.isArray(feats) && feats.includes(feature);
  }

  async function paystack(path, method = 'GET', body) {
    const r = await fetch(API() + path, { method, headers: { Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || j.status !== true) throw new HttpError(502, 'Paystack did not accept the request' + (j && j.message ? `: ${j.message}` : '.'));
    return j.data;
  }

  // Server-side verification; activates or renews the subscription exactly once per reference.
  async function verify(reference) {
    const p = (await db.q('SELECT * FROM payments WHERE reference = $1', [reference])).rows[0];
    if (!p) throw new HttpError(404, 'Payment not found.');
    if (p.status === 'success') return p;
    const d = await paystack('/transaction/verify/' + encodeURIComponent(reference));
    const ok = d.status === 'success' && Number(d.amount) === Math.round(Number(p.amount) * 100) && String(d.currency).toUpperCase() === p.currency && d.reference === reference;
    const status = ok ? 'success' : d.status === 'abandoned' ? 'abandoned' : 'failed';
    const upd = await db.q(`UPDATE payments SET status = $2, verified_at = now(), raw = $3 WHERE id = $1 AND status <> 'success' RETURNING *`, [p.id, status, JSON.stringify({ status: d.status, amount: d.amount, currency: d.currency, channel: d.channel, paid_at: d.paid_at, gateway_response: d.gateway_response })]);
    if (ok && upd.rowCount && p.subscription_id) {
      const s = (await db.q('SELECT * FROM subscriptions WHERE id = $1', [p.subscription_id])).rows[0];
      const from = s.current_end && new Date(s.current_end) > new Date() ? new Date(s.current_end) : new Date();
      const to = new Date(from.getTime() + PERIOD_DAYS[s.period] * 86400000);
      await db.q(`UPDATE subscriptions SET status = 'active', current_start = coalesce(current_start, now()), current_end = $2, cancel_at_end = false, updated_at = now() WHERE id = $1`, [s.id, to]);
      await db.q(`UPDATE subscriptions SET status = 'cancelled', updated_at = now() WHERE user_id = $1 AND id <> $2 AND status IN ('active','past_due')`, [s.user_id, s.id]); // replaced by the new plan
      await notifier.notify({ userId: p.user_id, kind: 'account', key: `pay:${p.reference}`, severity: 'good', title: 'Payment received',
        body: `Your TEMPOFX subscription is active until ${to.toISOString().slice(0, 10)}. Reference ${p.reference}.` }).catch(() => {});
    } else if (!ok && upd.rowCount) {
      await notifier.notify({ userId: p.user_id, kind: 'account', key: `payfail:${p.reference}`, severity: 'warn', title: 'Payment not completed',
        body: `Paystack reported "${d.gateway_response || d.status}". You were not charged for reference ${p.reference}.` }).catch(() => {});
    }
    return (await db.q('SELECT * FROM payments WHERE id = $1', [p.id])).rows[0];
  }

  // Renewals and expiry: past the end date a subscription becomes past_due, then expired after a short grace period.
  async function sweep() {
    const a = await db.q(`UPDATE subscriptions SET status = CASE WHEN cancel_at_end THEN 'cancelled' ELSE 'past_due' END, updated_at = now()
      WHERE status = 'active' AND period <> 'grant' AND current_end < now() RETURNING user_id, status`);
    const b = await db.q(`UPDATE subscriptions SET status = 'expired', updated_at = now() WHERE status = 'past_due' AND current_end < now() - make_interval(days => $1) RETURNING user_id`, [GRACE_DAYS]);
    const g = await db.q(`UPDATE subscriptions SET status = 'expired', updated_at = now() WHERE status = 'active' AND period = 'grant' AND current_end < now() RETURNING user_id`);
    for (const r of a.rows) if (r.status === 'past_due') await notifier.notify({ userId: r.user_id, kind: 'account', key: `due:${r.user_id}:${new Date().toISOString().slice(0, 10)}`, severity: 'warn', title: 'Subscription renewal due', body: `Renew within ${GRACE_DAYS} days to keep your plan's features.` }).catch(() => {});
    return { pastDueOrCancelled: a.rowCount, expired: b.rowCount + g.rowCount };
  }
  if (process.env.JOBS !== 'off') setInterval(() => sweep().catch((e) => console.error('billing sweep', e.message)), 60 * 60000).unref();

  const planOut = (p) => ({ id: p.id, name: p.name, description: p.description, features: p.features, priceMonth: n(p.price_month), priceYear: n(p.price_year), currency: p.currency, active: p.active });

  route('GET', /^\/api\/billing$/, async (req, res) => {
    const u = await requireUser(req);
    const plans = (await db.q('SELECT * FROM plans WHERE active ORDER BY sort')).rows.map(planOut);
    const s = await current(u.id);
    const pays = (await db.q('SELECT reference, amount, currency, status, created_at, verified_at FROM payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [u.id])).rows;
    // Mobile Money number where members pay the founder directly (set MOMO_NUMBER in the server environment).
    const momo = /^\+?\d[\d ]{8,15}$/.test(String(process.env.MOMO_NUMBER || '').trim()) ? String(process.env.MOMO_NUMBER).trim() : null;
    json(res, 200, { paymentsOn: PAYMENTS_ON(), enforced: ENFORCE(), momo, plans,
      access: s ? { plan: s.plan_id, planName: s.plan_name, status: s.status, period: s.period, end: s.current_end, cancelAtEnd: s.cancel_at_end, features: s.features } : { plan: ENFORCE() ? 'free' : 'founding', planName: ENFORCE() ? 'Free' : 'Founding member · all features', status: 'active' },
      payments: pays.map((p) => ({ reference: p.reference, amount: n(p.amount), currency: p.currency, status: p.status, at: p.created_at, verifiedAt: p.verified_at })) });
  });

  route('POST', /^\/api\/billing\/checkout$/, async (req, res) => {
    const u = await requireUser(req);
    limit('pay:' + u.id, 10, 60 * 60000);
    if (!PAYMENTS_ON()) throw bad('Payments are not switched on yet. Every feature is available while TEMPOFX is in its founding phase.');
    const b = await readJson(req);
    const plan = (await db.q('SELECT * FROM plans WHERE id = $1 AND active', [String(b.plan || '')])).rows[0];
    if (!plan || plan.id === 'free') throw bad('Choose a paid plan.');
    const period = b.period === 'year' ? 'year' : 'month', price = n(period === 'year' ? plan.price_year : plan.price_month);
    if (!(price > 0)) throw bad('This plan has no price for that period yet.');
    // Same plan and period again = a renewal of the current subscription; a different plan = a new one that replaces it once paid.
    const cur = await current(u.id);
    const sub = cur && cur.plan_id === plan.id && cur.period === period ? { id: cur.id }
      : (await db.q(`INSERT INTO subscriptions (user_id, plan_id, period, status, provider) VALUES ($1, $2, $3, 'pending', 'paystack') RETURNING id`, [u.id, plan.id, period])).rows[0];
    const reference = 'TFX-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    await db.q(`INSERT INTO payments (user_id, subscription_id, reference, amount, currency, status) VALUES ($1, $2, $3, $4, $5, 'initialized')`, [u.id, sub.id, reference, price, plan.currency]);
    const host = `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host}`;
    const d = await paystack('/transaction/initialize', 'POST', { email: u.email, amount: Math.round(price * 100), currency: plan.currency, reference, callback_url: `${host}/#subscription?ref=${reference}`,
      metadata: { user_id: u.id, plan: plan.id, period, custom_fields: [{ display_name: 'Plan', variable_name: 'plan', value: `${plan.name} (${period})` }] } });
    logActivity(u.id, `Started a ${plan.name} (${period}) payment ${reference}`, clientIp(req));
    json(res, 200, { reference, url: d.authorization_url });
  });

  route('GET', /^\/api\/billing\/verify$/, async (req, res) => {
    const u = await requireUser(req);
    limit('payv:' + u.id, 30, 60 * 60000);
    if (!PAYMENTS_ON()) throw bad('Payments are not switched on.');
    const ref = String(new URL(req.url, 'http://x').searchParams.get('reference') || '');
    const p = (await db.q('SELECT user_id FROM payments WHERE reference = $1', [ref])).rows[0];
    if (!p || p.user_id !== u.id) throw new HttpError(404, 'Payment not found.');
    const v = await verify(ref);
    json(res, 200, { status: v.status });
  });

  route('POST', /^\/api\/billing\/cancel$/, async (req, res) => {
    const u = await requireUser(req);
    const s = await current(u.id);
    if (!s || s.period === 'grant') throw bad('There is no paid subscription to cancel.');
    await db.q('UPDATE subscriptions SET cancel_at_end = true, updated_at = now() WHERE id = $1', [s.id]);
    logActivity(u.id, `Cancelled the ${s.plan_name} subscription (access until ${new Date(s.current_end).toISOString().slice(0, 10)})`, clientIp(req));
    json(res, 200, { ok: true, until: s.current_end });
  });

  // Paystack webhook: only with a valid HMAC-SHA512 signature, and the payment is still verified through the API.
  route('POST', /^\/api\/paystack\/webhook$/, async (req, res) => {
    const raw = await new Promise((resolve, reject) => { const c = []; let size = 0; req.on('data', (x) => { size += x.length; if (size > 256 * 1024) { reject(new HttpError(413, 'Too large.')); req.destroy(); } else c.push(x); }); req.on('end', () => resolve(Buffer.concat(c))); req.on('error', reject); });
    if (!PAYMENTS_ON()) return json(res, 200, { ignored: 'payments off' });
    const sig = String(req.headers['x-paystack-signature'] || '');
    const want = crypto.createHmac('sha512', process.env.PAYSTACK_SECRET_KEY).update(raw).digest('hex');
    if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) throw new HttpError(401, 'Invalid signature.');
    let ev; try { ev = JSON.parse(raw.toString('utf8')); } catch { throw bad('Invalid body.'); }
    if (ev.event === 'charge.success' && ev.data && ev.data.reference) await verify(String(ev.data.reference)).catch(() => {});
    json(res, 200, { ok: true });
  });

  /* ---------- founder / admin ---------- */
  route('GET', /^\/api\/admin\/billing$/, async (req, res) => {
    const u = await requireUser(req);
    if (!isAdmin(u)) throw new HttpError(403, 'Founder or admin only.');
    const [rev, subs, fails, plans] = await Promise.all([
      db.q(`SELECT to_char(date_trunc('month', verified_at), 'YYYY-MM') AS month, currency, sum(amount) AS total, count(*)::int AS n FROM payments WHERE status = 'success' GROUP BY 1, 2 ORDER BY 1 DESC LIMIT 24`),
      db.q(`SELECT plan_id, status, count(*)::int AS n FROM subscriptions GROUP BY 1, 2 ORDER BY 1, 2`),
      db.q(`SELECT p.reference, p.amount, p.currency, p.status, p.created_at, u.email FROM payments p JOIN users u ON u.id = p.user_id WHERE p.status IN ('failed','abandoned') ORDER BY p.created_at DESC LIMIT 20`),
      db.q('SELECT * FROM plans ORDER BY sort'),
    ]);
    json(res, 200, { paymentsOn: PAYMENTS_ON(), enforced: ENFORCE(), keySet: !!process.env.PAYSTACK_SECRET_KEY,
      revenue: rev.rows.map((r) => ({ month: r.month, currency: r.currency, total: n(r.total), count: r.n })), subscriptions: subs.rows, failed: fails.rows.map((f) => ({ ...f, amount: n(f.amount) })), plans: plans.rows.map(planOut) });
  });
  route('PUT', /^\/api\/admin\/plans\/([a-z_]+)$/, async (req, res, m) => {
    const u = await requireUser(req);
    if (!isAdmin(u)) throw new HttpError(403, 'Founder or admin only.');
    const b = await readJson(req);
    const price = (v) => (v === null || v === '' || v === undefined ? null : Number(v) >= 0 && Number(v) <= 1e7 ? Math.round(Number(v) * 100) / 100 : (() => { throw bad('Enter a valid price.'); })());
    const cur = ['GHS', 'NGN', 'USD', 'ZAR', 'KES'].includes(b.currency) ? b.currency : 'GHS';
    const r = await db.q(`UPDATE plans SET price_month = $2, price_year = $3, currency = $4, active = $5, updated_at = now() WHERE id = $1 RETURNING *`, [m[1], price(b.priceMonth), price(b.priceYear), cur, b.active !== false]);
    if (!r.rowCount) throw new HttpError(404, 'Plan not found.');
    logActivity(u.id, `Set ${r.rows[0].name} prices: ${b.priceMonth ?? '—'} / month, ${b.priceYear ?? '—'} / year ${cur}`, clientIp(req));
    json(res, 200, { plan: planOut(r.rows[0]) });
  });
  route('POST', /^\/api\/admin\/billing\/grant$/, async (req, res) => {
    const u = await requireUser(req);
    if (!isAdmin(u)) throw new HttpError(403, 'Founder or admin only.');
    const b = await readJson(req);
    const who = (await db.q('SELECT id, email FROM users WHERE lower(email) = lower($1)', [String(b.email || '').trim()])).rows[0];
    if (!who) throw new HttpError(404, 'No member with that email.');
    const plan = (await db.q('SELECT * FROM plans WHERE id = $1', [String(b.plan || '')])).rows[0];
    if (!plan) throw bad('Unknown plan.');
    const days = Math.max(1, Math.min(3650, Math.round(Number(b.days) || 30)));
    await db.q(`INSERT INTO subscriptions (user_id, plan_id, period, status, current_start, current_end, provider) VALUES ($1, $2, 'grant', 'active', now(), now() + make_interval(days => $3), 'founder_grant')`, [who.id, plan.id, days]);
    logActivity(u.id, `Granted ${plan.name} to ${who.email} for ${days} days`, clientIp(req));
    json(res, 200, { ok: true });
  });
  route('POST', /^\/api\/admin\/billing\/sweep$/, async (req, res) => {
    const u = await requireUser(req);
    if (!isAdmin(u)) throw new HttpError(403, 'Founder or admin only.');
    json(res, 200, await sweep());
  });

  return { entitled, current, verify, sweep, PAYMENTS_ON, ENFORCE };
};
