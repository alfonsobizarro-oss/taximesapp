/* Staff Taximés — service worker «kill switch» v10 (2026-12-29).
 *
 * La v8 rompía toda navegación en clientes ya instalados (fetch con init
 * sobre una petición navigate) y la v9 no llegaba a esos clientes porque
 * la navegación moría antes de que la app pudiera pedir la actualización.
 * Este SW no intercepta nada: al activarse borra las cachés taximes-*,
 * se desregistra y recarga las ventanas abiertas para que entren limpias,
 * ya sin service worker. La app NO vuelve a registrar /sw.js por ahora
 * (push en pausa); cuando se reactive será con una versión nueva y
 * probada también sobre clientes con SW anterior.
 */
'use strict';

self.addEventListener('install', function (event) {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys
          .filter(function (key) { return key.indexOf('taximes-') === 0; })
          .map(function (key) { return caches.delete(key); }));
      })
      .catch(function () {})
      .then(function () { return self.registration.unregister(); })
      .catch(function () {})
      .then(function () {
        return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      })
      .then(function (clients) {
        clients.forEach(function (client) {
          try {
            var url = new URL(client.url);
            if (url.origin === self.location.origin && 'navigate' in client) {
              client.navigate('/?rescatado=10').catch(function () {});
            }
          } catch (e) { /* ventana no navegable: entrará limpia al reabrir */ }
        });
      })
      .catch(function () {})
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'taximes:skip-waiting') self.skipWaiting();
});
