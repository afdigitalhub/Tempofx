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
const crypto = require('crypto');
const path = require('path');

const DIR = path.join(__dirname, '..', 'content', 'academy');
const LESSON_ID = /^m(0[1-9]|1[0-9])-l[1-9]$/;
// Demo is for practice: the demo knowledge test is a practice quiz with no pass mark (founder, 4 Dec 2026).
// The live risk test needs 90%, and live trading also needs every live gate and the member's explicit authorisation.
const PASS_MARKS = { demo: null, live: 90 };
const TEST = { demo: { n: 15, minutes: 60, waitHours: 0 }, live: { n: 25, minutes: 60, waitHours: 24, validDays: 365 } };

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
  // Assessment banks are built from the lessons' own practice questions (plus extra live scenarios), kept on the server.
  const essentialMods = new Set(catalog.modules.filter((m) => m.essential).map((m) => m.n));
  const pq = [];
  for (const L of lessons.values()) (L.practice || []).forEach((q, i) => pq.push({ id: `${L.id}#${i}`, lesson: L.id, module: L.module, ...q }));
  const extra = JSON.parse(fs.readFileSync(path.join(DIR, 'assessments', 'live_extra.json'), 'utf8'));
  extra.questions.forEach((q, i) => pq.push({ id: `live#${i}`, lesson: null, module: 0, ...q }));
  const banks = {
    demo: pq.filter((q) => essentialMods.has(q.module)),
    live: pq.filter((q) => q.module === 0 || essentialMods.has(q.module)),
  };
  const byId = new Map(pq.map((q) => [q.id, q]));
  const disclosures = {};
  for (const k of ['demo', 'live']) {
    const t = fs.readFileSync(path.join(DIR, 'disclosures', `risk_${k}.json`), 'utf8');
    disclosures[k] = { ...JSON.parse(t), sha256: crypto.createHash('sha256').update(t).digest('hex') };
  }
  return { catalog, lessons, banks, byId, disclosures };
}

