/// <reference lib="webworker" />
// Service worker: precaches the app shell (as the generated worker did) and shows Web Push reminders.
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

// App shell only. Never cache /api responses: they hold decrypted journal entries.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api(\/|$)/, /^\/health$/, /^\/docs/, /^\/redoc/, /^\/openapi\.json$/],
  }),
);

self.skipWaiting();
clientsClaim();

interface PushPayload {
  title: string;
  body: string;
  /** App-relative link to open on tap. */
  url: string;
  /** Rule name; a newer reminder of the same rule replaces the older one. */
  tag: string;
}

function parsePayload(event: PushEvent): PushPayload {
  const fallback: PushPayload = { title: 'Journal', body: '', url: '/', tag: 'journal' };
  try {
    return { ...fallback, ...(event.data?.json() as Partial<PushPayload>) };
  } catch {
    return { ...fallback, body: event.data?.text() ?? '' };
  }
}

self.addEventListener('push', (event: PushEvent) => {
  const payload = parsePayload(event);
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      data: { url: payload.url },
    }),
  );
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
  const data = event.notification.data as { url?: unknown } | null;
  // an app route such as /day/2026-12-20?checkin=morning; anything else opens the home page
  const route = typeof data?.url === 'string' && /^\/(?!\/)/.test(data.url) ? data.url : '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) {
        // the app routes in place (ServiceWorkerNavigation), so an open editor is not reloaded
        open.postMessage({ type: 'navigate', url: route });
        await open.focus();
        return;
      }
      // hash router: routes live after /#
      await self.clients.openWindow(`${self.location.origin}/#${route}`);
    })(),
  );
});
