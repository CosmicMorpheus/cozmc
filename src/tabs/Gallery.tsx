/* Community › Gallery: browse featured collections and their artwork. No wallet, no live data, and nothing is bought here. Each collection
   and each artwork in the Studio's list link to the free Holo Studio (src/holo/HoloStudio.tsx); in a build made for their sale the Zodiac
   artworks also link to it (src/zodiac/ZodiacSale.tsx). Everything comes from src/gallery/content.ts (approved) or, in local work and the
   gallery preview only, the demonstration placeholders in src/gallery/demo.ts; the text below a Zodiac artwork from
   src/gallery/additions/zodiac-symbolism.ts.
     #/community/gallery                          every visible collection
     #/community/gallery/<collection>             one collection's artwork
     #/community/gallery/<collection>/<artwork>   that collection with one artwork enlarged
   Hidden or unknown collections and artwork answer the same "not available", so a direct link reveals nothing. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Modal } from '../components/ui'
import { Icon, PixelArt } from '../components/Pixel'
import listedCards from '../holo/artworks.json'
import type { ListedArtwork } from '../holo/looks'
import { findPath, labHref } from '../six-paths/paths'
import { Enlarged, Picture } from '../gallery/parts'
import { HoloShowcase } from '../components/HoloShowcase'
import { artworkIdFromHash, coverOf, galleryHref, galleryView, isHttpsUrl } from '../gallery/model'
import { approvedOnly, GALLERY_DEMO, useGalleryContent } from '../gallery/source'
import type { ArtworkMeaning, GalleryArtwork, GalleryCollection } from '../gallery/types'
import { algo } from '../../netlify/cozmling/zodiac-sale.json'
import { ZODIAC_SALE } from '../zodiac/flags'

const CARDS = new Map((listedCards as ListedArtwork[]).map(c => [c.id, c]))
/** The sign a Zodiac artwork stands for ("Leo"): its title doesn't say. */
const signOf = (art: GalleryArtwork) => { const sign = CARDS.get(art.id)?.sign; return sign ? sign[0].toUpperCase() + sign.slice(1) : undefined }
/** On the Zodiac page, points at the button beside it (Mark's call, 30 Dec 2026): a phosphor-green head and a fire-orange tail. Only to look at. */
const ARROW = ['....g............', '...gg............', '..ggg............', '.gggggg.eee.ff.f.', 'ggggggg.eee.ff.ff', '.gggggg.eee.ff.f.', '..ggg............', '...gg............', '....g............']
/** The artwork the Holo Studio opens with from a collection: the one last chosen there (HoloStudio.tsx keeps it), if it is one of these,
    otherwise the first of them that the Studio has. */
const forStudio = (artworks: GalleryArtwork[]) => {
  const had = artworks.filter(a => CARDS.has(a.id)); let last: string | null = null
  try { last = localStorage.getItem('cozmc-holo-artwork') } catch { /* private window */ }
  return had.find(a => a.id === last) ?? had[0]
}
/** The button that leads to the sale of a Zodiac artwork's numbered copies: only in a build made for the sale. */
const buyLink = (art: GalleryArtwork, className = '') => {
  if (!ZODIAC_SALE) return null
  const sign = CARDS.get(art.id)?.sign
  return sign ? <a className={`btn btn--fire btn--sm ${className}`} href={`#/zodiac/${sign}`}>Buy a copy · {algo} ALGO<span className="sr-only">: {art.title}, {signOf(art)}</span></a> : null
}
/** The ways on from the artworks of a collection, or from one of them (its larger view): the Holo Studio, where anybody can try
    looks on every artwork in its list, and for one that is for sale, its sale. */
const waysOn = (artworks: GalleryArtwork[], one = false) => {
  const opens = forStudio(artworks)
  return opens && (
    <div className="gal-ways">
      {one && buyLink(artworks[0])}
      <a className="btn btn--ghost btn--sm" href={`#/holo-studio?artwork=${opens.id}`}>{one ? 'Try it in the Holo Studio' : 'Try the Holo Studio'}</a>
      {!one && signOf(artworks[0]) && <PixelArt className="gal-ways__arrow" rows={ARROW} palette={{ g: 'var(--phos)', e: 'var(--ember)', f: 'var(--fire)' }} size={68} />}
    </div>
  )
}

