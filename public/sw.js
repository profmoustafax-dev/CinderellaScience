/* Project Cinderella — Audited Relative-Scoped Offline-First Service Worker (v6.4 — Dual-Deploy Safe Audio) */
const SHELL_CACHE = 'cinderella-shell-v7';
const PACK_CACHE = 'cinderella-packs-v4';
const AUDIO_CACHE = 'cinderella-audio-v4';
const TTS_CACHE = 'cinderella-tts-v3';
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
  './subjects/science-prep1/art/quiz-bohr-atom.svg',
  './subjects/science-prep1/art/quiz-electroscope.svg',
  './subjects/science-prep1/art/quiz-lunar-eclipse.svg',
  './subjects/science-prep1/art/quiz-magnet-field.svg',
  './subjects/science-prep1/art/quiz-plant-cell.svg',
  './subjects/science-prep1/art/quiz-xylem-phloem.svg',
  './subjects/science-prep1/art/u1-atomic-mass-number.svg',
  './subjects/science-prep1/art/u1-atomic-models.svg',
  './subjects/science-prep1/art/u1-bohr-shells.svg',
  './subjects/science-prep1/art/u1-covalent-bonds.svg',
  './subjects/science-prep1/art/u1-element-symbols-npk.svg',
  './subjects/science-prep1/art/u1-hydrogen-isotopes.svg',
  './subjects/science-prep1/art/u1-ion-formation.svg',
  './subjects/science-prep1/art/u1-ionic-bond.svg',
  './subjects/science-prep1/art/u1-lewis-dots-valency.svg',
  './subjects/science-prep1/art/u1-matter-building-blocks.svg',
  './subjects/science-prep1/art/u1-matter-classification.svg',
  './subjects/science-prep1/art/u1-molecules-structures.svg',
  './subjects/science-prep1/art/u1-neutral-atom.svg',
  './subjects/science-prep1/art/u1-period-group-address.svg',
  './subjects/science-prep1/art/u1-periodic-history.svg',
  './subjects/science-prep1/art/u1-periodic-table.svg',
  './subjects/science-prep1/art/u1-periodic-trends.svg',
  './subjects/science-prep1/art/u1-properties-applications.svg',
  './subjects/science-prep1/art/u1-subatomic-particles.svg',
  './subjects/science-prep1/art/u2-contact-vs-field.svg',
  './subjects/science-prep1/art/u2-earth-moon-gravity.svg',
  './subjects/science-prep1/art/u2-electric-charges.svg',
  './subjects/science-prep1/art/u2-electric-field.svg',
  './subjects/science-prep1/art/u2-electroscope.svg',
  './subjects/science-prep1/art/u2-electrostatic-series.svg',
  './subjects/science-prep1/art/u2-magnetic-field.svg',
  './subjects/science-prep1/art/u2-magnetic-materials.svg',
  './subjects/science-prep1/art/u2-magnetic-poles.svg',
  './subjects/science-prep1/art/u2-mass-weight.svg',
  './subjects/science-prep1/art/u3-beneficial-fungi.svg',
  './subjects/science-prep1/art/u3-dysentery-typhoid.svg',
  './subjects/science-prep1/art/u3-microbes.svg',
  './subjects/science-prep1/art/u3-organization-levels.svg',
  './subjects/science-prep1/art/u3-photosynthesis.svg',
  './subjects/science-prep1/art/u3-plant-animal-cell.svg',
  './subjects/science-prep1/art/u3-stem-cells.svg',
  './subjects/science-prep1/art/u3-unicellular-movement.svg',
  './subjects/science-prep1/art/u3-xylem-phloem.svg',
  './subjects/science-prep1/art/u4-earth-rotation-sundial.svg',
  './subjects/science-prep1/art/u4-earth-seasons.svg',
  './subjects/science-prep1/art/u4-lunar-eclipse.svg',
  './subjects/science-prep1/art/u4-moon-phases.svg',
  './subjects/science-prep1/art/u4-solar-system.svg'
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
  const allowed = new Set([SHELL_CACHE, PACK_CACHE, AUDIO_CACHE, TTS_CACHE]);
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
  const url = new URL(req.url);

  // NEVER intercept cross-origin requests (e.g. Vercel Hobby fra1 API bridge) or non-GET methods
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // NEVER intercept API routes or Vite dev server modules
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/api/') ||
    url.pathname.includes('/src/') ||
    url.pathname.includes('/@') ||
    url.pathname.includes('/node_modules/') ||
    url.searchParams.has('t') ||
    url.searchParams.has('v')
  ) {
    return;
  }

  // Pre-recorded Egyptian Arabic lesson audio (.m4a): cache-first, NEVER return index.html
  if (url.pathname.endsWith('.m4a')) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (audioCache) => {
        const cached = await audioCache.match(req);
        if (cached) {
          const cachedCt = (cached.headers.get('content-type') || '').toLowerCase();
          if (!cachedCt.includes('text/html')) return cached;
          await audioCache.delete(req);
        }
        try {
          const res = await fetch(req);
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (res.ok && res.status === 200 && !ct.includes('text/html')) {
            audioCache.put(req, res.clone());
            return res;
          }
          if (ct.includes('text/html')) {
            return new Response('Audio not found', { status: 404 });
          }
          return res;
        } catch {
          return new Response('Offline', { status: 503 });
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

  // HTML navigations: Network-first with offline cache fallback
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

  // Immutable static assets (/assets/*, SVGs, icons, manifest)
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

self.addEventListener('message', (event) => {
  const data = event.data || {};
  const port = event.ports && event.ports[0];

  if (data.type === 'CACHE_UNIT') {
    const urls = Array.isArray(data.urls) ? data.urls : [];
    event.waitUntil(
      (async () => {
        const packCache = await caches.open(PACK_CACHE);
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
        if (port) port.postMessage({ ok: true, cachedCount });
      })()
    );
  } else if (data.type === 'PURGE_AUDIO_ONLY') {
    event.waitUntil(
      Promise.all([caches.delete(TTS_CACHE), caches.delete(AUDIO_CACHE)]).then(() => {
        if (port) port.postMessage({ ok: true });
      })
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
