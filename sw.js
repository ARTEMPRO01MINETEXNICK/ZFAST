// Zchat service worker: уведомления в браузере и на iPhone (PWA с экрана «Домой»).
// Кэширования здесь нет специально — чтобы обновления сайта приезжали сразу.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

// Web Push с сервера (если когда-нибудь будет подключён): {"title":"...","body":"...","tag":"...","icon":"..."}
self.addEventListener('push', function (event) {
    var data = {};
    try { data = event.data ? event.data.json() : {}; } catch (e) { try { data = { body: event.data.text() }; } catch (e2) {} }
    var title = data.title || 'Zchat';
    event.waitUntil(self.registration.showNotification(title, {
        body: data.body || 'Новое сообщение',
        tag: data.tag || 'zchat',
        renotify: true,
        icon: data.icon || 'icon-192.png',
        badge: 'icon-192.png',
        data: { chat: data.tag || '' }
    }));
});

// Тап по уведомлению — открываем/фокусируем приложение.
self.addEventListener('notificationclick', function (event) {
    event.notification.close();
    event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
        for (var i = 0; i < list.length; i++) {
            if ('focus' in list[i]) return list[i].focus();
        }
        if (self.clients.openWindow) return self.clients.openWindow('./');
    }));
});