/** BEX's meanings of the twelve Zodiac artworks: a file of its own, fetched only once one of them is opened (openId). Until it is there, and
    if it can't be fetched, the larger view has no text; the next artwork that is opened asks for it again. */
function useMeanings(openId: string | null): Record<string, ArtworkMeaning> | null {
  const [meanings, setMeanings] = useState<Record<string, ArtworkMeaning> | null>(null)
  useEffect(() => {
    if (!openId || meanings) return
    let live = true
    import('../gallery/additions/zodiac-symbolism').then(m => { if (live) setMeanings(m.ZODIAC_SYMBOLISM) }, () => {})
    return () => { live = false }
  }, [openId, meanings])
  return meanings
}

/* How wide a collection cover and an artwork tile show, so phones download a smaller copy where the image has one.
   They follow the grids in styles.css (.gal-collections, .gal-grid) and the page gutter; a little too wide is harmless. */
const COVER_SIZES = '(max-width: 669px) 92vw, (max-width: 1011px) 46vw, 360px'
/** Which artwork a random cover shows: drawn once when the site opens, so covers stay put while someone browses. */
const COVER_PICK = Math.random()
/** The cover each collection with a random one last showed here: without a connection another may not be there. */
const LAST_COVER = 'cozmc-gallery-cover:'
const lastCover = (id: string, artwork: GalleryArtwork[]) => { try { const src = localStorage.getItem(LAST_COVER + id); return artwork.find(a => a.image.src === src)?.image } catch { return undefined } }
const keepCover = (id: string, src: string) => { try { localStorage.setItem(LAST_COVER + id, src) } catch { /* private window */ } }
const TILE_SIZES = '(max-width: 680px) 46vw, 270px'

export function Gallery({ collection: collectionId }: { collection: string | null }) {
  const { content, demo } = useGalleryContent()
  const view = useMemo(() => content && galleryView(content), [content])
  const collection = view?.collection(collectionId) ?? null

  // the browser tab says where you are (App leaves the title of gallery pages to this page)
  useEffect(() => {
    document.title = collectionId && collection ? `${collection.name} | COZMC Gallery` : 'Gallery | COZMC'
  }, [collectionId, collection])

  if (!view) return <p className="state state--load" role="status"><span className="blink">▮</span> Loading the gallery…</p>

  return (
    <article className={collection?.id === 'six-paths' ? 'gal gal--six' : 'gal'}>
      {/* GALLERY_DEMO is false in production, so these notices aren't even in that build */}
      {GALLERY_DEMO && (demo ? <DemoNotice /> : approvedOnly() && <ApprovedOnlyNotice />)}
      {!collectionId ? <Overview collections={view.collections} artworkOf={view.artworkOf} />
        : collection ? <Collection key={collection.id} collection={collection} collections={view.collections} artwork={view.artworkOf(collection.id)} />
          : <NotAvailable />}
    </article>
  )
}

/** Only in local work and the gallery preview: says plainly that what's shown is placeholder content. */
function DemoNotice() {
  return (
    <aside className="gal-demo" aria-label="Demonstration content">
      <b>Demonstration content.</b> Placeholder collections and pictures for the development preview only. They are not real collections, NFTs or ASAs, and a production build never includes them.{' '}
      <a href={`?gallery=approved${location.hash}`}>See only approved content, as production would</a>
    </aside>
  )
}

/** In a demo build with ?gallery=approved: the page as production would show it, and the way back. */
function ApprovedOnlyNotice() {
  return (
    <aside className="gal-demo" aria-label="Preview mode">
      <b>Approved content only</b>, exactly as production would show it.{' '}
      <a href={`${location.pathname}${location.hash}`}>Show the demonstration content again</a>
    </aside>
  )
}

