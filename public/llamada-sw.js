// Hace sonar el móvil cuando llama Anastasia. El aviso no lleva el motivo: se lo cuenta ella al contestar.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('Anastasia te llama', {
  body: 'Toca para contestar', icon: '/assets/anastasia-icono-192.png', tag: 'llamada', renotify: true, requireInteraction: true,
  vibrate: [600, 400, 600, 400, 600, 400, 600], actions: [{ action: 'contestar', title: 'Contestar' }, { action: 'no', title: 'Ahora no' }]
})));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  if (e.action === 'no') return;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => {
    const c = cs.find(x => new URL(x.url).pathname.startsWith('/llamada'));
    if (!c) return self.clients.openWindow('/llamada?contesta=1');
    c.postMessage('contesta');
    return c.focus();
  }));
});
