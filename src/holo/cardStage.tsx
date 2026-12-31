/* Loading and showing a Holo card, for the Holo Studio (HoloStudio.tsx). Everything a card needs comes from this site:
     public/holo/<collection>/catalog.json        the catalogs: each artwork's words, pictures and checksums
     public/gallery/<collection>/                 the pictures the catalogs name (the gallery's own files)
     public/artists/                              the artist's signature, where a catalog has one
     public/holo/kit/                             the supplied card renderer, Holo Studio 1.3 (its foil finishes, placement,
                                                  brush and sky), with COZMC's own changes kept in cozmc-card.js: a picture that
                                                  failed can be loaded again, the glow points and their pulse, the eyes can glow,
                                                  and on a slow device it rests between its pictures. Three plain scripts, added
                                                  to the page here
   The adapter (holo-adapter.mjs) checks the catalog strictly, shows the plain picture with its title and credit first,
   and puts the card in its place only once the renderer and the card's files have loaded.
   Nothing here calls a wallet or an API, or saves anything. */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { mountHoloPreview, validateCatalog } from './holo-adapter.mjs'
import type { CozmcCardElement, HoloPreviewHandle, HoloStatus, PublicCatalog } from './holo-adapter.mjs'
import './holo-preview.css'

/** The renderer's scripts, in the order they need. */
const KIT = ['/holo/kit/galaxy.js', '/holo/kit/nebula.js', '/holo/kit/cozmc-card.js']
/** The card's frame for the page: the renderer's own picture of it (2.7 MB) as WebP, a fifth of its size. */
const FRAME = '/holo/frame/cozmc-holographic-card.webp'

let kit: Promise<boolean> | null = null
/** Adds the renderer's scripts to the page, once per visit: true when <cozmc-card> can be used, false when a script
    didn't load (the page then keeps the plain pictures; reloading tries again). */
export function loadKit(): Promise<boolean> {
  (window as unknown as { COZMC_ASSETS?: Record<string, string> }).COZMC_ASSETS = { 'cozmc-holographic-card.png': FRAME }   // (where the renderer looks first)
  return kit ??= customElements.get('cozmc-card') ? Promise.resolve(true) : Promise.all(KIT.map(src => new Promise<boolean>(done => {
    const script = document.createElement('script')
    script.src = src
    script.async = false   // they run in the order added, whichever arrives first
    script.onload = () => done(true)
    script.onerror = () => done(false)
    document.head.append(script)
  }))).then(loaded => {
    return loaded.every(Boolean) && Boolean(customElements.get('cozmc-card'))
  })
}
/** A catalog, checked by the adapter, or null when it can't be fetched, doesn't pass, or hasn't come after CATALOG_LIMIT. */
export const loadCatalog = (path: string) => Promise.race([readCatalog(path), new Promise<null>(done => setTimeout(done, CATALOG_LIMIT, null))])
async function readCatalog(path: string): Promise<PublicCatalog | null> {
  try {
    const response = await fetch(path, { credentials: 'same-origin', redirect: 'error' })   // same-origin, so that it also loads on a preview behind a password
    if (!response.ok) return null
    return validateCatalog(await response.json())
  } catch {
    return null
  }
}

/** A catalog that hasn't come after this many ms counts as not available. */
const CATALOG_LIMIT = 30_000
/** How long after the window changed the picture is looked at again, in ms: a larger copy may still be on its way. */
const LOOK_AGAIN = [300, 1500, 4000]

export const signName = (sign: string) => sign[0].toUpperCase() + sign.slice(1)

const REDUCED = '(prefers-reduced-motion: reduce)'
/** Whether the device asks for less motion; the renderer then never tilts or moves a card. */
export function useStillOnly() {
  const [stillOnly, setStillOnly] = useState(() => matchMedia(REDUCED).matches)
  useEffect(() => {
    const query = matchMedia(REDUCED)
    const changed = () => setStillOnly(query.matches)
    query.addEventListener('change', changed)
    return () => query.removeEventListener('change', changed)
  }, [])
  return stillOnly
}

/** What the picture area shows: the adapter's status, `plain` when the renderer is there but can't be used, or
    `invalid` when the adapter refused the artwork. */
export type Shown = HoloStatus | 'plain' | 'invalid'

/** Whoever shows a card has a part in it: before() is called right before each card is made and made() right after. */
export type CardMaker = { before(): void; made(card: CozmcCardElement): void }

