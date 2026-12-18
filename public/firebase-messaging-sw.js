/* eslint-disable no-undef */
// Firebase Cloud Messaging background notification handler for Six-7 PWA / TWA
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'Six-7', body: event.data.text() } };
  }

  const notification = payload.notification || {};
  const title = notification.title || 'Six-7 Speed Math';
  const options = {
    body: notification.body || 'Your brain misses a 60s math rush — come beat your high score!',
    icon: '/pwa-192x192.png',
    badge: '/pwa-64x64.png',
    data: {
      url: notification.click_action || '/',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
