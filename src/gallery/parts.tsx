/* The gallery's building blocks that need no routing or content source (so tests can render them directly):
   a picture with loading and missing states, and the enlarged view of one artwork. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../components/Pixel'
import { GalleryPathLink } from '../six-paths/Guardian'
import { findPath } from '../six-paths/paths'
import { isHttpsUrl } from './model'
import type { ArtworkMeaning, GalleryArtwork, GalleryCollection, GalleryImage } from './types'

/** sign: the sign of the zodiac it stands for; ways: links that lead on from it; meaning: what the artist's guide says about it (both: src/tabs/Gallery.tsx). */
export function Enlarged({ art, collection, position, total, go, sign, ways, meaning }: { art: GalleryArtwork; collection: GalleryCollection; position: number; total: number; go: (step: number) => void; sign?: string; ways?: ReactNode; meaning?: ArtworkMeaning }) {
  const guardian = collection.id === 'six-paths' ? findPath(art.id) : undefined
  const text = useRef<HTMLElement>(null)
  // ← and → step through the collection (the dialog's own Escape and Tab handling stay as they are)
  useEffect(() => {
    if (total < 2) return
    const on = (e: KeyboardEvent) => {
      // a click into the text leaves nothing focused: Tab goes on to Close then, as after Next, and not to the page behind
      if (text.current && e.key === 'Tab' && !e.shiftKey && document.activeElement === document.body) { e.preventDefault(); text.current.closest('.modal')?.querySelector('button')?.focus() }
      if (e.altKey || e.ctrlKey || e.metaKey || (text.current && e.shiftKey)) return   // (with a text, Shift+← and Shift+→ are for selecting)
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [go, total])
  // whoever steps on from the middle of a text sees the next artwork from the top, and so reads its text from the beginning
  useLayoutEffect(() => {
    if (text.current && text.current.getBoundingClientRect().top < 0) text.current.closest('.modal')?.scrollTo(0, 0)
  }, [art.id])

  return (
    <div className="gal-view">
      <figure className="gal-view__figure">
        <Picture key={art.id} image={art.image} className="gal-view__img" eager />
      </figure>
      <div className="gal-view__info">
        <p className="kicker">{collection.name}{sign && ` · ${sign}`}</p>
        {/* focused when the view opens, so screen readers start at the title */}
        <h2 id="gal-view-title" className="gal-view__title" tabIndex={-1} data-autofocus>{art.title}</h2>
        {guardian ? <GalleryPathLink guardian={guardian} /> : art.description && <p className="gal-view__desc">{art.description}</p>}
        {ways}
        {(art.asaId != null || (art.explorerUrl && isHttpsUrl(art.explorerUrl))) && (
          <dl className="gal-view__facts">
            {art.asaId != null && <div><dt>ASA ID</dt><dd>{art.asaId}</dd></div>}
            {art.explorerUrl && isHttpsUrl(art.explorerUrl) && <div><dt>Explorer</dt><dd><a href={art.explorerUrl} target="_blank" rel="noopener noreferrer">View on explorer ↗<span className="sr-only"> (opens in a new tab)</span></a></dd></div>}
          </dl>
        )}
        {total > 1 && (
          <div className="gal-view__steps">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => go(-1)}><span aria-hidden="true">←</span> Previous</button>
            <span className="gal-view__count">{position + 1} of {total}</span>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => go(1)}>Next <span aria-hidden="true">→</span></button>
          </div>
        )}
      </div>
      {/* (not focusable itself, or Android's screen reader reads the whole text in one go) */}
      {meaning && (
        <section className="gal-view__text" ref={text}>
          <h3>Symbolism &amp; Character</h3>
          <p className="gal-view__glance">{meaning.glance.join('\u00a0· ')}</p>
          {meaning.text.map(p => <p key={p}>{p.split('**').map((words, i) => i % 2 ? <b key={i}>{words}</b> : words)}</p>)}
        </section>
      )}
    </div>
  )
}

/** The srcSet for an image with smaller copies (each copy, then the original), or undefined when it has none. */
export function srcSetOf(image: GalleryImage): string | undefined {
  if (!image.width || !image.smaller?.length) return undefined
  return [...image.smaller, { src: image.src, width: image.width }].map(copy => `${copy.src} ${copy.width}w`).join(', ')
}

/** A picture that holds its space while loading, and says so plainly if it can't load.
    `sizes` (how wide the picture shows) lets the browser pick a smaller copy when the image has them.
    `priority` is for the first picture on the screen: it loads at once, ahead of other images.
    `instead` is shown when the picture can't load; `onReady` is told which of the two is there. */
export function Picture({ image, className, eager = false, priority = false, sizes, instead, onReady }: { image: GalleryImage; className: string; eager?: boolean; priority?: boolean; sizes?: string; instead?: GalleryImage; onReady?: (image: GalleryImage) => void }) {
  const [failed, setFailed] = useState(false), other = instead && instead.src !== image.src ? instead : undefined
  const picture = failed && other ? other : image
  return <Shown key={picture.src} image={picture} className={className} eager={eager} priority={priority} sizes={sizes} onReady={onReady} onFailed={other && !failed ? () => setFailed(true) : undefined} />
}
function Shown({ image, className, eager, priority, sizes, onReady, onFailed }: { image: GalleryImage; className: string; eager: boolean; priority: boolean; sizes?: string; onReady?: (image: GalleryImage) => void; onFailed?: () => void }) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  // an image already in the browser's cache can finish before React listens for it
  const ref = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete) setState(img.naturalWidth > 0 ? 'ready' : 'failed')
  }, [])
  useEffect(() => { if (state === 'ready') onReady?.(image); if (state === 'failed') onFailed?.() }, [state])
  const srcSet = sizes ? srcSetOf(image) : undefined
  return (
    <span className={`gal-pic ${className} is-${state}`}>
      {state === 'failed' ? (
        <span className="gal-pic__missing" role="img" aria-label={`Image unavailable: ${image.alt}`}>
          <Icon name="gallery" size={28} />
          <span aria-hidden="true">Image unavailable</span>
        </span>
      ) : (
        <img ref={ref} src={image.src} srcSet={srcSet} sizes={srcSet ? sizes : undefined} alt={image.alt}
          loading={eager || priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding={priority ? 'auto' : 'async'}
          onLoad={() => setState('ready')} onError={() => setState('failed')} />
      )}
      {state === 'loading' && <span className="gal-pic__loading" aria-hidden="true" />}
    </span>
  )
}
