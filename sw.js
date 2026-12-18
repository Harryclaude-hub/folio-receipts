// Service Worker: App-Dateien aus dem Netz, der Zwischenspeicher dient nur als Ersatz (offline).
// Die Belege selbst liegen in IndexedDB und werden hier nie angefasst.
const FASSUNG = 'folio-v3';
const DATEIEN = [
  './', './index.html', './stil.css', './manifest.webmanifest',
  './js/app.js', './js/rechnen.js', './js/speicher.js', './js/zugang.js', './js/konfig.js',
  './js/foto.js', './js/ui.js', './js/export.js', './js/pdf.js', './js/zip.js', './js/theme.js',
  './js/symbole.js', './js/auswertung.js', './js/krypto.js', './js/zustand.js', './js/diagramm.js',
  './js/dashboard.js', './js/editor.js', './js/uebertragung.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(FASSUNG).then((c) => c.addAll(DATEIEN)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== FASSUNG).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) { const kopie = r.clone(); caches.open(FASSUNG).then((c) => c.put(e.request, kopie)); }
        return r;
      })
      .catch(() => caches.match(e.request).then((t) => t || caches.match('./index.html'))),
  );
});