/** Shows an artwork in `host` as a plain picture first, then as its Holo card, and says what is shown. */
export function useHoloCard(catalog: PublicCatalog | null | undefined, artworkId: string, kitLoaded: boolean | null, sizes: string, maker: CardMaker) {
  const [shown, setShown] = useState<Shown>('static')
  const [pictureLoaded, setPictureLoaded] = useState<boolean | null>(null)              // null: loading
  const [retrying, setRetrying] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const again = useRef<HTMLButtonElement>(null)
  const mounted = useRef<HoloPreviewHandle | null>(null)
  const making = useRef(maker)
  making.current = maker
  const make = (task: () => HoloPreviewHandle) => {
    making.current.before()
    const handle = task()
    if (handle.element) making.current.made(handle.element)
    return handle
  }

  // The picture goes in at once; when the renderer has loaded, the same artwork is shown again, this time with its card.
  const holo = kitLoaded === true
  useEffect(() => {
    const node = host.current
    if (!node || !catalog || !artworkId) return
    let live = true
    let handle: HoloPreviewHandle | null = null
    let timers: ReturnType<typeof setTimeout>[] = []
    // A window that grows can make the browser fetch a larger copy; when that fails the picture is gone without an event.
    const resized = () => {
      timers.forEach(clearTimeout)
      timers = LOOK_AGAIN.map(ms => setTimeout(() => {
        const image = handle?.image
        if (image?.complete) setPictureLoaded(image.naturalWidth > 0)
      }, ms))
    }
    setPictureLoaded(null)
    setRetrying(false)
    addEventListener('resize', resized)
    try {
      // onStatus reports every change after this call, also a card that fails after it was shown (`ready` doesn't)
      handle = make(() => mountHoloPreview(node, catalog, artworkId, {}, { holo, sizes, onStatus: status => { if (live) setShown(status) } }))
      mounted.current = handle
      // asked for a card and still on the picture: the adapter found the renderer incomplete
      setShown(holo && handle.status() === 'static' ? 'plain' : handle.status())
      // the picture is requested on its own and can fail on its own: the text says it is shown only once it has loaded
      handle.image.addEventListener('load', () => { if (live) setPictureLoaded(true) })
      handle.image.addEventListener('error', () => { if (live) setPictureLoaded(false) })
    } catch {
      setShown('invalid')
    }
    return () => {
      live = false
      removeEventListener('resize', resized)
      timers.forEach(clearTimeout)
      handle?.destroy()
      if (mounted.current === handle) mounted.current = null
    }
  }, [catalog, artworkId, holo, sizes])

  const retry = () => {
    const handle = mounted.current
    if (shown !== 'failed' || !handle) return
    setRetrying(true)
    make(() => { void handle.retry(); return handle })   // never rejects; onStatus reports how it goes
  }
  // "Try again" stays while its attempt runs, so the keyboard's place on the page isn't lost; it goes when the card is
  // there, and the card takes the focus over if the button still had it
  useEffect(() => {
    if (!retrying || shown !== 'holo') return
    if (document.activeElement === again.current) host.current?.querySelector<HTMLElement>('cozmc-card')?.focus()
    setRetrying(false)
  }, [retrying, shown])

  const plain = shown === 'plain' || kitLoaded === false
  /** What couldn't load, and that the picture is there on its own only when it is. */
  const failure = (what: string) => pictureLoaded === false ? `${what} and the picture couldn’t load.`
    : pictureLoaded ? `${what} couldn’t load, so this is the picture on its own.`
    : `${what} couldn’t load.`
  return {
    host, shown,
    // while a card is on its way the picture stands in a box of the card's shape, so nothing moves when the card arrives
    awaitingCard: !plain && (shown === 'static' || shown === 'loading'),
    card: () => mounted.current?.element ?? null,
    /** What is wrong, or that it is loading; null once the card is shown. */
    problem: shown === 'holo' ? null : shown === 'invalid' ? 'This artwork can’t be shown.' : shown === 'failed' ? failure('The Holo card')
      : plain ? `${failure('The Holo effect')} Reloading the page tries again.` : 'Loading the Holo card…',
    tryAgain: (shown === 'failed' || retrying) && <button ref={again} type="button" className="btn btn--ghost btn--sm" aria-disabled={shown !== 'failed'} onClick={retry}>Try again</button> as ReactNode,
  }
}
