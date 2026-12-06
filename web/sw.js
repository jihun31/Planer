// Planner 휴대폰 웹앱 서비스 워커 (docs/web-app.md). 웹앱 배포본(dist-web)에만 들어간다.
// - 홈 화면 앱: 화면 주소는 인터넷에서 먼저 받고, 끊겼을 때만 마지막으로 받은 화면을 보여 준다.
// - 푸시: 봇(bot/push.py)이 FCM 데이터 메시지 {title, body, view}를 보내면 알림을 띄우고, 누르면 그 화면을 연다.
const SHELL_CACHE = 'planer-shell-v1';
const SHELL_URL = '/index.html';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== SHELL_CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.mode !== 'navigate' || new URL(request.url).pathname.startsWith('/__/')) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(SHELL_CACHE);
        await cache.put(SHELL_URL, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await caches.match(SHELL_URL);
      if (cached) return cached;
      throw error;
    }
  })());
});

// FCM은 받은 메시지를 {data: {...}, from, fcmMessageId} 모양으로 넘긴다
function readPush(event) {
  try {
    const payload = event.data ? event.data.json() : {};
    return payload.data || payload;
  } catch {
    return {};
  }
}

self.addEventListener('push', event => {
  const data = readPush(event);
  const title = data.title || 'Planner';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'planer-checkin',
    renotify: true,
    data: { view: data.view || '' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const view = event.notification.data?.view || '';
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (open) {
      await open.focus();
      if (view) open.postMessage({ type: 'planer:open', view });
      return;
    }
    await self.clients.openWindow(view ? `/?open=${encodeURIComponent(view)}` : '/');
  })());
});
