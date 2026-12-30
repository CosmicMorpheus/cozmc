/* COZMC service worker: the arcade works offline; chain data always comes live.
   - the built app (listed in sw-manifest.js at build time): precached on install
   - other built files (/static/, their names carry a hash): cache-first
   - pictures and icons (/assets/, /icons/): the server's copy, so a file replaced under the same name shows on the first
     visit after a deploy; the kept copy when offline, or when the server takes longer than ASSET_WAIT
   - pages: network-first, falling back to the cached shell
   - gallery images (/gallery/): stale-while-revalidate, each kept once a page has shown it. Not precached (megabytes);
     their names carry no hash, so every visit checks for a replaced image, and the next visit shows it
   - Google Fonts: stale-while-revalidate
   - algod / indexer / NFD / YouTube: straight to the network, never cached */
try { importScripts('/sw-manifest.js') } catch { self.__BUILD = { version: 'dev', files: [] } }
const SHELL = `cozmc-shell-${self.__BUILD.version}`
const FONTS = 'cozmc-fonts-v1'
const GALLERY = 'cozmc-gallery-v1'   // kept from one deploy to the next, like FONTS: images seen before stay available offline
const PRECACHE = ['/', '/manifest.webmanifest', '/assets/card-face.webp', '/assets/cozmc-wordmark-v2-136.webp', '/assets/cozmc-wordmark-v2-272.webp', '/assets/cozmc-wordmark-v2-408.webp', '/assets/cozmc-wordmark-v2-912.webp', '/assets/cozmc-brick-by-brick-v2-still.webp', '/icons/cozmc-icon-192.png', ...self.__BUILD.files]

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => ![SHELL, FONTS, GALLERY].includes(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const cacheable = (req, res) => res && res.status === 200 && res.type !== 'opaqueredirect' && !req.headers.has('range')

async function cacheFirst(req) {
  const hit = await caches.match(req, { ignoreVary: true })   // hashed files never change; don't let Vary: Origin split them
  if (hit) return hit
  const res = await fetch(req)
  // copy it now: once the page starts reading the response, it can't be copied any more
  if (cacheable(req, res)) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(req, copy)) }
  return res
}

/* A file whose name carries no hash. Netlify answers "unchanged" (304) when it is, so asking costs little. The copy is
   taken before the page gets the response, and stored only if the file is new. A slow answer is still stored. */
const ASSET_WAIT = 2500
async function newestFirst(e) {
  const req = e.request
  const kept = await caches.match(req, { ignoreVary: true })
  const fresh = fetch(req).then(res => {
    const tag = res.headers.get('etag')
    if (cacheable(req, res) && !(kept && tag && tag === kept.headers.get('etag'))) {
      const copy = res.clone()
      e.waitUntil(caches.open(SHELL).then(c => c.put(req, copy)).catch(() => {}))
    }
    return res
  })
  if (!kept) return fresh
  e.waitUntil(fresh.catch(() => {}))
  return Promise.race([
    fresh.then(res => (res.ok ? res : kept), () => kept),
    new Promise(done => setTimeout(done, ASSET_WAIT, kept)),
  ])
}

async function networkFirst(req) {
  try {
    const res = await fetch(req)
    if (cacheable(req, res)) caches.open(SHELL).then(c => c.put('/', res.clone()))
    return res
  } catch {
    return (await caches.match('/')) || Response.error()
  }
}

/* Answers from the cache `name` when it has the file, else from the network. Either way it fetches the file again and
   stores that copy for next time (if `keep` allows), so a replaced file shows from the next visit. The copy is taken
   before the page gets the response, and the worker stays up until it is stored. */
function staleWhileRevalidate(e, name, keep) {
  const req = e.request
  const cache = caches.open(name)
  const fresh = fetch(req).then(res => {
    if (keep(req, res)) { const copy = res.clone(); e.waitUntil(cache.then(c => c.put(req, copy)).catch(() => {})) }
    return res
  })
  e.waitUntil(fresh.catch(() => {}))
  return cache.then(c => c.match(req, { ignoreVary: true })).catch(() => undefined)
    .then(hit => hit || fresh).catch(() => Response.error())
}
const fontKept = (req, res) => res.ok || res.type === 'opaque'
const imageKept = (req, res) => cacheable(req, res) && /^image\//.test(res.headers.get('content-type') || '')   // never a page served under an image's name

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') return e.respondWith(networkFirst(req))
    if (url.pathname === '/assets/cozmc-brick-by-brick-v2-rain.webp') {
      return e.respondWith(newestFirst(e).catch(async () => (await caches.match('/assets/cozmc-brick-by-brick-v2-still.webp')) || Response.error()))
    }
    if (url.pathname.startsWith('/static/') && !url.pathname.endsWith('.mp4')) return e.respondWith(cacheFirst(req))
    if (/^\/(assets|icons)\//.test(url.pathname) && !url.pathname.endsWith('.mp4')) return e.respondWith(newestFirst(e))
    if (url.pathname.startsWith('/gallery/') && !url.pathname.endsWith('.mp4') && !req.headers.has('range')) {
      return e.respondWith(staleWhileRevalidate(e, GALLERY, imageKept))
    }
    return
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') return e.respondWith(staleWhileRevalidate(e, FONTS, fontKept))
})