module.exports = function register(ctx) {
  const { route, db, json, readJson, bad, HttpError, limit, requireUser, clientIp } = ctx;
  const { catalog, lessons, banks, byId, disclosures } = loadContent();
  const CONFIRM = { demo: 'I UNDERSTAND', live: 'I ACCEPT THE RISK' };
  const kindOf = (req, b) => ((b && b.kind) || new URL(req.url, 'http://x').searchParams.get('kind')) === 'live' ? 'live' : 'demo';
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
      demoTest: (await testsOf(u.id)).demo.taken,
      riskDisclosure: (await disclosureOf(u.id)).accepted,
      note: 'Lessons and the quiz are optional but recommended. Starting a bot needs the risk disclosure, every safety check and your typed START DEMO.',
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

  /* ---------- tests: demo knowledge quiz (practice, no pass mark) and live risk test (90%) ---------- */
  async function testsOf(userId) {
    const r = await db.q(`SELECT id, kind, correct, total, pass_mark, passed, started_at, submitted_at, expires_at FROM academy_attempts WHERE user_id = $1 ORDER BY started_at DESC LIMIT 50`, [userId]);
    const done = r.rows.filter((a) => a.submitted_at);
    const pct = (a) => Math.round(a.correct / a.total * 100);
    const lastDemo = done.find((a) => a.kind === 'demo');
    const livePass = done.find((a) => a.kind === 'live' && a.passed && Date.now() - new Date(a.submitted_at) < TEST.live.validDays * 864e5);
    const liveLast = done.find((a) => a.kind === 'live');
    const liveWait = liveLast && !liveLast.passed ? new Date(new Date(liveLast.submitted_at).getTime() + TEST.live.waitHours * 36e5) : null;
    const open = r.rows.find((a) => !a.submitted_at && new Date(a.expires_at) > new Date());
    return {
      demo: { taken: !!lastDemo, lastScore: lastDemo ? pct(lastDemo) : null, attempts: done.filter((a) => a.kind === 'demo').length, at: lastDemo && lastDemo.submitted_at },
      live: { passed: !!livePass, lastScore: liveLast ? pct(liveLast) : null, attempts: done.filter((a) => a.kind === 'live').length, validUntil: livePass ? new Date(new Date(livePass.submitted_at).getTime() + TEST.live.validDays * 864e5) : null,
        retryAt: liveWait && liveWait > new Date() ? liveWait : null },
      open: open ? { id: open.id, kind: open.kind } : null,
    };
  }
  async function disclosureOf(userId, k = 'demo') {
    const disclosure = disclosures[k];
    const r = await db.q(`SELECT version, accepted_at FROM consents WHERE user_id = $1 AND kind = $2 AND withdrawn_at IS NULL ORDER BY accepted_at DESC LIMIT 1`, [userId, disclosure.kind]);
    const c = r.rows[0];
    return { accepted: !!(c && c.version === disclosure.version), acceptedAt: c && c.accepted_at, version: disclosure.version, outdated: !!(c && c.version !== disclosure.version) };
  }
  // What the Academy contributes to the bot's preflight checks. Education is one requirement among several.
  async function readinessOf(userId) {
    const s = summary(await progressOf(userId)), t = await testsOf(userId), d = await disclosureOf(userId), dl = await disclosureOf(userId, 'live');
    return { essentialDone: s.essentialDone, essentialTotal: s.essentialTotal, essential: s.essentialDone === s.essentialTotal, demoQuiz: t.demo.taken, demoScore: t.demo.lastScore, disclosure: d.accepted, disclosureAt: d.acceptedAt,
      liveDisclosure: dl.accepted, liveDisclosureAt: dl.acceptedAt, livePassed: t.live.passed };
  }
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const showQ = (q, order) => ({ q: q.q, o: order.map((k) => q.o[k]) });

  route('GET', /^\/api\/academy\/tests$/, async (req, res) => {
    const u = await requireUser(req);
    json(res, 200, { ...(await testsOf(u.id)), passMarks: PASS_MARKS, sizes: { demo: TEST.demo.n, live: TEST.live.n }, banks: { demo: banks.demo.length, live: banks.live.length } });
  });
  route('POST', /^\/api\/academy\/tests\/(demo|live)\/start$/, async (req, res, m) => {
    const u = await requireUser(req);
    limit('act:' + u.id, 20, 60_000);
    const kind = m[1], cfg = TEST[kind];
    const t = await testsOf(u.id);
    if (kind === 'live') {
      const s = summary(await progressOf(u.id));
      if (s.essentialDone < s.essentialTotal) throw bad(`Finish the ${s.essentialTotal} essential modules before the live risk test (${s.essentialDone} done so far).`);
      if (t.live.retryAt) throw bad('You can retake the live risk test after ' + t.live.retryAt.toISOString().slice(0, 16).replace('T', ' ') + ' UTC. Meanwhile, review the lessons linked to the questions you missed.');
    }
    // one open attempt at a time: carry on with it
    let a = (await db.q(`SELECT * FROM academy_attempts WHERE user_id = $1 AND kind = $2 AND submitted_at IS NULL AND expires_at > now() ORDER BY started_at DESC LIMIT 1`, [u.id, kind])).rows[0];
    if (!a) {
      const qs = shuffle([...banks[kind]]).slice(0, cfg.n).map((q) => ({ id: q.id, order: shuffle(q.o.map((_, k) => k)) }));
      a = (await db.q(`INSERT INTO academy_attempts (user_id, kind, bank_version, questions, total, pass_mark, expires_at)
                       VALUES ($1, $2, 1, $3, $4, $5, now() + ($6 || ' minutes')::interval) RETURNING *`,
        [u.id, kind, JSON.stringify(qs), qs.length, PASS_MARKS[kind] || 0, String(cfg.minutes)])).rows[0];
    }
    json(res, 200, { attempt: { id: a.id, kind, expiresAt: a.expires_at, passMark: PASS_MARKS[kind], questions: a.questions.map((x) => showQ(byId.get(x.id), x.order)) } });
  });
  route('POST', /^\/api\/academy\/tests\/([0-9a-f-]{36})\/submit$/, async (req, res, m) => {
    const u = await requireUser(req);
    limit('acs:' + u.id, 30, 60_000);
    const a = (await db.q('SELECT * FROM academy_attempts WHERE id = $1 AND user_id = $2', [m[1], u.id])).rows[0];
    if (!a) throw new HttpError(404, 'Test not found.');
    if (a.submitted_at) throw bad('This test was already submitted.');
    if (new Date(a.expires_at) < new Date()) throw bad('This test expired. Start a new one.');
    const b = await readJson(req);
    const ans = Array.isArray(b.answers) ? b.answers : [];
    if (ans.length !== a.questions.length || ans.some((x, i) => !Number.isInteger(x) || x < 0 || x >= a.questions[i].order.length)) throw bad('Answer every question first.');
    const results = a.questions.map((x, i) => {
      const q = byId.get(x.id), right = x.order.indexOf(q.a);
      return { chosen: ans[i], answer: right, correct: ans[i] === right, why: q.why, lesson: q.lesson };
    });
    const correct = results.filter((r) => r.correct).length, pct = Math.round(correct / results.length * 100);
    const passed = a.kind === 'demo' ? true : pct >= PASS_MARKS.live;
    await db.q('UPDATE academy_attempts SET answers = $1, correct = $2, passed = $3, submitted_at = now() WHERE id = $4 AND user_id = $5 AND submitted_at IS NULL',
      [JSON.stringify(ans), correct, passed, a.id, u.id]);
    json(res, 200, { kind: a.kind, correct, total: results.length, percent: pct, passMark: PASS_MARKS[a.kind], passed, results,
      note: a.kind === 'live' ? (passed ? 'Passed. Well done: you are better prepared for live trading. Starting live still needs your own authorisation for each real account.' : `Not passed: ${PASS_MARKS.live}% needed. You can retake it after ${TEST.live.waitHours} hours.`) : 'Practice quiz finished. There is no pass mark.' });
  });

  /* ---------- risk disclosure: read, accept with a typed confirmation, withdraw ---------- */
  route('GET', /^\/api\/academy\/disclosure$/, async (req, res) => {
    const u = await requireUser(req);
    const k = kindOf(req), disclosure = disclosures[k];
    json(res, 200, { kind: k, confirm: CONFIRM[k], disclosure: { title: disclosure.title, version: disclosure.version, paragraphs: disclosure.paragraphs }, mine: await disclosureOf(u.id, k) });
  });
  route('POST', /^\/api\/academy\/disclosure\/accept$/, async (req, res) => {
    const u = await requireUser(req);
    limit('acd:' + u.id, 20, 60_000);
    const b = await readJson(req);
    const k = kindOf(req, b), disclosure = disclosures[k];
    if (b.confirm !== CONFIRM[k]) throw bad(`Type ${CONFIRM[k]} to accept.`);
    if (b.version !== disclosure.version) throw bad('The disclosure was updated. Please read the new version.');
    const ip = clientIp ? clientIp(req) : null;
    await db.q(`INSERT INTO consents (user_id, kind, version, text_sha256, ip, user_agent) VALUES ($1, $2, $3, $4, $5, $6)`,
      [u.id, disclosure.kind, disclosure.version, disclosure.sha256, ip, String(req.headers['user-agent'] || '').slice(0, 200)]);
    json(res, 200, { mine: await disclosureOf(u.id, k) });
  });
  route('POST', /^\/api\/academy\/disclosure\/withdraw$/, async (req, res) => {
    const u = await requireUser(req);
    const b = await readJson(req).catch(() => ({}));
    const k = kindOf(req, b), disclosure = disclosures[k];
    const r = await db.q(`UPDATE consents SET withdrawn_at = now() WHERE user_id = $1 AND kind = $2 AND withdrawn_at IS NULL`, [u.id, disclosure.kind]);
    // withdrawing pauses the member's running bots (live disclosure: live accounts only); open trades keep their stop loss and take profit
    const p = k === 'live'
      ? await db.q(`UPDATE engine_settings e SET state = 'paused', paused_reason = 'You withdrew your live risk disclosure acceptance', updated_at = now() FROM trading_accounts a WHERE a.id = e.account_id AND e.user_id = $1 AND a.account_type = 'Real' AND e.state = 'running'`, [u.id])
      : await db.q(`UPDATE engine_settings SET state = 'paused', paused_reason = 'You withdrew your risk disclosure acceptance', updated_at = now() WHERE user_id = $1 AND state = 'running'`, [u.id]);
    json(res, 200, { withdrawn: r.rowCount, botsPaused: p.rowCount, mine: await disclosureOf(u.id, k) });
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

  return { summary, progressOf, readinessOf, PASS_MARKS };
};
