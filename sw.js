// Service worker : application utilisable hors connexion et mise à jour automatique.
// À CHAQUE PUBLICATION : augmenter VERSION (et VERSION_APP dans js/app.js). Le navigateur détecte le changement
// de ce fichier, installe la nouvelle version en arrière-plan et l'application se recharge d'elle-même.
const VERSION = '1.1.0';
const CACHE = 'tickets-gc-' + VERSION;
const FICHIERS = [
  './', 'index.html', 'aide.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/format.js', 'js/stockage.js', 'js/photos.js', 'js/configuration.js', 'js/qr.js', 'js/vendor/jsQR.js',
  'icones/icone-192.png', 'icones/icone-512.png', 'icones/icone-maskable-512.png', 'icones/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(cles => Promise.all(cles.filter(c => c.startsWith('tickets-gc-') && c !== CACHE).map(c => caches.delete(c))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;   // l'envoi (POST Google) n'est jamais intercepté
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r ?? fetch(req)));
});
