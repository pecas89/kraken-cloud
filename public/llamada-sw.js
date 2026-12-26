// Avisa al móvil cuando Anastasia le busca: sonando, o como un mensaje si él lo prefiere. El aviso no lleva el motivo: se lo cuenta ella al abrir.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const LLAMADA = ['Anastasia te llama', { body: 'Toca para contestar', icon: '/assets/anastasia-icono-192.png', tag: 'llamada', renotify: true, requireInteraction: true,
  vibrate: [600, 400, 600, 400, 600, 400, 600], actions: [{ action: 'contestar', title: 'Contestar' }, { action: 'no', title: 'Ahora no' }], data: 'contesta' }];
const MENSAJE = ['Anastasia', { body: 'Te ha escrito', icon: '/assets/anastasia-icono-192.png', tag: 'mensaje', renotify: true, vibrate: [120], data: 'escribe' }];
// La página deja aquí cómo prefiere él que le busque
const comoBusca = () => self.caches.open('anastasia').then(c => c.match('/busca')).then(r => r ? r.text() : '').catch(() => '');
self.addEventListener('push', e => e.waitUntil(comoBusca().then(b => self.registration.showNotification(...(b === 'mensaje' ? MENSAJE : LLAMADA)))));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  if (e.action === 'no') return;
  const que = e.notification.data === 'escribe' ? 'escribe' : 'contesta';
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => {
    const c = cs.find(x => new URL(x.url).pathname.startsWith('/llamada'));
    if (!c) return self.clients.openWindow('/llamada?' + que + '=1');
    c.postMessage(que);
    return c.focus();
  }));
});
