/* The gallery's building blocks that need no routing or content source (so tests can render them directly):
   a picture with loading and missing states, and the enlarged view of one artwork. */
import { useCallback, useEffect, useState } from 'react'
import { Icon } from '../components/Pixel'
import { GalleryPathLink } from '../six-paths/Guardian'
import { findPath } from '../six-paths/paths'
import { isHttpsUrl } from './model'
import type { GalleryArtwork, GalleryCollection, GalleryImage } from './types'

export function Enlarged({ art, collection, position, total, go }: { art: GalleryArtwork; collection: GalleryCollection; position: number; total: number; go: (step: number) => void }) {
  const guardian = collection.id === 'six-paths' ? findPath(art.id) : undefined
  // ← and → step through the collection (the dialog's own Escape and Tab handling stay as they are)
  useEffect(() => {
    if (total < 2) return
    const on = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [go, total])

  return (
    <div className="gal-view">
      <figure className="gal-view__figure">
        <Picture key={art.id} image={art.image} className="gal-view__img" eager />
      </figure>
      <div className="gal-view__info">
        <p className="kicker">{collection.name}</p>
        {/* focused when the view opens, so screen readers start at the title */}
        <h2 id="gal-view-title" className="gal-view__title" tabIndex={-1} data-autofocus>{art.title}</h2>
        {guardian ? <GalleryPathLink guardian={guardian} /> : art.description && <p className="gal-view__desc">{art.description}</p>}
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
    `priority` is for the first picture on the screen: it loads at once, ahead of other images. */
export function Picture({ image, className, eager = false, priority = false, sizes }: { image: GalleryImage; className: string; eager?: boolean; priority?: boolean; sizes?: string }) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  // an image already in the browser's cache can finish before React listens for it
  const ref = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete) setState(img.naturalWidth > 0 ? 'ready' : 'failed')
  }, [])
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
