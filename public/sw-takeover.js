/*
 * ADR-064. Runs inside a newly installed service worker, before it takes over.
 *
 * Copies from before ADR-064 never tell a waiting update to start, so it waited until every
 * tab was closed. Ask each open page whether it looks after updates itself. If one doesn't
 * answer, it is one of those: take over, and it reloads itself, as it was always meant to.
 * Pages that do answer pick their own moment, so a form is never cut off.
 */
const answers = (client) =>
  new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => resolve(true)
    setTimeout(() => resolve(false), 3000)
    client.postMessage({ type: 'WHO_UPDATES' }, [channel.port2])
  })

self.addEventListener('install', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (pages) => {
      const all = await Promise.all(pages.map(answers))
      if (all.includes(false)) await self.skipWaiting()
    }),
  )
})
