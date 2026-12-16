// Parte del service worker (vite.config.ts, workbox.importScripts): tocar la notificación de un pedido lo abre.
self.addEventListener("notificationclick", event => {
  event.notification.close()
  const url = event.notification.data?.url ?? "/pedidos"
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async ([app]) => {
      if (!app) return self.clients.openWindow(url)
      // La app abierta navega sola, sin recargarse (components/layout/order-alerts.tsx).
      app.postMessage({ openUrl: url })
      return app.focus()
    }),
  )
})
