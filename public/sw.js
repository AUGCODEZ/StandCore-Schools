// StandCore Schools — Web Push Service Worker
// Handles incoming Web Push notifications and focuses/opens matching app windows on click.

self.addEventListener('push', (event) => {
  let payload = {
    title: 'StandCore Schools',
    body: 'You have a new campus notification.',
    url: '/dashboard',
    tag: 'standcore-alert',
    actions: [],
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title:
            typeof parsed.title === 'string' && parsed.title.trim()
              ? parsed.title.trim()
              : payload.title,
          body:
            typeof parsed.body === 'string' && parsed.body.trim()
              ? parsed.body.trim()
              : payload.body,
          url:
            typeof parsed.url === 'string' && parsed.url.trim()
              ? parsed.url.trim()
              : payload.url,
          tag:
            typeof parsed.tag === 'string' && parsed.tag.trim()
              ? parsed.tag.trim()
              : payload.tag,
          actions: Array.isArray(parsed.actions) ? parsed.actions : [],
        };
      }
    } catch {
      const fallbackText = event.data.text();
      if (typeof fallbackText === 'string' && fallbackText.trim()) {
        payload.body = fallbackText.trim();
      }
    }
  }

  const options = {
    body: payload.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: payload.url },
    tag: payload.tag,
    renotify: true,
    actions: payload.actions,
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') {
    return;
  }

  const rawUrl =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/dashboard';

  let targetUrl = new URL('/dashboard', self.location.origin).href;
  try {
    const resolved = new URL(rawUrl, self.location.origin);
    if (resolved.origin === self.location.origin) {
      targetUrl = resolved.href;
    }
  } catch {
    // Keep default origin dashboard URL on malformed notification URLs.
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (
            client &&
            typeof client.url === 'string' &&
            client.url.startsWith(self.location.origin)
          ) {
            if (client.url !== targetUrl && typeof client.navigate === 'function') {
              return client.navigate(targetUrl).then((navigated) => {
                if (navigated && typeof navigated.focus === 'function') {
                  return navigated.focus();
                }
                return client.focus();
              });
            }
            if (typeof client.focus === 'function') {
              return client.focus();
            }
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});