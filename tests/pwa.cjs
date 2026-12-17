/* eslint-disable @typescript-eslint/no-require-imports */
// PWA (fase 10): manifest válido y completo, iconos presentes en disco con el
// tamaño declarado, y service worker que nunca cachea /api ni POST y que
// atiende push/notificationclick/pushsubscriptionchange.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// --- Manifest ---
const manifest = JSON.parse(read('public/manifest.webmanifest'));
assert.equal(manifest.name, 'Staff Taximés');
assert.ok(manifest.short_name, 'short_name');
assert.equal(manifest.id, '/');
assert.equal(manifest.scope, '/');
assert.equal(manifest.start_url, '/');
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.orientation, 'portrait');
assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/i, 'theme_color corporativo');
assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i, 'background_color');
assert.equal(manifest.lang, 'es');
assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'iconos any + maskable');

// Sin shortcuts: la app aún no lee ?section= (workspace.tsx), así que un
// shortcut apuntaría a Inicio. Cuando lo soporte, añadirlos y probarlos aquí.
assert.equal(manifest.shortcuts, undefined, 'sin shortcuts rotos mientras no haya ?section=');

// --- Iconos: existen, son PNG y miden lo declarado ---
function pngSize(file) {
  const buf = fs.readFileSync(file);
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], file + ' es PNG');
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)]; // IHDR width/height
}
const purposes = new Set();
for (const icon of manifest.icons) {
  assert.ok(icon.src.startsWith('/'), 'src absoluto: ' + icon.src);
  const file = path.join(root, 'public', icon.src);
  assert.ok(fs.existsSync(file), 'existe ' + icon.src);
  const [w, h] = pngSize(file);
  assert.equal(icon.sizes, `${w}x${h}`, icon.src + ' mide lo declarado');
  assert.equal(icon.type, 'image/png');
  purposes.add(icon.purpose);
}
assert.ok(purposes.has('any'), 'icono purpose any');
assert.ok(purposes.has('maskable'), 'icono purpose maskable');
assert.ok(manifest.icons.some((i) => i.purpose === 'any' && i.sizes === '192x192'), 'any 192');
assert.ok(manifest.icons.some((i) => i.purpose === 'any' && i.sizes === '512x512'), 'any 512');
assert.ok(manifest.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'), 'maskable 512');

// --- Service worker ---
const sw = read('public/sw.js');
new Function(sw.replace(/'use strict';/, '')); // sintaxis válida (no se ejecuta)
assert.match(sw, /CACHE_VERSION\s*=\s*'taximes-shell-/, 'caché versionada');
assert.match(sw, /addEventListener\('install'/, 'handler install');
assert.match(sw, /addEventListener\('activate'/, 'handler activate');
assert.match(sw, /caches\.delete/, 'activate limpia cachés antiguas');
assert.match(sw, /addEventListener\('fetch'/, 'handler fetch');
assert.match(sw, /request\.method !== 'GET'/, 'solo GET: POST nunca se intercepta');
assert.match(sw, /pathname\.indexOf\('\/api\/'\) === 0/, '/api/* excluido de caché');
assert.match(sw, /url\.origin !== self\.location\.origin/, 'externos (Supabase) sin caché');
assert.match(sw, /request\.mode === 'navigate'/, 'navegación network-first');
assert.match(sw, /Sense connexió/, 'página offline ES/CA');
// El precache es solo shell público: nada de /api ni datos.
const shell = sw.match(/SHELL_ASSETS\s*=\s*\[([\s\S]*?)\]/)[1];
assert.ok(!shell.includes('/api/'), 'precache sin /api');
for (const asset of ['/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/taximes-logo.png']) {
  assert.ok(shell.includes(`'${asset}'`), 'precache incluye ' + asset);
  assert.ok(fs.existsSync(path.join(root, 'public', asset)), 'existe en disco ' + asset);
}
// Push completo.
assert.match(sw, /addEventListener\('push'/, 'handler push');
assert.match(sw, /showNotification/, 'push muestra notificación');
assert.match(sw, /addEventListener\('notificationclick'/, 'handler notificationclick');
assert.match(sw, /openWindow|clients\.matchAll/, 'click abre/enfoca la URL');
assert.match(sw, /addEventListener\('pushsubscriptionchange'/, 'handler pushsubscriptionchange');
assert.match(sw, /postMessage/, 'pushsubscriptionchange avisa a las ventanas');

// --- Layout: metas PWA sin romper tema por horario ni Navidad ---
const layout = read('app/layout.tsx');
assert.match(layout, /manifest: "\/manifest\.webmanifest"/, 'layout enlaza el manifest');
assert.match(layout, /appleWebApp: \{ capable: true/, 'apple-mobile-web-app-capable');
assert.match(layout, /statusBarStyle: "black"/, 'status bar iOS');
assert.match(layout, /prefers-color-scheme: light/, 'theme-color claro por media');
assert.match(layout, /prefers-color-scheme: dark/, 'theme-color oscuro por media');
assert.match(layout, /Europe\/Madrid/, 'tema por horario intacto');
assert.match(layout, /ChristmasSeason/, 'Navidad intacta');

console.log('PASS: manifest completo (id/scope/standalone/portrait, any+maskable 192/512 en disco), SW sin caché de /api ni POST con offline ES/CA y push/notificationclick/pushsubscriptionchange, layout con theme-color claro/oscuro y apple-capable.');
