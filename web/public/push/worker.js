/*
 * Ismou's notifications in the browser. Its scope is `/push/`: it controls no page and caches
 * nothing. It shows what the core sends and opens its address on a click.
 */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (event) => {
  const message = event.data?.json();
  if (!message) return;
  const { title, body, url, tag, iconUrl } = message;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: iconUrl,
      data: { url },
      ...(tag && { tag }),
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