function Head({ title, children, kicker = 'Community gallery' }: { title: string; children?: ReactNode; kicker?: string }) {
  return (
    <header className="page-head gal__head">
      <p className="kicker">{kicker}</p>
      <h1>{title}</h1>
      {children}
    </header>
  )
}

function Overview({ collections, artworkOf }: { collections: GalleryCollection[]; artworkOf: (id: string) => GalleryArtwork[] }) {
  if (!collections.length) {
    return (
      <>
        <Head title="Gallery" />
        <div className="panel gal-empty" role="status">
          <Icon name="gallery" size={36} />
          <p className="gal-empty__title">Gallery coming soon.</p>
          <p className="gal-empty__text">Featured artwork and collections from the COZMC community will appear here.</p>
        </div>
      </>
    )
  }
  return (
    <>
      <Head title="Gallery"><p>Artwork and featured collections from the COZMC community. Browse as much as you like: no wallet needed.</p></Head>
      <ul className="gal-collections" aria-label="Collections">
        {collections.map((c, i) => {
          const artwork = artworkOf(c.id), n = artwork.length
          return (
            <li key={c.id}>
              <a className="gal-card" href={galleryHref(c.id)}>
                <Picture image={coverOf(c, artwork, COVER_PICK)} className={`gal-card__img${c.coverFocus === 'top' ? ' gal-card__img--top' : ''}`} sizes={COVER_SIZES} priority={i === 0}
                  instead={c.randomCover ? lastCover(c.id, artwork) : undefined} onReady={c.randomCover ? shown => keepCover(c.id, shown.src) : undefined} />
                <span className="gal-card__body">
                  <span className="gal-card__name">{c.name}</span>
                  <span className="gal-card__desc">{c.description}</span>
                  <span className="gal-card__meta">{n === 0 ? 'No artwork yet' : `${n} ${n === 1 ? 'artwork' : 'artworks'}`} <span aria-hidden="true">→</span></span>
                </span>
              </a>
            </li>
          )
        })}
      </ul>
      {/* discover, then make it your own: the Studio, under the collections (31 Dec 2026) */}
      <HoloShowcase place="gallery" />
    </>
  )
}

/** Every visible collection, the current one marked: the way between collections. */
function CollectionNav({ collections, current }: { collections: GalleryCollection[]; current?: string }) {
  // where the row scrolls (on a phone), the current one is in its middle
  const row = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const now = row.current?.querySelector('[aria-current]')
    if (row.current && now) { const a = row.current.getBoundingClientRect(), b = now.getBoundingClientRect(); row.current.scrollLeft += b.left + b.width / 2 - a.left - a.width / 2 }
  }, [current])
  return (
    <nav className="gal-nav" aria-label="Gallery collections" ref={row}>
      <a href={galleryHref()} aria-current={current ? undefined : 'page'}><span aria-hidden="true">←</span> All collections</a>
      {collections.map(c => <a key={c.id} href={galleryHref(c.id)} aria-current={c.id === current ? 'page' : undefined}>{c.name}</a>)}
    </nav>
  )
}

function NotAvailable() {
  return (
    <>
      <Head title="Collection not available" />
      <div className="panel gal-empty" role="status">
        <p className="gal-empty__title">This collection isn’t in the gallery.</p>
        <p className="gal-empty__text">It may have moved, or it isn’t available.</p>
        <a className="btn btn--ghost btn--sm" href={galleryHref()}>Browse the gallery</a>
      </div>
    </>
  )
}

