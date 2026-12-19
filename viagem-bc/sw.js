/* Service worker: funciona offline depois do primeiro acesso. Troque VERSAO ao publicar mudanças no código. */
const VERSAO = 'bc2627-v2';
const APP = [
  './', 'index.html', 'styles.css', 'app.js', 'data.json', 'manifest.webmanifest',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/images/layers.png', 'vendor/images/layers-2x.png',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];
const TILES = 'bc2627-tiles';
const MAX_TILES = 2500;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(APP)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO && k !== TILES).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trimTiles() {
  const c = await caches.open(TILES); const ks = await c.keys();
  if (ks.length > MAX_TILES) for (const k of ks.slice(0, ks.length - MAX_TILES)) await c.delete(k);
}

self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Pedaços do mapa (OpenStreetMap): guarda os que você já viu, para usar offline.
  if (url.hostname.endsWith('tile.openstreetmap.org')) {
    e.respondWith(caches.open(TILES).then(async (c) => {
      const hit = await c.match(req); if (hit) return hit;
      try { const res = await fetch(req); if (res.ok || res.type === 'opaque') { c.put(req, res.clone()); trimTiles(); } return res; }
      catch { return new Response('', { status: 504 }); }
    }));
    return;
  }
  if (url.origin !== location.origin) return;

  // data.json: tenta a rede primeiro (pega suas edições), cai no cache se estiver offline.
  if (url.pathname.endsWith('/data.json')) {
    e.respondWith(fetch(req).then((res) => { const cp = res.clone(); caches.open(VERSAO).then((c) => c.put('data.json', cp)); return res; })
      .catch(() => caches.match('data.json')));
    return;
  }
  // Resto do app: cache primeiro, atualiza em segundo plano.
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    const net = fetch(req).then((res) => { if (res.ok) { const cp = res.clone(); caches.open(VERSAO).then((c) => c.put(req, cp)); } return res; }).catch(() => hit || caches.match('index.html'));
    return hit || net;
  }));
});
