'use strict';
/*
 * Community: discussion, questions, analysis and verified results.
 * - Plain text only; links, phone numbers and requests for passwords or money are refused (anti-scam rules).
 * - "Verified result" posts are built by TEMPOFX from the member's own MT5 history synced by the read-only Bridge:
 *   nobody can type or upload a result.
 * - Members report posts; the founder or an admin hides them. Three reports from different members hide a post at once.
 */
const TOPICS = ['general', 'analysis', 'questions', 'results'];
const ID = /^\d{1,18}$/;
// Words and patterns that scams use. A post with any of them is refused with the reason.
const BLOCK = [
  [/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|me|ly|gh|biz|info|xyz|link|site|online|top)\b)/i, 'Links are not allowed in the community.'],
  [/(\+?\d[\d\s().-]{8,}\d)/, 'Phone numbers are not allowed. Keep contact inside TEMPOFX.'],
  [/\b(whats\s?app|telegram|t\.me|signal group|dm me|inbox me|message me privately)\b/i, 'Please keep conversations here; no invitations to private chats.'],
  [/\b(password|passcode|pin code|investor pass|login details|seed phrase|private key)\b/i, 'Never ask for or share passwords, PINs or login details.'],
  [/\b(send (me )?money|account manag\w*|i (will|can) trade (it|for you)|recover(y)? (your|lost) (funds|money)|double your|guaranteed (profit|return|income)|risk[- ]free profit)\b/i, 'Offers to manage money, recover funds or guarantee profits are not allowed.'],
];

