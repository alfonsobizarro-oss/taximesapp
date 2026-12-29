/* Staff Taximés — service worker (PWA, fase 10).
 *
 * Prudencia con datos privados:
 * - Solo se precachea el "shell" público: manifest, iconos, favicon y logo.
 * - NUNCA se cachea /api/*, ni ninguna respuesta con datos de la app, ni POST.
 * - La navegación es network-first; sin conexión se sirve una página offline
 *   inline (ES/CA) generada aquí, sin datos.
 * - Todo lo demás (GET del mismo origen que no sea shell) va a red sin caché.
 *
 * Push: muestra la notificación del payload y al tocarla abre/enfoca la URL.
 * Sin claves VAPID todavía no hay suscripción posible desde el cliente; el
 * handler de pushsubscriptionchange re-suscribe con la clave de la suscripción
 * anterior si existe y avisa a las ventanas abiertas para que la registren.
 */
'use strict';

var CACHE_VERSION = 'taximes-shell-v9-2026-12-29';
var SHELL_ASSETS = [
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
  '/favicon.svg',
  '/taximes-logo.png'
];

function offlinePage() {
  var html = '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="theme-color" content="#050507"><title>Staff Taximés</title></head>' +
    '<body style="margin:0;font:18px Arial,Helvetica,sans-serif;padding:40px 24px;' +
    'background:#050507;color:#f4f1f7;text-align:center">' +
    '<img src="/icon-192.png" alt="" width="96" height="96" style="border-radius:20px">' +
    '<h1 style="font-size:26px">Staff Taximés</h1>' +
    '<p>Sin conexión / Sense connexió</p>' +
    '<p style="color:#b6acbf;font-size:16px">Conéctate a Internet para consultar los datos actualizados.<br>' +
    'Connecta’t a Internet per consultar les dades actualitzades.</p>' +
    '<button onclick="location.reload()" style="font:inherit;font-size:16px;padding:12px 22px;' +
    'border:0;border-radius:8px;background:#bf006e;color:#fff;cursor:pointer">' +
    'Reintentar / Torna-ho a provar</button></body></html>';
  return new Response(html, { headers: { 'Content-Type': 'text/html;charset=utf-8' } });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      // Un asset que falle no debe tumbar la instalación entera.
      return Promise.all(SHELL_ASSETS.map(function (url) {
        return cache.add(url).catch(function () { /* se pedirá a red cuando haga falta */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys
        .filter(function (key) { return key.indexOf('taximes-shell-') === 0 && key !== CACHE_VERSION; })
        .map(function (key) { return caches.delete(key); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return; // POST y demás: nunca interceptar ni cachear.
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase y externos: directos a red.
  if (url.pathname.indexOf('/api/') === 0) return; // Datos privados: nunca caché.

  if (request.mode === 'navigate') {
    // Network-first: el HTML nunca sale de una copia vieja que apunte a
    // chunks con hash de un despliegue anterior (el servidor ya manda
    // Cache-Control: no-cache en el HTML). OJO: nada de pasar init a fetch()
    // con una petición navigate: construir ese Request lanza TypeError
    // («Cannot construct a Request with a Request whose mode is 'navigate'
    // and a non-empty RequestInit») y la navegación muere en la pantalla
    // «This page couldn't load» — fue el fallo de la v8 en el iPhone.
    // Offline solo como último recurso.
    event.respondWith(
      fetch(request).catch(function () { return offlinePage(); })
    );
    return;
  }

  if (url.pathname.indexOf('/_next/static/') === 0) {
    // Chunks con hash: inmutables, los cachea el navegador por HTTP
    // (max-age largo + immutable), aquí no guardamos copia. Si el servidor
    // ya no tiene ese hash (página de la versión anterior reanudada tras un
    // despliegue), avisamos a la ventana para que se autorrecupere recargando
    // una vez, en vez de quedarse en la pantalla de error.
    event.respondWith(
      fetch(request).then(function (response) {
        if (response && (response.status === 404 || response.status === 410)) {
          event.waitUntil(
            self.clients.matchAll({ type: 'window', includeUncontrolled: true })
              .then(function (clients) {
                clients.forEach(function (client) {
                  client.postMessage({ type: 'taximes:chunk-missing', url: url.pathname });
                });
              })
              .catch(function () {})
          );
        }
        return response;
      })
    );
    return;
  }

  if (SHELL_ASSETS.indexOf(url.pathname) !== -1) {
    // Shell público: cache-first y refresco en segundo plano.
    event.respondWith(
      caches.open(CACHE_VERSION).then(function (cache) {
        return cache.match(url.pathname).then(function (cached) {
          var network = fetch(request).then(function (response) {
            if (response && response.ok) cache.put(url.pathname, response.clone());
            return response;
          }).catch(function () { return cached; });
          return cached || network;
        });
      })
    );
  }
  // Resto de GET del mismo origen (JS/CSS con hash, fotos de vehículos…):
  // sin respondWith, el navegador va a red y no guardamos nada.
});

/* ---- Push (avisos al móvil) ---- */

// Solo rutas del mismo origen: un payload no puede mandar a un sitio externo.
function safePath(value) {
  if (typeof value !== 'string' || !value) return '/';
  try {
    var url = new URL(value, self.location.origin);
    if (url.origin !== self.location.origin) return '/';
    return url.pathname + url.search + url.hash;
  } catch (e) {
    return '/';
  }
}

self.addEventListener('push', function (event) {
  var payload = {};
  if (event.data) {
    try { payload = event.data.json() || {}; }
    catch (e) { payload = { body: event.data.text() }; }
  }
  var title = typeof payload.title === 'string' && payload.title ? payload.title : 'Staff Taximés';
  var options = {
    body: typeof payload.body === 'string' ? payload.body : '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    lang: payload.lang === 'ca' ? 'ca' : 'es',
    tag: typeof payload.tag === 'string' && payload.tag ? payload.tag : undefined,
    renotify: !!payload.tag,
    data: { url: safePath(payload.url) }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var target = safePath(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
      for (var i = 0; i < clients.length; i++) {
        var client = clients[i];
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          if ('navigate' in client) client.navigate(target).catch(function () {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return undefined;
    })
  );
});

self.addEventListener('pushsubscriptionchange', function (event) {
  // Sin VAPID configurado en el cliente no podemos crear una suscripción nueva
  // de la nada. Si la suscripción anterior llevaba applicationServerKey, se
  // re-suscribe con la misma clave y se avisa a las ventanas para que envíen
  // la suscripción nueva al servidor; si no, solo se avisa.
  var key = event.oldSubscription && event.oldSubscription.options
    ? event.oldSubscription.options.applicationServerKey
    : (event.newSubscription && event.newSubscription.options
      ? event.newSubscription.options.applicationServerKey
      : null);
  var resubscribe = key
    ? self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
        .catch(function () { return null; })
    : Promise.resolve(event.newSubscription || null);
  event.waitUntil(resubscribe.then(function (subscription) {
    return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
      clients.forEach(function (client) {
        client.postMessage({
          type: 'taximes:pushsubscriptionchange',
          subscription: subscription ? subscription.toJSON() : null
        });
      });
    });
  }));
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'taximes:skip-waiting') self.skipWaiting();
});
