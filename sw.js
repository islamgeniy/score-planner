// Makes the app work offline. The page and the scripts come from the network first,
// so a new version arrives as soon as there is a connection. Fonts and images come from the cache.
// Raise VERSION whenever a file in assets/ changes.

const VERSION = 'v2';
const CACHE = `score-planner-${VERSION}`;

const WEIGHTS = ['400', '500', '600', '700'];
const FILES = [
  './',
  'manifest.webmanifest',
  'src/style.css', 'src/theme.js',
  'src/main.js', 'src/core.js', 'src/store.js', 'src/app.js', 'src/dom.js', 'src/format.js', 'src/words.js',
  'src/ui.js', 'src/dialogs.js', 'src/ladder.js', 'src/notify.js', 'src/sample.js',
  'src/screens/start.js', 'src/screens/scores.js', 'src/screens/course.js', 'src/screens/plan.js',
  'src/screens/goals.js', 'src/screens/reminders.js', 'src/screens/past.js', 'src/screens/data.js',
  'assets/fonts/fonts.css',
  ...WEIGHTS.flatMap((w) => [`assets/fonts/barlow-semi-condensed-${w}.woff2`, `assets/fonts/barlow-semi-condensed-${w}-ext.woff2`]),
  'assets/icons.svg', 'assets/logo.svg', 'assets/favicon.svg', 'assets/icon-192.png',
  'assets/empty-scores.svg', 'assets/empty-plan.svg', 'assets/empty-past.svg',
  'assets/empty-scores-dark.svg', 'assets/empty-plan-dark.svg', 'assets/empty-past-dark.svg',
];

self.addEventListener('install', (event) => {
  const fresh = FILES.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  const isOld = (name) => name.startsWith('score-planner-') && name !== CACHE;
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter(isOld).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const path = request.url.slice(self.registration.scope.length);
  event.respondWith(path.startsWith('assets/') ? cacheFirst(request) : networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const key = request.mode === 'navigate' ? './' : request;
  try {
    // "no-cache" asks the server whether the file changed, so scripts of two versions never mix for long.
    const answer = await fetch(request.mode === 'navigate' ? request : new Request(request, { cache: 'no-cache' }));
    if (answer.ok) await cache.put(key, answer.clone());
    return answer;
  } catch (problem) {
    const saved = await cache.match(key, { ignoreSearch: true });
    if (saved) return saved;
    throw problem;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request, { ignoreSearch: true });
  if (saved) return saved;
  const answer = await fetch(request);
  if (answer.ok) await cache.put(request, answer.clone());
  return answer;
}
