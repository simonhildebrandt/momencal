// Service worker: makes the app installable and shows push notifications.

async function handlePush(event) {
  try {
    const data = event.data?.json() ?? {}
    await self.registration.showNotification(data.title ?? 'momencal', {
      body: data.body ?? '',
      icon: data.icon ?? '/icon-192.png',
      // Same tag replaces the earlier notification (e.g. several votes in a row).
      tag: data.tag,
      renotify: !!data.tag,
      data: { url: data.url ?? '/' },
    })
  } catch (err) {
    console.error('[sw] push handler failed:', err)
  }
}

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  event.waitUntil(handlePush(event))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url ?? '/'
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find(w => new URL(w.url).origin === self.location.origin)
    if (existing) {
      await existing.focus()
      return existing.navigate(url)
    }
    return self.clients.openWindow(url)
  })())
})
