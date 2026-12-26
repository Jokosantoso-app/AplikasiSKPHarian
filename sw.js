/* Service worker SKP Harian: membuat aplikasi bisa dipasang dan terbuka cepat.
   Hanya berkas situs ini yang disimpan. Data (API Apps Script) tidak pernah disimpan di sini. */
const CACHE = 'skp-harian-v9';
const SHELL = [
  './', 'index.html', 'input.html', 'report.html', 'database.html', 'rhk.html',
  'assets/style.css', 'assets/app.js', 'config.js', 'assets/logo.png',
  'manifest.webmanifest', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/favicon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Berkas situs: tampilkan versi tersimpan lebih dulu, perbarui di latar belakang (muncul pada pembukaan berikutnya). */
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;   // API dan font tidak disentuh
  e.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((hit) => {
        const net = fetch(req).then((res) => {
          if (res && res.ok) cache.put(req.url.split('?')[0], res.clone());
          return res;
        }).catch(() => hit);
        return hit || net;
      })
    )
  );
});
