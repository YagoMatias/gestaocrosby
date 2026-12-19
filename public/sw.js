// ============================================================================
// SERVICE WORKER DO HEADCOACH (Yago, 19/12/2026) — só NOTIFICAÇÃO PUSH.
// Não guarda nada em cache (a tela sempre vem nova do servidor).
// O push chega da API (services/hcPush.js) com { title, body, url, tag };
// tocar na notificação abre (ou traz para a frente) o HeadCoach na url.
// ============================================================================
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || 'HeadCoach', {
      body: d.body || '',
      icon: '/icone-hc-192.png',
      badge: '/icone-hc-192.png',
      tag: d.tag || undefined,
      data: { url: d.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
      const aberta = lista.find((c) => c.url.startsWith(self.location.origin));
      if (aberta) return aberta.focus().then((c) => (c && 'navigate' in c ? c.navigate(url) : c));
      return self.clients.openWindow(url);
    }),
  );
});
