/* TEMPOFX — Today's Trading Command Center, audible alarms and the shared schedule (Account → Schedule & alarms).
 * The schedule itself lives in AF Trading Journal; TEMPOFX reads and edits the same copy through a private link key.
 * Economic news comes from TEMPOFX's MetaTrader 5 calendar. Alarms and news alerts never place, change or close a trade. */
'use strict';
(function () {
  const SC = window.AFSchedule;
  const T = () => window.TFX;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };
  const X = (window.TFXS = { data: null, news: [], newsMeta: null, at: 0, newsAt: 0, draft: null });
  const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  const IMP = ['low', 'low', 'medium', 'high'];
  const calNum = (v) => (v == null ? null : Math.abs(v) >= 1000 ? (+v).toLocaleString('en-US', { maximumFractionDigits: 1 }) : String(+(+v).toFixed(3)));

  /* ---------- data ---------- */
  X.load = async (force) => {
    const now = Date.now(), jobs = [];
    if (force || !X.data || now - X.at > 120000) jobs.push(T().api('GET', '/api/schedule').then((r) => { X.data = r; X.at = Date.now(); }));
    if (force || now - X.newsAt > 600000) jobs.push(T().api('GET', '/api/news/calendar?days=8&back=1&importance=2').then((r) => {
      X.news = (r.items || []).map((e) => ({ id: e.id, at: e.t, currency: e.currency, title: e.name, impact: IMP[e.importance] || 'low', actual: calNum(e.actual), forecast: calNum(e.forecast), previous: calNum(e.previous), url: e.url }));
      X.newsMeta = r; X.newsAt = Date.now();
    }).catch(() => {}));
    await Promise.all(jobs);
    return X;
  };
  const S = () => (X.data && X.data.settings) || SC.normalize({});

  /* ---------- flags and formatting ---------- */
  const flag = (c) => c === 'USD'
    ? `<svg class="tflag" viewBox="0 0 24 16" aria-label="United States"><rect width="24" height="16" rx="2" fill="#fff"/>${Array.from({ length: 7 }, (_, i) => `<rect y="${i * 2.286}" width="24" height="1.143" fill="#B22234"/>`).join('')}<rect width="10.4" height="8" fill="#3C3B6E"/>${Array.from({ length: 12 }, (_, i) => `<circle cx="${1.4 + (i % 4) * 2.4}" cy="${1.5 + Math.floor(i / 4) * 2.3}" r=".55" fill="#fff"/>`).join('')}</svg>`
    : c === 'EUR' ? `<svg class="tflag" viewBox="0 0 24 16" aria-label="Euro area"><rect width="24" height="16" rx="2" fill="#1D3F9E"/>${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return `<circle cx="${(12 + 4.6 * Math.cos(a)).toFixed(2)}" cy="${(8 + 4.6 * Math.sin(a)).toFixed(2)}" r=".7" fill="#FFCC00"/>`; }).join('')}</svg>`
      : `<span class="tflag txt">${esc(String(c).slice(0, 3))}</span>`;
  const impChip = (i) => `<span class="chip ${i === 'high' ? 'neg' : i === 'medium' ? 'amb' : 'mut'}">${cap(i)}</span>`;
  const cd = (ms) => (ms > 0 ? SC.countdown(ms) : 'now');
  const tm = (ms, tz) => SC.fmtTime(new Date(ms).getTime(), tz);
  const dshort = (ms, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short' }).format(new Date(ms));

  /* ---------- sound ---------- */
  const snd = { ctx: null };
  const ctx = () => { if (!snd.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; snd.ctx = new C(); } if (snd.ctx.state === 'suspended') snd.ctx.resume().catch(() => {}); return snd.ctx; };
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, () => ctx(), { passive: true }));
  function tone(c, o, f, t, dur, type = 'sine', peak = 1, f2) {
    const os = c.createOscillator(), g = c.createGain();
    os.type = type; os.frequency.setValueAtTime(f, t); if (f2) os.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    os.connect(g); g.connect(o); os.start(t); os.stop(t + dur + 0.05);
  }
  const PAT = {
    chime: (c, o, t) => { tone(c, o, 880, t, 0.9); tone(c, o, 1318.5, t + 0.28, 1.2); return 1.9; },
    bell: (c, o, t) => { [[523.25, 1], [1046.5, 0.5], [1569.8, 0.28], [2637, 0.12]].forEach(([f, p]) => tone(c, o, f, t, 2.2, 'sine', p)); return 2.4; },
    digital: (c, o, t) => { for (let i = 0; i < 4; i++) tone(c, o, 1046.5, t + i * 0.16, 0.09, 'square', 0.35); return 1.1; },
    beep: (c, o, t) => { tone(c, o, 880, t, 0.28, 'square', 0.35); tone(c, o, 880, t + 0.42, 0.28, 'square', 0.35); return 1.2; },
    rise: (c, o, t) => { tone(c, o, 420, t, 0.8, 'triangle', 0.9, 1260); return 1.25; },
    soft: (c, o, t) => { tone(c, o, 660, t, 1.1, 'sine', 0.7); return 1.6; },
  };
  function play(name, volume, seconds) {
    const c = ctx(); if (!c) return () => {};
    const out = c.createGain(); out.gain.value = Math.max(0, Math.min(1, volume / 100)) * 0.9; out.connect(c.destination);
    const pat = PAT[name] || PAT.chime; let stopped = false, tmr; const until = Date.now() + seconds * 1000;
    const stop = () => { stopped = true; clearTimeout(tmr); setTimeout(() => { try { out.disconnect(); } catch (e) { /* done */ } }, 2500); };
    const loop = () => { if (stopped || Date.now() > until) return stop(); tmr = setTimeout(loop, pat(c, out, c.currentTime + 0.03) * 1000); };
    loop(); return stop;
  }

  /* ---------- alarm screen ---------- */
  const queue = []; let ringing = null;
  function showNext() {
    if (ringing || !queue.length) return;
    const a = queue.shift(), A = S().alarm;
    const v = document.getElementById('tfxAlarm') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'tfxAlarm', className: 'talarm' }));
    v.innerHTML = `<div class="talarm-card" role="alertdialog" aria-labelledby="taT"><div class="talarm-bell ${a.kind === 'news' ? 'news' : ''}"><svg viewBox="0 0 24 24" class="ic"><path d="${a.kind === 'news' ? 'M4 5h16v14H4zM4 9h16M8 3v4M16 3v4' : 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0'}"/></svg></div>
      <p class="small muted" style="margin:0;text-transform:uppercase;letter-spacing:.1em;font-weight:700">${a.kind === 'news' ? 'News alert' : a.kind === 'close' ? 'Session ending' : a.kind === 'prep' ? 'Session starting' : 'Alarm'} · ${tm(a.at || Date.now(), S().timezone)}</p>
      <h2 id="taT">${esc(a.title)}</h2><p>${esc(a.body || '')}</p>
      ${snd.ctx && snd.ctx.state === 'running' ? '' : '<p class="small" style="color:var(--at);margin:0 0 10px">Sound is blocked until you tap the page once.</p>'}
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn" data-tal="snooze">Snooze ${A.snoozeMin} min</button><button class="btn pri" data-tal="dismiss">Dismiss</button></div></div>`;
    v.classList.add('open');
    const stop = play(a.sound || A.sound, a.volume ?? A.volume, a.ringSeconds || A.ringSeconds);
    if ((a.vibrate ?? A.vibrate) && navigator.vibrate) try { navigator.vibrate([400, 200, 400, 200, 400]); } catch (e) { /* ignore */ }
    ringing = { stop };
    v.querySelectorAll('[data-tal]').forEach((b) => (b.onclick = () => {
      ringing.stop(); ringing = null; v.classList.remove('open'); v.innerHTML = '';
      if (b.dataset.tal === 'snooze') X.snooze(a, A.snoozeMin);
      setTimeout(showNext, 300);
    }));
  }
  const tagOf = (k) => String(k).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 32);
  async function sysNotify(a) {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
    try { const reg = await navigator.serviceWorker.ready; await reg.showNotification(a.title, { body: a.body || '', tag: tagOf(a.key), renotify: true, requireInteraction: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: '/#dashboard', title: a.title, body: a.body, snoozeMin: S().alarm.snoozeMin, kind: a.kind }, actions: [{ action: 'snooze', title: 'Snooze' }, { action: 'dismiss', title: 'Dismiss' }] }); } catch (e) { /* unsupported */ }
  }
  const RUNG = 'tfx-rung', SNZ = 'tfx-snooze';
  const rung = () => ls.get(RUNG, {});
  const mark = (k) => { const r = rung(); r[k] = Date.now(); for (const [x, t] of Object.entries(r)) if (Date.now() - t > 3 * 86400000) delete r[x]; ls.set(RUNG, r); };
  X.ring = (a, test) => { if (!test) { if (rung()[a.key]) return; mark(a.key); } queue.push(a); showNext(); if (document.visibilityState !== 'visible') sysNotify(a); };
  X.snooze = async (a, min) => {
    let id = 'local' + Date.now();
    try { id = (await T().api('POST', '/api/schedule/snooze', { title: String(a.title).replace(/^⏰ /, ''), body: a.body, minutes: min })).id; } catch (e) { /* this device only */ }
    const l = ls.get(SNZ, []); l.push({ id, key: 'z:' + id, title: a.title, body: a.body, kind: a.kind, due: Date.now() + min * 60000 }); ls.set(SNZ, l);
    T().toast(`Snoozed for ${min} minutes`);
  };
  X.test = (alarm) => { ctx(); const A = alarm || S().alarm; X.ring({ key: 'test', kind: 'test', at: Date.now(), title: 'Test alarm', body: `This is how your alarms sound (${(SC.SOUNDS.find(([k]) => k === A.sound) || [])[1] || 'Chime'}, volume ${A.volume}%).`, sound: A.sound, volume: A.volume, ringSeconds: A.ringSeconds }, true); };
  X.tick = () => {
    if (!X.data || !X.data.linked) return;
    const now = Date.now();
    for (const a of SC.dueAlarms(S(), X.news, now, 90000)) X.ring(a);
    const l = ls.get(SNZ, []), keep = [];
    for (const z of l) { if (z.due <= now) { if (now - z.due < 15 * 60000) X.ring({ key: z.key, kind: z.kind || 'snooze', at: z.due, title: '⏰ ' + String(z.title).replace(/^⏰ /, ''), body: z.body }); } else keep.push(z); }
    if (keep.length !== l.length) ls.set(SNZ, keep);
    document.querySelectorAll('[data-tcd]').forEach((s) => { s.textContent = cd(Number(s.dataset.tcd) - now); });
    const c = document.querySelector('[data-tclock]'); if (c) c.textContent = SC.fmtTime(now, S().timezone);
    const st = SC.status(S(), now), sig = (st.live ? 'L' + st.live.start : '') + (st.next ? 'N' + st.next.start : '') + X.at + X.newsAt + Math.floor(now / 60000);
    const slot = document.getElementById('tfxcc');
    if (slot && sig !== X.sig && !slot.contains(document.activeElement)) { X.sig = sig; fill(slot); }
  };
  let started = false;
  X.start = () => {
    if (started) return; started = true;
    X.load().catch(() => {});
    setInterval(X.tick, 1000);
    setInterval(() => X.load().catch(() => {}), 60000);
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { const m = e.data || {}; if (m.type === 'alarm' && m.msg) X.ring({ ...m.msg, at: m.msg.at ? new Date(m.msg.at).getTime() : Date.now() }); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') X.load().catch(() => {}); });
  };

  /* ---------- Today's Trading Command Center ---------- */
  const chkKey = (day, sid) => `tfx-chk:${day}:${sid}`;
  function ccHTML() {
    const D = X.data, St = S(), tz = St.timezone, now = Date.now();
    if (!D) return '<section class="card tcc"><p class="muted small" style="margin:0">Loading your trading schedule…</p></section>';
    const st = SC.status(St, now), live = st.live, next = st.next, tgt = live || next;
    const news = X.news.filter((e) => St.news.currencies.includes(e.currency));
    const up = news.filter((e) => new Date(e.at).getTime() > now - 30 * 60000 && (e.impact === 'high' || e.impact === 'medium')).sort((a, b) => new Date(a.at) - new Date(b.at)).slice(0, 6);
    const nh = news.filter((e) => new Date(e.at).getTime() > now && e.impact === 'high').sort((a, b) => new Date(a.at) - new Date(b.at))[0];
    const ticked = new Set(ls.get(chkKey(tgt ? tgt.day : st.todayKey, tgt ? tgt.session.id : 'general'), []));
    const A = St.alarm;
    const dayName = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    return `<section class="card tcc" aria-label="Today's Trading Command Center">
      <div class="tcc-head"><div><span class="tcc-kick">Today's Trading Command Center</span><h2>${esc(dayName)}</h2></div><div class="tcc-clock"><b class="num" data-tclock>${SC.fmtTime(now, tz)}</b><small class="muted">${tz === 'Africa/Accra' ? 'Ghana time (GMT)' : esc(tz)}</small></div></div>
      ${D.linked ? '' : `<div class="tcc-link"><b>Use the same schedule as AF Trading Journal.</b> <span class="muted">Showing the default times until you connect.</span> <a class="btn sm pri" href="#schedule">Connect</a></div>`}
      <div class="tcc-grid">
        <div class="tcc-box tcc-status ${live ? 'live' : ''}"><small class="muted">${live ? 'Session status' : 'Next trading session'}</small>
          ${tgt ? `<b class="tcc-big">${esc(tgt.session.name)}</b><span class="small muted">${live ? 'Live now · ' : tgt.day === st.todayKey ? 'Today · ' : new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long' }).format(tgt.start) + ' · '}${tm(tgt.start, tz)} – ${tm(tgt.end, tz)}</span>
            <div class="tcc-count"><small class="muted">${live ? 'Ends in' : 'Starts in'}</small><b class="num" data-tcd="${live ? live.end : tgt.start}">${cd((live ? live.end : tgt.start) - now)}</b></div>
            ${live ? `<div class="tcc-bar"><i style="width:${Math.min(100, (now - live.start) / (live.end - live.start) * 100).toFixed(1)}%"></i></div>` : ''}` : '<b class="tcc-big">No sessions scheduled</b>'}
          ${!live && !st.today.length ? `<span class="small muted" style="margin-top:6px">No trading today. Weekend days can be switched on under Schedule & alarms.</span>` : ''}</div>
        <div class="tcc-box"><h3>Today's sessions</h3>${st.today.length ? st.today.map((x) => `<div class="tcc-row"><span class="tcc-dot ${x.state}"></span><span class="tcc-grow"><b>${esc(x.session.name)}</b><small class="muted">${tm(x.start, tz)} – ${tm(x.end, tz)}</small></span>${x.state === 'live' ? `<span class="chip">● Live · <span data-tcd="${x.end}">${cd(x.end - now)}</span></span>` : x.state === 'done' ? '<span class="chip mut">Finished</span>' : `<span class="chip mut">in <span data-tcd="${x.start}">${cd(x.start - now)}</span></span>`}</div>`).join('') : '<p class="small muted" style="margin:6px 0 0">No sessions today.</p>'}</div>
        <div class="tcc-box"><h3>Next high-impact announcement</h3>${nh ? `<div class="tcc-nh"><span class="tcc-line">${flag(nh.currency)}<b>${esc(nh.title)}</b>${SC.isKey(nh) ? '<span class="chip amb">Key</span>' : ''}</span>
            <span class="small muted">${dshort(nh.at, tz)} · ${tm(nh.at, tz)} · ${impChip(nh.impact)}</span><div class="tcc-count"><small class="muted">In</small><b class="num" data-tcd="${new Date(nh.at).getTime()}">${cd(new Date(nh.at) - now)}</b></div>
            <span class="small muted">${[nh.forecast != null && 'Forecast ' + esc(nh.forecast), nh.previous != null && 'Previous ' + esc(nh.previous)].filter(Boolean).join(' · ') || 'No forecast published'}</span></div>`
          : `<p class="small muted" style="margin:6px 0 0">${X.newsMeta && X.newsMeta.stored ? 'No high-impact ' + esc(St.news.currencies.join('/')) + ' event in the next 8 days.' : 'The MT5 calendar has not been uploaded yet.'}</p>`}</div>
      </div>
      <div class="tcc-grid two">
        <div class="tcc-box"><div class="tcc-hrow"><h3>Upcoming economic news</h3><a class="small" href="#news">News</a></div>
          ${up.length ? up.map((e) => { const t = new Date(e.at).getTime(); return `<div class="tcc-row">${flag(e.currency)}<span class="tcc-grow"><b>${esc(e.title)}${SC.isKey(e) ? ' <span class="chip amb">Key</span>' : ''}</b><small class="muted">${dshort(e.at, tz)} ${tm(e.at, tz)} · ${[['Actual', e.actual], ['Forecast', e.forecast], ['Previous', e.previous]].map(([l, v]) => l + ' ' + (v != null ? esc(v) : '—')).join(' · ')}</small></span>${impChip(e.impact)}<span class="small muted num tcc-in">${t > now ? `<span data-tcd="${t}">${cd(t - now)}</span>` : 'Released'}</span></div>`; }).join('')
          : `<p class="small muted" style="margin:6px 0 0">No ${esc(St.news.currencies.join('/'))} high or medium-impact events coming up.</p>`}
          <p class="small muted" style="margin:8px 0 0">Source: MetaTrader 5 economic calendar · last update ${X.newsMeta && X.newsMeta.syncedAt ? new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(X.newsMeta.syncedAt)) : 'not yet'}</p></div>
        <div class="tcc-box"><div class="tcc-hrow"><h3>Preparation checklist</h3><span class="chip ${ticked.size === St.checklist.length && St.checklist.length ? '' : 'mut'}" data-tchkc>${ticked.size}/${St.checklist.length} ready</span></div>
          <small class="muted">For ${tgt ? esc(tgt.session.name.toLowerCase()) : 'today'}</small>
          ${St.checklist.map((t, i) => `<label class="tcc-ci"><input type="checkbox" data-tchk="${i}" ${ticked.has(i) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>
      </div>
      <div class="tcc-box"><div class="tcc-hrow"><h3>Alarm settings</h3><span style="display:flex;gap:8px"><button class="btn sm" data-tx="test">Test alarm</button><a class="btn sm" href="#schedule">All settings</a></span></div>
        <div class="tcc-al"><span>Sound <b>${esc((SC.SOUNDS.find(([k]) => k === A.sound) || [])[1] || '')}</b></span><span>Volume <b>${A.volume}%</b></span><span>Snooze <b>${A.snoozeMin} min</b></span>
          ${St.sessions.filter((s) => s.enabled).map((s) => `<span>${esc(s.name)} <b>${s.prep.on ? s.prep.min + ' min before start' : 'start off'} · ${s.close.on ? s.close.min + ' min before end' : 'end off'}</b></span>`).join('')}
          <span>News alerts <b>${St.news.on ? St.news.before.map((m) => m + 'm').join(', ') + (St.news.atRelease ? ', at release' : '') : 'off'}</b></span>
          <span>Phone notifications from <b>${esc((SC.PUSH.find(([k]) => k === St.push) || [])[1] || '')}</b></span></div></div>
    </section>`;
  }
  function fill(el) {
    el.innerHTML = ccHTML();
    el.querySelectorAll('[data-tchk]').forEach((c) => (c.onchange = () => {
      const St = S(), st = SC.status(St), tgt = st.live || st.next, key = chkKey(tgt ? tgt.day : st.todayKey, tgt ? tgt.session.id : 'general');
      const set = new Set(ls.get(key, [])); const i = Number(c.dataset.tchk); c.checked ? set.add(i) : set.delete(i); ls.set(key, [...set]);
      const ch = el.querySelector('[data-tchkc]'); if (ch) { ch.textContent = `${set.size}/${St.checklist.length} ready`; ch.className = 'chip' + (set.size === St.checklist.length ? '' : ' mut'); }
    }));
    const t = el.querySelector('[data-tx=test]'); if (t) t.onclick = () => X.test();
  }
  X.mount = (el) => { if (!el) return; fill(el); if (!X.data) X.load().then(() => { if (el.isConnected) fill(el); }).catch(() => {}); };

  /* ---------- Account → Schedule & alarms ---------- */
  const CCYS = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD'];
  const opts = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`).join('');
  function settingsHTML() {
    const D = X.data;
    if (!D) return '<div class="card"><p class="muted small" style="margin:0">Loading…</p></div>';
    if (!D.linked) return `<div class="grid"><section class="card s8"><div class="ch"><h2>Connect AF Trading Journal</h2></div>
      <p class="small">TEMPOFX follows the same trading schedule as your AF Trading Journal: one timetable, one set of alarms, one checklist. Change it in either app and both update.</p>
      <ol class="small" style="padding-left:18px"><li>Open <a href="${esc(D.journalUrl)}/#settings/schedule" target="_blank" rel="noopener">AF Trading Journal → Settings → Schedule & alarms</a>.</li><li>Tap <b>Create link key</b> and copy the key.</li><li>Paste it here and tap <b>Connect</b>.</li></ol>
      <div class="field"><label for="tlk">Link key</label><input id="tlk" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="afl_…"></div>
      <div style="margin-top:12px"><button class="btn pri" data-tx="link">Connect</button></div>
      <p class="small muted">The key only lets TEMPOFX read and edit your trading schedule. It cannot see your trades or your password.</p></section></div>`;
    const St = X.draft || SC.clone(D.settings);
    X.draft = St;
    const sess = St.sessions.map((s, i) => `<section class="card s12 tsess" data-i="${i}"><div class="ch"><input class="tname" data-k="name" value="${esc(s.name)}" maxlength="40" aria-label="Session name"><span class="sp"></span><label class="ttog"><input type="checkbox" data-k="enabled" ${s.enabled ? 'checked' : ''}> Session on</label>${St.sessions.length > 1 ? `<button class="btn sm" data-tdel="${i}">Remove</button>` : ''}</div>
      <div class="tform"><div class="field"><label>Starts</label><input type="time" data-k="start" value="${s.start}"></div><div class="field"><label>Ends</label><input type="time" data-k="end" value="${s.end}"></div></div>
      <div class="field" style="margin-top:10px"><label>Trading days</label><div class="tdays">${SC.DAYS.map((d, j) => `<label class="ttog"><input type="checkbox" data-day="${j + 1}" ${s.days.includes(j + 1) ? 'checked' : ''}> ${d}</label>`).join('')}</div></div>
      <div class="tform" style="margin-top:10px">${['prep', 'close'].map((k) => `<div class="field"><label class="ttog"><input type="checkbox" data-trem="${k}:on" ${s[k].on ? 'checked' : ''}> ${k === 'prep' ? 'Preparation reminder' : 'Closing reminder'}</label>
        <span class="small" style="display:flex;gap:6px;align-items:center"><input type="number" min="0" max="120" data-trem="${k}:min" value="${s[k].min}" style="width:80px"> min before ${k === 'prep' ? 'start' : 'end'}</span><textarea rows="3" maxlength="400" data-trem="${k}:text">${esc(s[k].text)}</textarea></div>`).join('')}</div></section>`).join('');
    return `<div class="grid">
      <section class="card s12"><div class="ch"><h2>Shared with AF Trading Journal</h2><span class="sp"></span><span class="chip">● Linked · key …${esc(D.keyHint || '')}</span></div>
        <p class="small muted" style="margin:0">One schedule for both apps. ${D.updated_at ? `Last saved ${new Date(D.updated_at).toLocaleString('en-GB', { timeZone: St.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}${D.updated_by ? ' in ' + (D.updated_by === 'tempofx' ? 'TEMPOFX' : 'AF Trading Journal') : ''}.` : 'Default times until you save.'}</p>
        ${D.error ? `<p class="small" style="color:var(--at)">${esc(D.error)}</p>` : ''}</section>
      ${sess}
      ${St.sessions.length < 6 ? '<div class="s12"><button class="btn" data-tx="add">Add a session</button></div>' : ''}
      <section class="card s6"><div class="ch"><h2>Economic news alerts</h2></div>
        <label class="ttog"><input type="checkbox" id="tnOn" ${St.news.on ? 'checked' : ''}> Alert me before news</label>
        <div class="field" style="margin-top:10px"><label>Currencies</label><div class="tdays">${CCYS.map((c) => `<label class="ttog"><input type="checkbox" data-ccy="${c}" ${St.news.currencies.includes(c) ? 'checked' : ''}> ${c}</label>`).join('')}</div></div>
        <div class="field" style="margin-top:10px"><label>Impact</label><div class="tdays">${SC.IMPACTS.map((x) => `<label class="ttog"><input type="checkbox" data-imp="${x}" ${St.news.impact.includes(x) ? 'checked' : ''}> ${cap(x)}</label>`).join('')}</div></div>
        <div class="field" style="margin-top:10px"><label>When</label><div class="tdays">${[60, 30, 15].map((m) => `<label class="ttog"><input type="checkbox" data-bef="${m}" ${St.news.before.includes(m) ? 'checked' : ''}> ${m} min before</label>`).join('')}<label class="ttog"><input type="checkbox" id="tnAt" ${St.news.atRelease ? 'checked' : ''}> At release</label></div></div>
        <p class="small muted">News alerts are reminders only. They never open, change or close a trade, and the bot's own news filter is a separate setting.</p></section>
      <section class="card s6"><div class="ch"><h2>Alarm sound</h2></div>
        <div class="tform"><div class="field"><label>Sound</label><select id="taS">${opts(SC.SOUNDS, St.alarm.sound)}</select></div><div class="field"><label>Volume <span id="taVv">${St.alarm.volume}%</span></label><input type="range" id="taV" min="0" max="100" step="5" value="${St.alarm.volume}"></div>
          <div class="field"><label>Ring for (seconds)</label><input type="number" id="taR" min="5" max="120" value="${St.alarm.ringSeconds}"></div><div class="field"><label>Snooze (minutes)</label><input type="number" id="taZ" min="1" max="30" value="${St.alarm.snoozeMin}"></div></div>
        <label class="ttog" style="margin-top:10px"><input type="checkbox" id="taVib" ${St.alarm.vibrate ? 'checked' : ''}> Vibrate (phones)</label>
        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-tx="test">Test alarm</button></div>
        <div class="field" style="margin-top:12px"><label>Which app sends phone notifications</label><select id="taP">${opts(SC.PUSH, St.push)}</select></div>
        <p class="small muted">Choose one app so each reminder arrives once. TEMPOFX phone notifications also need <b>Notifications → Phone notifications</b> turned on in TEMPOFX. Both apps still ring while open.</p></section>
      <section class="card s12"><div class="ch"><h2>Preparation checklist</h2></div><textarea id="tchkl" rows="7" maxlength="1800" style="width:100%">${esc(St.checklist.join('\n'))}</textarea><p class="small muted">One item per line.</p></section>
      <div class="s12 tsave"><button class="btn pri" data-tx="save">Save schedule</button> <button class="btn" data-tx="reset">Discard changes</button> <button class="btn dan" data-tx="unlink" style="margin-left:auto">Disconnect</button></div></div>`;
  }
  function collect(el) {
    const St = X.draft; if (!St) return null;
    el.querySelectorAll('.tsess').forEach((f) => {
      const s = St.sessions[Number(f.dataset.i)]; if (!s) return;
      s.name = f.querySelector('[data-k=name]').value.trim() || s.name; s.enabled = f.querySelector('[data-k=enabled]').checked;
      s.start = f.querySelector('[data-k=start]').value; s.end = f.querySelector('[data-k=end]').value;
      s.days = [...f.querySelectorAll('[data-day]')].filter((c) => c.checked).map((c) => Number(c.dataset.day));
      for (const k of ['prep', 'close']) { s[k].on = f.querySelector(`[data-trem="${k}:on"]`).checked; s[k].min = Number(f.querySelector(`[data-trem="${k}:min"]`).value); s[k].text = f.querySelector(`[data-trem="${k}:text"]`).value; }
    });
    const q = (s) => el.querySelector(s);
    if (q('#tnOn')) St.news = { on: q('#tnOn').checked, currencies: [...el.querySelectorAll('[data-ccy]')].filter((c) => c.checked).map((c) => c.dataset.ccy), impact: [...el.querySelectorAll('[data-imp]')].filter((c) => c.checked).map((c) => c.dataset.imp), before: [...el.querySelectorAll('[data-bef]')].filter((c) => c.checked).map((c) => Number(c.dataset.bef)), atRelease: q('#tnAt').checked };
    if (q('#taS')) St.alarm = { sound: q('#taS').value, volume: Number(q('#taV').value), ringSeconds: Number(q('#taR').value), snoozeMin: Number(q('#taZ').value), vibrate: q('#taVib').checked };
    if (q('#taP')) St.push = q('#taP').value;
    if (q('#tchkl')) St.checklist = q('#tchkl').value.split('\n').map((x) => x.trim()).filter(Boolean);
    return St;
  }
  X.mountSettings = (el) => {
    if (!el) return;
    const draw = () => { el.innerHTML = settingsHTML(); wire(); };
    const busy = async (b, fn) => { if (b.disabled) return; const h = b.textContent; b.disabled = true; b.textContent = '…'; try { await fn(); } catch (e) { T().toast(e.message || 'Something went wrong'); } finally { if (b.isConnected) { b.disabled = false; b.textContent = h; } } };
    const wire = () => {
      el.oninput = () => collect(el);
      el.onchange = () => collect(el);
      const v = el.querySelector('#taV'); if (v) v.oninput = () => { el.querySelector('#taVv').textContent = v.value + '%'; };
      const sS = el.querySelector('#taS'); if (sS) sS.onchange = () => { ctx(); const stop = play(sS.value, Number(el.querySelector('#taV').value), 3); setTimeout(stop, 3000); collect(el); };
      el.querySelectorAll('[data-tx]').forEach((b) => (b.onclick = () => {
        const x = b.dataset.tx;
        if (x === 'test') { const St = collect(el); X.test(St ? St.alarm : null); }
        if (x === 'link') busy(b, async () => { const r = await T().api('POST', '/api/schedule/link', { key: el.querySelector('#tlk').value }); X.data = r; X.at = Date.now(); X.draft = null; T().toast('Connected. TEMPOFX now uses your AF Trading Journal schedule.'); draw(); });
        if (x === 'save') busy(b, async () => { const St = collect(el); const r = await T().api('PUT', '/api/schedule', { settings: St }); X.data = r; X.at = Date.now(); X.draft = null; T().toast('Saved. AF Trading Journal uses the same schedule.'); draw(); });
        if (x === 'reset') { X.draft = null; draw(); }
        if (x === 'add') { const St = collect(el); St.sessions.push({ ...SC.clone(SC.DEFAULTS.sessions[1]), id: 'session-' + Date.now().toString(36).slice(-5), name: 'New session', start: '09:00', end: '11:00', prep: { on: true, min: 5, text: 'Your trading session begins soon. Check the news, review your charts and wait for valid setups only. Protect your capital.' }, close: { on: true, min: 5, text: 'Your session is ending. Record your trades, results and lessons in AF Trading Journal.' } }); draw(); }
        if (x === 'unlink') busy(b, async () => { if (!confirm('Disconnect TEMPOFX from your AF Trading Journal schedule?')) return; await T().api('DELETE', '/api/schedule/link'); X.data = null; X.draft = null; await X.load(true); draw(); });
      }));
      el.querySelectorAll('[data-tdel]').forEach((b) => (b.onclick = () => { const St = collect(el); St.sessions.splice(Number(b.dataset.tdel), 1); draw(); }));
    };
    draw();
    if (!X.data || Date.now() - X.at > 30000) X.load(true).then(() => { if (el.isConnected && !el.contains(document.activeElement)) draw(); }).catch((e) => T().toast(e.message));
  };
})();
