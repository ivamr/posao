// Service worker za "Provjera" - omogućuje rad bez interneta.
// Kad mijenjaš popis biblioteka ispod, povećaj broj verzije u CACHE.
const CACHE = 'provjera-v2';

const PAGE = './index-7.html';
const CORE = [PAGE, './manifest.json'];

const LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html5-qrcode/2.3.8/html5-qrcode.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jsbarcode/3.12.3/JsBarcode.all.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js',
  'https://unpkg.com/docx@8.5.0/build/index.js',
  'https://ivamr.github.io/posao/duocom.png',
];

const FONT_CSS = 'https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=DM+Sans:wght@300;400;500;600&display=swap';

async function cacheUrl(cache, url) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (res && res.ok) { await cache.put(url, res); return res; }
    return null; // 404 itd. se ne sprema
  } catch (e) {}
  try {
    // rezervno: neprozirni odgovor (radi za <script> i slike)
    const res = await fetch(url, { mode: 'no-cors' });
    if (res && res.type === 'opaque') await cache.put(url, res);
  } catch (e) {}
  return null;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled(CORE.map(u => cacheUrl(cache, u)));
    await Promise.allSettled(LIBS.map(u => cacheUrl(cache, u)));
    // Google Fonts: spremi CSS i datoteke fontova koje CSS spominje
    try {
      const res = await cacheUrl(cache, FONT_CSS);
      if (res) {
        const css = await res.clone().text();
        const urls = [...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]);
        await Promise.allSettled(urls.map(u => cacheUrl(cache, u)));
      }
    } catch (e) {}
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Stranica: prvo mreža (da uvijek dobiješ najnoviju verziju), ali ako mreže nema
// ili je presporo (>2.5 s), odmah se koristi spremljena kopija.
function pageHandler(req) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done && r) { done = true; resolve(r); return true; } return false; };
    const fromCache = async () =>
      (await caches.match(req, { ignoreSearch: true })) ||
      (await caches.match(PAGE));
    const timer = setTimeout(() => { fromCache().then(finish); }, 2500);
    fetch(req).then((res) => {
      clearTimeout(timer);
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => { c.put(req, copy.clone()); c.put(PAGE, copy); });
      }
      finish(res);
    }).catch(async () => {
      clearTimeout(timer);
      const r = await fromCache();
      if (!finish(r)) finish(Response.error());
    });
  });
}

// Sve ostalo (biblioteke, fontovi, slike): prvo spremljena kopija, inače mreža + spremi.
async function assetHandler(req) {
  const cached = await caches.match(req, { ignoreVary: true });
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
    }
    return res;
  } catch (e) {
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (req.mode === 'navigate') {
    event.respondWith(pageHandler(req));
  } else {
    event.respondWith(assetHandler(req));
  }
});
