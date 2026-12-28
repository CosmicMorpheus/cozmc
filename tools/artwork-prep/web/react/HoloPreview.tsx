/** Example React wrapper around mountHoloPreview. Adapt the import paths to the website's source tree.
 *
 * The page must load the three kit scripts (galaxy.js, nebula.js, cozmc-card.js, in that order) for the Holo
 * card to appear; without them, or with `holo={false}`, this shows the static image with its title and credit.
 * The card is created by the adapter, not written as JSX, so no JSX typing for <cozmc-card> is needed.
 *
 * It takes a catalog and an artwork id, never a preset or an image address. A change of catalog, artwork or
 * effect level mounts afresh (the adapter builds the preset once per mount), so drive a slider through
 * `handle.element.configure` in your own code if you need one.
 */
import { useEffect, useRef, useState } from 'react'
import { mountHoloPreview } from '../holo-adapter.mjs'
import type { HoloEffects, HoloPreviewHandle, HoloStatus, PublicCatalog } from '../holo-adapter.mjs'

export interface HoloPreviewProps {
  catalog: PublicCatalog
  artworkId: string
  effects?: HoloEffects
  /** `false` keeps the static image. Default `true`. */
  holo?: boolean
  /** How wide the image shows, as an `<img sizes>` value. */
  sizes?: string
  className?: string
}

/** What the message below the preview follows: the adapter's status, or `invalid` when the mount was refused.
    The figure the adapter adds carries the status itself, as its `data-holo-status` attribute. */
type Shown = HoloStatus | 'invalid'

export function HoloPreview({ catalog, artworkId, effects, holo = true, sizes, className }: HoloPreviewProps) {
  const host = useRef<HTMLDivElement>(null)
  const mounted = useRef<HoloPreviewHandle | null>(null)
  const [shown, setShown] = useState<Shown>('static')
  // Plain numbers as dependencies: a new `effects` object with the same levels must not mount again.
  const foil = effects?.foil
  const stars = effects?.stars
  const tilt = effects?.tilt

  useEffect(() => {
    const node = host.current
    if (!node) return
    // Under StrictMode this effect runs, is cleaned up and runs again: each run owns one handle and removes it.
    let current = true
    let handle: HoloPreviewHandle | null = null
    const levels: HoloEffects = {}
    if (foil !== undefined) levels.foil = foil
    if (stars !== undefined) levels.stars = stars
    if (tilt !== undefined) levels.tilt = tilt
    try {
      // onStatus reports every later change: loaded, failed, failed after it was shown, retrying. Following
      // `handle.ready` alone would miss a card that fails after it was shown (that promise keeps `holo`).
      handle = mountHoloPreview(node, catalog, artworkId, levels, { holo, sizes, onStatus: status => { if (current) setShown(status) } })
      mounted.current = handle
      setShown(handle.status())
    } catch {
      setShown('invalid')
    }
    return () => {
      current = false
      handle?.destroy()
      if (mounted.current === handle) mounted.current = null
    }
  }, [catalog, artworkId, foil, stars, tilt, holo, sizes])

  // The new attempt's statuses arrive through onStatus. `retry()` never rejects.
  const retry = () => { void mounted.current?.retry() }

  return (
    <div className={className}>
      <div ref={host} />
      {/* Always in the page, so a screen reader hears the text when it appears. */}
      <div role="status">
        {shown === 'failed' && 'The Holo preview could not load. The static view is shown instead.'}
        {shown === 'invalid' && 'This artwork cannot be shown.'}
      </div>
      {shown === 'failed' && <button type="button" onClick={retry}>Retry</button>}
    </div>
  )
}
