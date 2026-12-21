/* Project Cinderella — Audited Relative-Scoped Offline-First Service Worker (v4.0) */
const SHELL_CACHE = 'cinderella-shell-v4';
const PACK_CACHE = 'cinderella-packs-v2';
const AUDIO_CACHE = 'cinderella-audio-v2';
const AUDIO_LIMIT_BYTES = 60 * 1024 * 1024; // 60 MB LRU cap
const IS_DEV_HOST =
  self.location.hostname.startsWith('ais-dev-') ||
  self.location.hostname === 'localhost' ||
  self.location.hostname === '127.0.0.1';

const CORE_PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './pwa-192x192.png',
  './apple-touch-icon.png',
  './subjects/science-prep1/manifest.json',
  './subjects/science-prep1/curriculum.lock.json',
  './subjects/science-prep1/skills.json',
  './subjects/science-prep1/glossary.json',
  './subjects/science-prep1/coach-phrases.json',
  './subjects/science-prep1/unit-01.json',
  './subjects/science-prep1/unit-02.json',
  './subjects/science-prep1/unit-03.json',
  './subjects/science-prep1/unit-04.json',
  './subjects/science-prep1/exam/science-prep1-exam1.json',
  './subjects/science-prep1/exam/science-prep1-exam2.json',
  './subjects/science-prep1/exam/science-prep1-exam3.json',
  './subjects/science-prep1/exam/science-prep1-exam4.json',
  './subjects/science-prep1/exam/science-prep1-final.json',
  './subjects/science-prep1/art/u1-matter-building-blocks.svg',
  './subjects/science-prep1/art/u1-atomic-models.svg',
  './subjects/science-prep1/art/u1-subatomic-particles.svg',
  './subjects/science-prep1/art/u1-neutral-atom.svg',
  './subjects/science-prep1/art/u1-bohr-shells.svg',
  './subjects/science-prep1/art/u1-atomic-mass-number.svg',
  './subjects/science-prep1/art/u1-hydrogen-isotopes.svg',
  './subjects/science-prep1/art/u1-periodic-table.svg',
  './subjects/science-prep1/art/u1-periodic-trends.svg',
  './subjects/science-prep1/art/u1-matter-classification.svg',
  './subjects/science-prep1/art/u1-molecules-structures.svg',
  './subjects/science-prep1/art/u1-ionic-bond.svg',
  './subjects/science-prep1/art/u1-covalent-bonds.svg',
  './subjects/science-prep1/art/u2-electric-charges.svg',
  './subjects/science-prep1/art/u2-electric-field.svg',
  './subjects/science-prep1/art/u2-electroscope.svg',
  './subjects/science-prep1/art/u2-magnetic-poles.svg',
  './subjects/science-prep1/art/u2-magnetic-field.svg',
  './subjects/science-prep1/art/u2-earth-moon-gravity.svg',
  './subjects/science-prep1/art/u2-mass-weight.svg',
  './subjects/science-prep1/art/u3-plant-animal-cell.svg',
  './subjects/science-prep1/art/u3-stem-cells.svg',
  './subjects/science-prep1/art/u3-photosynthesis.svg',
  './subjects/science-prep1/art/u3-xylem-phloem.svg',
  './subjects/science-prep1/art/u3-unicellular-movement.svg',
  './subjects/science-prep1/art/u3-microbes.svg',
  './subjects/science-prep1/art/u4-solar-system.svg',
  './subjects/science-prep1/art/u4-earth-seasons.svg',
  './subjects/science-prep1/art/u4-moon-phases.svg',
  './subjects/science-prep1/art/u4-lunar-eclipse.svg'
];