function Collection({ collection, collections, artwork }: { collection: GalleryCollection; collections: GalleryCollection[]; artwork: GalleryArtwork[] }) {
  // the artwork named in the address, if any (opened in the enlarged view)
  const [requested, setRequested] = useState(() => artworkIdFromHash(location.hash))
  const [openId, setOpenId] = useState<string | null>(() => requested && artwork.some(a => a.id === requested) ? requested : null)
  const missing = requested != null && !artwork.some(a => a.id === requested)
  const opener = useRef<string | null>(openId)

  // an address typed or pasted while here (App re-renders this page but keeps it mounted)
  useEffect(() => {
    const on = () => {
      const id = artworkIdFromHash(location.hash)
      setRequested(id)
      if (id && artwork.some(a => a.id === id)) { opener.current = id; setOpenId(id) } else setOpenId(null)
    }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [artwork])

  // the address follows the enlarged view without adding history entries, so Back leaves the page as everywhere else
  const show = useCallback((id: string | null) => {
    setOpenId(id)
    setRequested(id)
    history.replaceState(history.state, '', galleryHref(collection.id, id))
  }, [collection.id])

  const open = (id: string) => { opener.current = id; show(id) }
  const close = useCallback(() => show(null), [show])

  // when the enlarged view closes, focus goes back to the artwork that opened it
  const wasOpen = useRef(openId != null)
  useEffect(() => {
    if (openId) { wasOpen.current = true; return }
    if (!wasOpen.current) return
    wasOpen.current = false
    const id = opener.current
    if (id) document.querySelector<HTMLElement>(`[data-artwork="${CSS.escape(id)}"]`)?.focus()
  }, [openId])

  const told = collection.id === 'zodiac-starprints', meanings = useMeanings(told ? openId : null)   // (no other collection has such texts)
  const index = openId ? artwork.findIndex(a => a.id === openId) : -1
  const current = index >= 0 ? artwork[index] : null
  const link = collection.link && isHttpsUrl(collection.link.url) ? collection.link : null

  return (
    <>
      <CollectionNav collections={collections} current={collection.id} />
      <Head title={collection.name}>
        <p>{collection.description}</p>
        {collection.id === 'six-paths' && <a className="link" href={labHref}>Join the Playtest Lab →</a>}
        {link && <p className="gal__link"><a className="link" href={link.url} target="_blank" rel="noopener noreferrer">{link.label || 'Visit the collection'} ↗<span className="sr-only"> (opens in a new tab)</span></a></p>}
        {waysOn(artwork)}
      </Head>

      {missing && <p className="gal-note" role="status">That artwork isn’t available. Here is the rest of the collection.</p>}

      {artwork.length === 0 ? (
        <div className="panel gal-empty" role="status">
          <p className="gal-empty__title">No artwork in this collection yet.</p>
          <p className="gal-empty__text">Check back soon, or browse another collection.</p>
          <a className="btn btn--ghost btn--sm" href={galleryHref()}>All collections</a>
        </div>
      ) : (
        <ul className="gal-grid" aria-label={`Artwork in ${collection.name}`}>
          {artwork.map((a, i) => {
            const path = collection.id === 'six-paths' ? findPath(a.id) : undefined, sign = signOf(a)
            return (
            <li key={a.id}>
              <button type="button" className="gal-tile" data-artwork={a.id} onClick={() => open(a.id)} aria-haspopup="dialog" aria-label={`${a.title}${path ? `, ${path.number} / ${path.principle}` : sign ? `, ${sign}` : ''}: open larger view`}>
                <Picture image={path ? { src: path.thumb, alt: a.image.alt } : a.image} className="gal-tile__img" sizes={TILE_SIZES} priority={i === 0} />
                {sign && <span className="gal-tile__sign" aria-hidden="true">{sign}</span>}
                <span className="gal-tile__title" aria-hidden="true">{a.title}</span>
                {/* a space between the title and the number, so text tools read “The Starrunner 001”, not “Starrunner001”
                    (the tile is a grid, so it takes no room) */}
                {path && ' '}
                {path && <span className="sp-tile-link" aria-hidden="true" style={{ color: path.color }}>
                  <strong>{path.number} / {path.principle}</strong>
                </span>}
              </button>
              {buyLink(a, 'gal-buy')}
            </li>
          )})}
        </ul>
      )}

      <Modal open={current != null} onClose={close} labelledBy="gal-view-title" className={`modal__box--gallery${told ? ' modal__box--long' : ''}`}>
        {current && <Enlarged art={current} collection={collection} position={index} total={artwork.length} sign={signOf(current)} ways={waysOn([current], true)} meaning={meanings?.[current.id]}
          go={step => show(artwork[(index + step + artwork.length) % artwork.length].id)} />}
      </Modal>
    </>
  )
}
