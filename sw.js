// Service worker: приложение работает без интернета.
// ВАЖНО: при каждом обновлении сайта поднимайте номер версии — иначе
// у пользователей может остаться старая копия.
const CACHE = 'songbook-v201';

// Файлы приложения — скачиваются сразу при установке.
// Добавили новый файл в src/ или styles/ — допишите его сюда.
const APP_FILES = [
  '/', '/index.html', '/manifest.json',
  '/styles/base.css', '/styles/lists.css', '/styles/detail.css', '/styles/modals.css',
  '/styles/search.css', '/styles/settings.css', '/styles/background.css',
  '/src/main.js', '/src/router.js', '/src/state.js', '/src/data/defaults.js',
  '/src/pages/playlists.js', '/src/pages/repertoire.js', '/src/pages/songs.js',
  '/src/pages/detail.js', '/src/pages/search.js', '/src/pages/settings.js',
  '/src/components/cards.js', '/src/components/songModal.js', '/src/components/assignSheet.js',
  '/src/components/batchImport.js', '/src/components/zoom.js', '/src/components/teleprompter.js',
  '/src/components/gestures.js',
  '/src/services/lyricsApi.js', '/src/services/coverApi.js', '/src/services/clipboard.js',
  '/src/utils/dom.js', '/src/utils/storage.js', '/src/utils/viewport.js', '/src/utils/color.js',
  '/src/utils/image.js', '/src/utils/lyrics.js',
];

// Обложки из iTunes — кэшируем навсегда, чтобы были видны офлайн
const COVER_HOST = /(^|\.)mzstatic\.com$/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Свои файлы: сначала сеть (свежая версия), без сети — из кэша
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req)
        .then((r) => {
          if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
          return r;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('/index.html')))
    );
    return;
  }

  // Обложки: сначала кэш, потом сеть
  if (COVER_HOST.test(url.hostname)) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((r) => {
        const copy = r.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return r;
      }))
    );
  }
  // Остальное (поиск текстов, iTunes API) — напрямую в сеть, без кэша
});
