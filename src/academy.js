'use strict';
/*
 * TEMPOFX Trading Academy: lessons, practice questions and each member's own progress.
 *
 * Lessons are versioned files in content/academy (reviewed like code), not database rows.
 * Progress is stored per member in academy_progress; the member id always comes from the signed-in
 * session, never from the request, so no member can read or change another member's progress.
 * Practice answers are marked on the server; the phone never receives the answers before submitting.
 * Education is never a substitute for legal compliance or a member's explicit trading authorisation:
 * nothing here starts, unlocks or changes trading.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'content', 'academy');
const LESSON_ID = /^m(0[1-9]|1[0-2])-l[1-9]$/;
// Demo is for practice: the demo knowledge test is a practice quiz with no pass mark (founder, 4 Dec 2026).
// The live risk test needs 90%, and live trading also needs every live gate and the member's explicit authorisation.
const PASS_MARKS = { demo: null, live: 90 };

const lessonId = (m, k) => `m${String(m).padStart(2, '0')}-l${k}`;

function loadContent() {
  const catalog = JSON.parse(fs.readFileSync(path.join(DIR, 'catalog.json'), 'utf8'));
  const lessons = new Map();
  for (const f of fs.readdirSync(path.join(DIR, 'lessons'))) {
    if (!f.endsWith('.json')) continue;
    const L = JSON.parse(fs.readFileSync(path.join(DIR, 'lessons', f), 'utf8'));
    if (!LESSON_ID.test(L.id) || L.id !== f.replace(/\.json$/, '')) throw new Error('Bad lesson file ' + f);
    for (const p of L.practice || []) if (!(Number.isInteger(p.a) && p.a >= 0 && p.a < p.o.length)) throw new Error('Bad answer in ' + L.id);
    lessons.set(L.id, L);
  }
  return { catalog, lessons };
}

module.exports = function register(ctx) {
  const { route, db, json, readJson, bad, HttpError, limit, requireUser } = ctx;
  const { catalog, lessons } = loadContent();
  const TOTAL = catalog.modules.reduce((s, m) => s + m.lessons.length, 0);
  const ESSENTIAL = catalog.modules.filter((m) => m.essential).length;

  async function progressOf(userId) {
    const r = await db.q('SELECT lesson_id, lesson_version, started_at, completed_at, practice_correct, practice_total FROM academy_progress WHERE user_id = $1', [userId]);
    return new Map(r.rows.map((x) => [x.lesson_id, x]));
  }
  // A lesson counts as finished when it was completed on a version at least as new as the lesson's required version.
  const isDone = (L, p) => !!(L && p && p.completed_at && p.lesson_version >= (L.requiredVersion || 1));

  function summary(prog) {
    const modules = catalog.modules.map((m) => {
      const ls = m.lessons.map((title, i) => {
        const id = lessonId(m.n, i + 1), L = lessons.get(id), p = prog.get(id);
        return { id, n: i + 1, title, minutes: L ? L.minutes : null, available: !!L, started: !!p, done: isDone(L, p),
          reread: !!(L && p && p.completed_at && !isDone(L, p)), completedAt: p && p.completed_at, score: p && p.practice_total ? { correct: p.practice_correct, total: p.practice_total } : null };
      });
      const done = ls.filter((l) => l.done).length;
      return { n: m.n, title: m.title, essential: m.essential, lessons: ls, done, total: ls.length, complete: done === ls.length };
    });
    const lessonsDone = modules.reduce((s, m) => s + m.done, 0);
    const essentialDone = modules.filter((m) => m.essential && m.complete).length;
    return { modules, lessonsDone, lessonsTotal: TOTAL, available: lessons.size, essentialDone, essentialTotal: ESSENTIAL, passMarks: PASS_MARKS };
  }

  route('GET', /^\/api\/academy$/, async (req, res) => {
    const u = await requireUser(req);
    const s = summary(await progressOf(u.id));
    // What education unlocks is shown, but it never replaces the preflight checks or the member's typed authorisation.
    s.readiness = {
      essentialModules: s.essentialDone === s.essentialTotal,
      demoTest: false,           // Academy stage 4
      riskDisclosure: false,     // Academy stage 4
      note: 'Education is one requirement among several. Starting a bot also needs every preflight check and your typed START DEMO. Real-money trading stays locked.',
    };
    json(res, 200, s);
  });

  route('GET', /^\/api\/academy\/lessons\/([a-z0-9-]{4,8})$/, async (req, res, m) => {
    const u = await requireUser(req);
    limit('acl:' + u.id, 120, 60_000);
    const L = lessons.get(m[1]);
    if (!L) throw new HttpError(404, 'That lesson is not available yet.');
    await db.q(`INSERT INTO academy_progress (user_id, lesson_id, lesson_version) VALUES ($1, $2, $3)
                ON CONFLICT (user_id, lesson_id) DO NOTHING`, [u.id, L.id, L.version]);
    const p = (await db.q('SELECT lesson_version, started_at, completed_at, practice_correct, practice_total FROM academy_progress WHERE user_id = $1 AND lesson_id = $2', [u.id, L.id])).rows[0];
    const mod = catalog.modules.find((x) => x.n === L.module);
    const nextId = L.n < mod.lessons.length ? lessonId(L.module, L.n + 1) : L.module < catalog.modules.length ? lessonId(L.module + 1, 1) : null;
    json(res, 200, {
      lesson: { id: L.id, module: L.module, moduleTitle: mod.title, n: L.n, of: mod.lessons.length, title: L.title, minutes: L.minutes, version: L.version, blocks: L.blocks,
        practice: (L.practice || []).map((q) => ({ q: q.q, o: q.o })) },
      progress: { done: isDone(L, p), completedAt: p.completed_at, score: p.practice_total ? { correct: p.practice_correct, total: p.practice_total } : null },
      next: nextId ? { id: nextId, available: lessons.has(nextId) } : null,
    });
  });

  route('POST', /^\/api\/academy\/lessons\/([a-z0-9-]{4,8})\/complete$/, async (req, res, m) => {
    const u = await requireUser(req);
    limit('acc:' + u.id, 60, 60_000);
    const L = lessons.get(m[1]);
    if (!L) throw new HttpError(404, 'That lesson is not available yet.');
    const b = await readJson(req);
    const qs = L.practice || [];
    const ans = Array.isArray(b.answers) ? b.answers : [];
    if (ans.length !== qs.length || ans.some((a, i) => !Number.isInteger(a) || a < 0 || a >= qs[i].o.length)) throw bad('Answer every practice question first.');
    const results = qs.map((q, i) => ({ chosen: ans[i], answer: q.a, correct: ans[i] === q.a, why: q.why }));
    const correct = results.filter((r) => r.correct).length;
    // Practice scores never block progress: the lesson counts as finished once every question is answered.
    await db.q(`INSERT INTO academy_progress (user_id, lesson_id, lesson_version, completed_at, practice_correct, practice_total, updated_at)
                VALUES ($1, $2, $3, now(), $4, $5, now())
                ON CONFLICT (user_id, lesson_id) DO UPDATE SET lesson_version = EXCLUDED.lesson_version,
                  completed_at = CASE WHEN academy_progress.completed_at IS NULL OR academy_progress.lesson_version < EXCLUDED.lesson_version THEN now() ELSE academy_progress.completed_at END,
                  practice_correct = EXCLUDED.practice_correct, practice_total = EXCLUDED.practice_total, updated_at = now()`,
      [u.id, L.id, L.version, correct, qs.length]);
    json(res, 200, { results, correct, total: qs.length });
  });

  // Founder/admin: totals only. No member's answers or individual progress.
  route('GET', /^\/api\/academy\/stats$/, async (req, res) => {
    const u = await requireUser(req);
    if (!['founder', 'admin'].includes(u.role)) throw new HttpError(403, 'Only the founder or an admin can see Academy totals.');
    const r = await db.q(`SELECT lesson_id, count(*) FILTER (WHERE completed_at IS NOT NULL)::int AS completed, count(*)::int AS started
                          FROM academy_progress GROUP BY lesson_id ORDER BY lesson_id`);
    const learners = (await db.q('SELECT count(DISTINCT user_id)::int AS n FROM academy_progress')).rows[0].n;
    json(res, 200, { learners, lessons: r.rows });
  });

  return { summary, progressOf, PASS_MARKS };
};
