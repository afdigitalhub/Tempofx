'use strict';
/*
 * Trade journal. Every closed trade on the account comes from MT5 history through the read-only Bridge, whoever opened it:
 * the TEMPOFX bot, a manual trade from the phone or laptop, or another EA. The member adds the why and the lesson here.
 */
const EMOTIONS = ['calm', 'confident', 'fear', 'greed', 'impatient', 'revenge', 'bored'];
const SETUPS = ['Trend pullback', 'Breakout', 'Support/resistance bounce', 'Reversal', 'News', 'TEMPOFX signal', 'Other'];
module.exports = function register(ctx) {
  const { route, db, json, readJson, bad, limit, requireUser, primaryAccount } = ctx;
  const txt = (v, n) => { const s = String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim(); return s ? s.slice(0, n) : null; };
  route('GET', /^\/api\/journal$/, async (req, res) => {
    const u = await requireUser(req);
    limit('jr:' + u.id, 120, 60000);
    const acc = await primaryAccount(u, req);
    const r = await db.q('SELECT position_id, setup, reason, emotion, followed, rating, lesson, updated_at FROM trade_journal WHERE account_id = $1', [acc.id]);
    json(res, 200, { notes: Object.fromEntries(r.rows.map((x) => [x.position_id, { setup: x.setup, reason: x.reason, emotion: x.emotion, followed: x.followed, rating: x.rating, lesson: x.lesson, at: x.updated_at }])), emotions: EMOTIONS, setups: SETUPS });
  });
  route('PUT', /^\/api\/journal\/(\d{1,19})$/, async (req, res, m) => {
    const u = await requireUser(req);
    limit('jw:' + u.id, 120, 60000);
    const acc = await primaryAccount(u, req);
    const b = await readJson(req);
    // Only a position that really closed on this account (from MT5 history) can be journaled.
    const ok = (await db.q('SELECT 1 FROM account_deals WHERE account_id = $1 AND position_id = $2 LIMIT 1', [acc.id, m[1]])).rowCount;
    if (!ok) throw bad('That trade is not in this account\'s MT5 history.');
    const emotion = b.emotion == null || b.emotion === '' ? null : EMOTIONS.includes(b.emotion) ? b.emotion : null;
    const rating = b.rating == null || b.rating === '' ? null : Math.max(1, Math.min(5, Math.round(Number(b.rating)) || 1));
    const followed = b.followed === true ? true : b.followed === false ? false : null;
    await db.q(`INSERT INTO trade_journal (account_id, position_id, user_id, setup, reason, emotion, followed, rating, lesson, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())
      ON CONFLICT (account_id, position_id) DO UPDATE SET setup = EXCLUDED.setup, reason = EXCLUDED.reason, emotion = EXCLUDED.emotion, followed = EXCLUDED.followed,
        rating = EXCLUDED.rating, lesson = EXCLUDED.lesson, updated_at = now()`,
      [acc.id, m[1], u.id, txt(b.setup, 60), txt(b.reason, 600), emotion, followed, rating, txt(b.lesson, 600)]);
    json(res, 200, { ok: true });
  });
};