module.exports = function register(ctx) {
  const { route, db, json, readJson, bad, HttpError, limit, requireUser, logActivity, clientIp, isVerified, badgeOf, photoOf, primaryAccount } = ctx;
  const isStaff = (u) => ['founder', 'admin'].includes(u.role);
  const clean = (s) => String(s || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  const author = (r) => ({ id: r.user_id, name: r.display_name, photo: photoOf(r), verified: isVerified(r), badge: badgeOf(r) });
  const out = (r, u) => ({ id: String(r.id), parent: r.parent_id ? String(r.parent_id) : null, topic: r.topic, body: r.body, result: r.result || null, at: r.created_at,
    author: author(r), mine: r.user_id === u.id, canDelete: r.user_id === u.id || isStaff(u), reported: !!r.reported, reports: isStaff(u) ? r.reports || 0 : undefined });

  route('GET', /^\/api\/community$/, async (req, res) => {
    const u = await requireUser(req);
    limit('cm:' + u.id, 120, 60000);
    const url = new URL(req.url, 'http://x'), topic = TOPICS.includes(url.searchParams.get('topic')) ? url.searchParams.get('topic') : null;
    const before = ID.test(url.searchParams.get('before') || '') ? url.searchParams.get('before') : null;
    const cols = `p.*, x.display_name, x.photo, x.role, x.verified_at, EXISTS (SELECT 1 FROM community_reports r WHERE r.post_id = p.id AND r.user_id = $1) AS reported,
      (SELECT count(*)::int FROM community_reports r WHERE r.post_id = p.id) AS reports`;
    const args = [u.id]; let where = 'p.parent_id IS NULL AND p.hidden_at IS NULL';
    if (topic) { args.push(topic); where += ` AND p.topic = $${args.length}`; }
    if (before) { args.push(before); where += ` AND p.id < $${args.length}`; }
    const posts = (await db.q(`SELECT ${cols} FROM community_posts p JOIN users x ON x.id = p.user_id WHERE ${where} ORDER BY p.id DESC LIMIT 30`, args)).rows;
    const ids = posts.map((p) => p.id);
    const replies = ids.length ? (await db.q(`SELECT ${cols} FROM community_posts p JOIN users x ON x.id = p.user_id WHERE p.parent_id = ANY($2::bigint[]) AND p.hidden_at IS NULL ORDER BY p.id`, [u.id, ids])).rows : [];
    const byParent = new Map(); for (const r of replies) { const k = String(r.parent_id); if (!byParent.has(k)) byParent.set(k, []); byParent.get(k).push(out(r, u)); }
    const counts = (await db.q(`SELECT topic, count(*)::int AS n FROM community_posts WHERE parent_id IS NULL AND hidden_at IS NULL GROUP BY topic`)).rows;
    const flagged = isStaff(u) ? (await db.q(`SELECT p.id, p.body, x.display_name, count(r.*)::int AS n FROM community_posts p JOIN users x ON x.id = p.user_id JOIN community_reports r ON r.post_id = p.id
      WHERE p.hidden_at IS NULL GROUP BY p.id, x.display_name ORDER BY n DESC, p.id DESC LIMIT 20`)).rows.map((x) => ({ id: String(x.id), body: x.body.slice(0, 160), name: x.display_name, reports: x.n })) : undefined;
    json(res, 200, { posts: posts.map((p) => ({ ...out(p, u), replies: byParent.get(String(p.id)) || [] })), counts: Object.fromEntries(counts.map((c) => [c.topic, c.n])),
      more: posts.length === 30, staff: isStaff(u), flagged });
  });

  route('POST', /^\/api\/community$/, async (req, res) => {
    const u = await requireUser(req);
    limit('cmpost:' + u.id, 12, 60 * 60000);
    const b = await readJson(req);
    const body = clean(b.body);
    if (body.length < 2) throw bad('Write something first.');
    if (body.length > 1200) throw bad('Please keep posts under 1,200 characters.');
    for (const [re, msg] of BLOCK) if (re.test(body)) throw bad(msg);
    let parent = null, topic = TOPICS.includes(b.topic) ? b.topic : 'general';
    if (b.parent != null) {
      if (!ID.test(String(b.parent))) throw bad('Invalid post.');
      const p = (await db.q('SELECT id, topic, parent_id FROM community_posts WHERE id = $1 AND hidden_at IS NULL', [String(b.parent)])).rows[0];
      if (!p || p.parent_id) throw new HttpError(404, 'That post is no longer available.');
      parent = p.id; topic = p.topic;
    } else if (topic === 'results') throw bad('Results are shared with "Share my verified result", so every number comes from MT5.');
    const r = await db.q('INSERT INTO community_posts (user_id, parent_id, topic, body) VALUES ($1, $2, $3, $4) RETURNING id', [u.id, parent, topic, body]);
    logActivity(u.id, parent ? 'Replied in the community' : 'Posted in the community', clientIp(req));
    json(res, 201, { id: String(r.rows[0].id) });
  });

  // A verified result from the member's own MT5 history (selected account), for a chosen period. Every figure is computed here.
  route('POST', /^\/api\/community\/share-result$/, async (req, res) => {
    const u = await requireUser(req);
    limit('cmres:' + u.id, 6, 24 * 60 * 60000);
    const b = await readJson(req);
    const acc = await primaryAccount(u, req);
    if (!acc.ownership_verified || !acc.last_sync_at) throw bad('Connect this account with the TEMPOFX Bridge first: results can only come from MT5 history.');
    const period = b.period === 'week' ? 'week' : 'month';
    const now = new Date(), from = period === 'week' ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)))
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const q = (await db.q(`SELECT
        coalesce(sum(profit + commission + swap + fee) FILTER (WHERE deal_time < $2), 0) AS start_bal,
        coalesce(sum(profit) FILTER (WHERE deal_time >= $2 AND deal_type IN (2,3,6)), 0) AS flows,
        count(*) FILTER (WHERE deal_time >= $2 AND entry IN (1,3) AND deal_type IN (0,1))::int AS trades,
        count(*) FILTER (WHERE deal_time >= $2 AND entry IN (1,3) AND deal_type IN (0,1) AND profit + commission + swap + fee > 0)::int AS wins,
        coalesce(sum(profit + commission + swap + fee) FILTER (WHERE deal_time >= $2 AND deal_type IN (0,1)), 0) AS net
      FROM account_deals WHERE account_id = $1`, [acc.id, from])).rows[0];
    const trades = q.trades, start = +q.start_bal + Math.max(0, +q.flows);
    if (!trades) throw bad(`No closed trades this ${period} on account #${acc.login} yet, so there is nothing to share.`);
    const result = { period, from: from.toISOString(), to: now.toISOString(), accountType: acc.account_type, broker: acc.broker || 'Exness', trades, wins: q.wins,
      winRate: Math.round((q.wins / trades) * 1000) / 10, returnPct: start > 0 ? Math.round((+q.net / start) * 10000) / 100 : null, source: 'MT5 history via the TEMPOFX Bridge' };
    const note = clean(b.body).slice(0, 400);
    for (const [re, msg] of BLOCK) if (note && re.test(note)) throw bad(msg);
    const label = period === 'week' ? 'this week' : now.toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const r = await db.q('INSERT INTO community_posts (user_id, topic, body, result) VALUES ($1, $2, $3, $4) RETURNING id',
      [u.id, 'results', note || `My verified ${acc.account_type === 'Real' ? 'real' : 'demo'} account result for ${label}.`, JSON.stringify(result)]);
    logActivity(u.id, 'Shared a verified result in the community', clientIp(req));
    json(res, 201, { id: String(r.rows[0].id), result });
  });

  route('POST', /^\/api\/community\/(\d{1,18})\/report$/, async (req, res, m) => {
    const u = await requireUser(req);
    limit('cmrep:' + u.id, 20, 60 * 60000);
    const b = await readJson(req);
    const reason = ['scam', 'abuse', 'spam', 'false'].includes(b.reason) ? b.reason : 'other';
    const p = (await db.q('SELECT id, user_id FROM community_posts WHERE id = $1 AND hidden_at IS NULL', [m[1]])).rows[0];
    if (!p) throw new HttpError(404, 'That post is no longer available.');
    if (p.user_id === u.id) throw bad('You cannot report your own post.');
    await db.q('INSERT INTO community_reports (post_id, user_id, reason) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [p.id, u.id, reason]);
    const n = (await db.q('SELECT count(*)::int AS n FROM community_reports WHERE post_id = $1', [p.id])).rows[0].n;
    if (n >= 3) await db.q(`UPDATE community_posts SET hidden_at = now(), hidden_reason = 'Reported by 3 members' WHERE id = $1 AND hidden_at IS NULL`, [p.id]);
    json(res, 200, { ok: true, hidden: n >= 3 });
  });

  route('POST', /^\/api\/community\/(\d{1,18})\/delete$/, async (req, res, m) => {
    const u = await requireUser(req);
    const p = (await db.q('SELECT id, user_id FROM community_posts WHERE id = $1 AND hidden_at IS NULL', [m[1]])).rows[0];
    if (!p) throw new HttpError(404, 'That post is no longer available.');
    if (p.user_id !== u.id && !isStaff(u)) throw new HttpError(403, 'You can only remove your own posts.');
    await db.q('UPDATE community_posts SET hidden_at = now(), hidden_by = $2, hidden_reason = $3 WHERE id = $1', [p.id, u.id, p.user_id === u.id ? 'Removed by the author' : 'Removed by TEMPOFX']);
    if (p.user_id !== u.id) logActivity(u.id, `Removed community post #${p.id}`, clientIp(req));
    json(res, 200, { ok: true });
  });
};
