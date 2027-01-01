/* sw.js - service worker del baldOcchiale: fa funzionare l'app anche senza rete.
   La copia salvata e' legata al numero di versione (js/config.js): con una versione nuova quella vecchia si elimina.
   Terreno e vette NON passano da qui: li salva js/data.js nella memoria IndexedDB del telefono.

   FILE NUOVO o tolto: aggiornare l'elenco qui sotto. */
importScripts('js/config.js');

const NOME = CONFIG.id + '-v', CACHE = NOME + CONFIG.versione;
const ASSETS = [
  './',
  './index.html',
  './manualebaldocchiale.html',
  './css/manuale.css?v=1.01.055',
  './js/manualebaldocchiale.js?v=1.01.055',
  './js/manuale.js?v=1.01.055',
  './js/avvia.js?v=1.01.055',
  './css/baldocchiale.css?v=1.01.055',
  './css/sky.css?v=1.01.055',
  './js/config.js?v=1.01.055',
  './js/comune.js?v=1.01.055',
  './js/chiusura.js?v=1.01.055',
  './js/splash.js?v=1.01.055',
  './js/i18n.js?v=1.01.055',
  './js/data.js?v=1.01.055',
  './js/declinazione.js?v=1.01.055',
  './js/sensors.js?v=1.01.055',
  './js/immagine.js?v=1.01.055',
  './js/baldocchiale.js?v=1.01.055',
  './manifest.webmanifest',
  './img/icon.svg?v=1.01.055',
  './img/icon-180.png?v=1.01.055',
  './img/icon-192.png?v=1.01.055',
  './img/icon-192.png',
  './img/icon-512.png?v=1.01.055',
  './img/icon-512-maskable.png?v=1.01.055'
];
/* 'reload' e 'no-cache': pagine e file si chiedono sempre al sito, senza fidarsi della copia del browser.
   Una pagina vecchia con stili e script nuovi non funziona: resta vuota. */
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(NOME) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'manual' }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
    return;
  }
  e.respondWith(caches.match(req).then(r => r || fetch(req)));
});
