// TEMPOFX service worker: makes the app installable and loads the shell fast.
// Account data (/api/) is never cached.
const CACHE = 'tempofx-v42';
const SHELL = ['/', '/styles.css?v=21', '/app.js?v=21', '/analytics.js?v=21', '/schedule.js?v=42', '/schedule-ui.js?v=42', '/theme.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/fonts/fira-sans-Regular.woff', '/fonts/fira-sans-SemiBold.woff', '/fonts/fira-sans-ExtraBold.woff'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Network first, so updates show at once; fall back to the cached shell when offline.
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match('/') : undefined)))
  );
});

// Phone notifications sent by TEMPOFX (trade alerts, risk limits, MT5 connection, reports, trading-schedule alarms and news alerts).
const ALARM_KINDS = ['prep', 'close', 'news', 'snooze'];
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'TEMPOFX', body: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    if (ALARM_KINDS.includes(d.kind)) {
      // App open on screen: it rings the alarm itself (sound, snooze, dismiss).
      const wins = (await clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((w) => w.visibilityState === 'visible');
      if (wins.length) { wins.forEach((w) => w.postMessage({ type: 'alarm', msg: d })); return; }
    }
    const alarm = ALARM_KINDS.includes(d.kind);
    await self.registration.showNotification(d.title || 'TEMPOFX', {
      body: d.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: d.tag || undefined, renotify: alarm, requireInteraction: alarm,
      vibrate: alarm && d.vibrate !== false ? [400, 200, 400, 200, 400] : undefined,
      data: { url: d.url || '/#notifications', title: d.title, body: d.body, snoozeMin: d.snoozeMin || 5, kind: d.kind },
      actions: alarm ? [{ action: 'snooze', title: `Snooze ${d.snoozeMin || 5} min` }, { action: 'dismiss', title: 'Dismiss' }] : [],
    });
  })());
});
self.addEventListener('notificationclick', (e) => {
  const d = e.notification.data || {};
  e.notification.close();
  if (e.action === 'dismiss') return;
  if (e.action === 'snooze') {
    e.waitUntil(fetch('/api/schedule/snooze', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: String(d.title || 'Trading alarm').replace(/^⏰ /, ''), body: d.body || '', minutes: d.snoozeMin || 5 }) }).catch(() => {}));
    return;
  }
  const url = d.url || '/#notifications';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { if ('navigate' in c) c.navigate(url).catch(() => {}); return c.focus(); } }
    return clients.openWindow(url);
  }));
});