self.addEventListener('install', (event) => {
  if (IS_DEV_HOST) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.allSettled(
        CORE_PRECACHE.map((url) =>
          fetch(url, { cache: 'no-cache' })
            .then((res) => (res.ok ? cache.put(url, res) : null))
            .catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  if (IS_DEV_HOST) {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
        await self.registration.unregister();
        const winClients = await self.clients.matchAll({ type: 'window' });
        for (const c of winClients) {
          if ('navigate' in c) {
            try { await c.navigate(c.url); } catch {}
          }
        }
      })()
    );
    return;
  }
  const allowed = new Set([SHELL_CACHE, PACK_CACHE, AUDIO_CACHE]);
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => (allowed.has(key) ? null : caches.delete(key)))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // NEVER intercept Vite dev server modules, virtual endpoints, or .vite/deps bundles
  if (
    url.pathname.includes('/src/') ||
    url.pathname.includes('/@') ||
    url.pathname.includes('/node_modules/') ||
    url.searchParams.has('t') ||
    url.searchParams.has('v')
  ) {
    return;
  }

  // Audio files: cache-first with network fallback + audio cache store
  if (url.pathname.endsWith('.m4a') || url.pathname.includes('/audio/')) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res.ok && res.status === 200) {
            const ct = res.headers.get('content-type') || '';
            if (ct.includes('audio') || ct.includes('mp4') || ct.includes('octet-stream')) {
              cache.put(req, res.clone());
            }
          }
          return res;
        } catch {
          return new Response('', { status: 404, statusText: 'Offline Audio Unavailable' });
        }
      })
    );
    return;
  }

  // Subject pack JSON: cache-first with background revalidation
  if (url.pathname.includes('/subjects/') && url.pathname.endsWith('.json')) {
    event.respondWith(
      caches.open(PACK_CACHE).then(async (packCache) => {
        const cached = (await packCache.match(req)) || (await caches.match(req));
        const netPromise = fetch(req)
          .then((res) => {
            if (res.ok) packCache.put(req, res.clone());
            return res;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(netPromise);
          return cached;
        }
        const netRes = await netPromise;
        return netRes || new Response(JSON.stringify({ offline: true }), { status: 503 });
      })
    );
    return;
  }

  // HTML navigations: Network-first with offline cache fallback (prevents stale shell bundles)
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) {
    event.respondWith(
      fetch(req)
        .then(async (res) => {
          if (res.ok && res.status === 200) {
            const cache = await caches.open(SHELL_CACHE);
            cache.put(req, res.clone());
          }
          return res;
        })
        .catch(async () => {
          const fallback = (await caches.match(req)) || (await caches.match('./index.html'));
          return fallback || new Response('Offline', { status: 503 });
        })
    );
    return;
  }

  // Immutable built production assets (/assets/*, icons, manifest): cache-first with runtime caching
  event.respondWith(
    caches.match(req).then(async (cached) => {
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res.ok && res.status === 200) {
          const cache = await caches.open(SHELL_CACHE);
          cache.put(req, res.clone());
        }
        return res;
      } catch {
        return new Response('Offline', { status: 503 });
      }
    })
  );
});

async function enforceAudioLru(masteredPrefixes) {
  const cache = await caches.open(AUDIO_CACHE);
  const requests = await cache.keys();
  let total = 0;
  const entries = [];
  for (const r of requests) {
    const resp = await cache.match(r);
    const size = Number(resp?.headers.get('content-length') || 120000);
    total += size;
    const isMastered = (masteredPrefixes || []).some((p) => r.url.includes(p));
    entries.push({ req: r, size, isMastered });
  }
  if (total <= AUDIO_LIMIT_BYTES) return;
  entries.sort((a, b) => Number(b.isMastered) - Number(a.isMastered));
  for (const e of entries) {
    if (total <= AUDIO_LIMIT_BYTES * 0.8) break;
    await cache.delete(e.req);
    total -= e.size;
  }
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  const port = event.ports && event.ports[0];

  if (data.type === 'CACHE_UNIT') {
    const urls = Array.isArray(data.urls) ? data.urls : [];
    const audioUrls = Array.isArray(data.audioUrls) ? data.audioUrls : [];
    event.waitUntil(
      (async () => {
        const packCache = await caches.open(PACK_CACHE);
        const audioCache = await caches.open(AUDIO_CACHE);
        let cachedCount = 0;
        for (const u of urls) {
          try {
            const res = await fetch(u);
            if (res.ok) {
              await packCache.put(u, res);
              cachedCount++;
            }
          } catch {}
        }
        for (const a of audioUrls) {
          try {
            const res = await fetch(a);
            if (res.ok) {
              const ct = res.headers.get('content-type') || '';
              if (ct.includes('audio') || ct.includes('mp4') || ct.includes('octet-stream')) {
                await audioCache.put(a, res);
              }
            }
          } catch {}
        }
        await enforceAudioLru(data.masteredPrefixes || []);
        if (port) port.postMessage({ ok: true, cachedCount });
      })()
    );
  } else if (data.type === 'PURGE_AUDIO_ONLY') {
    event.waitUntil(
      caches.delete(AUDIO_CACHE).then(() => {
        if (port) port.postMessage({ ok: true });
      })
    );
  } else if (data.type === 'PURGE_CORRUPT_URL' && data.url) {
    event.waitUntil(
      caches.open(AUDIO_CACHE).then((c) => c.delete(data.url))
    );
  } else if (data.type === 'CHECK_OFFLINE_URLS') {
    const urls = Array.isArray(data.urls) ? data.urls : [];
    event.waitUntil(
      (async () => {
        let ready = true;
        for (const u of urls) {
          const hit = await caches.match(u);
          if (!hit) {
            ready = false;
            break;
          }
        }
        if (port) port.postMessage({ ready });
      })()
    );
  }
});
