import { useEffect, useRef, useState } from 'react'
import type { ArcadeGame } from '../arcade/types'

/** The 640px copy beside a game's `cover.webp` (tests/game-covers.test.ts checks each one is there). */
const small = (src: string) => /\/cover(-clean)?\.webp$/.test(src) ? src.replace(/\.webp$/, '-640.webp') : null

/** A game's cover art on a little CRT. Redraws once the pixel font has loaded. The canvas drawing stays underneath as the
    fallback while the artwork loads and if it can't. With text-free artwork (`coverArtClean`), the title is set over it
    in the site's type: the brand kit's cover template. */
export function GameThumb({ game, className = '', sizes = '(max-width: 600px) 92vw, 340px' }: { game: ArcadeGame; className?: string; sizes?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [artFailed, setArtFailed] = useState(false)
  useEffect(() => {
    setArtFailed(false)
    const c = ref.current!; c.width = game.width; c.height = game.height
    const ctx = c.getContext('2d')!; ctx.imageSmoothingEnabled = false
    game.drawCover(ctx)
    document.fonts.load('700 16px Silkscreen').then(() => game.drawCover(ctx), () => {})
  }, [game])
  const art = game.coverArtClean ?? game.coverArt, lite = art && small(art)
  const titled = Boolean(game.coverArtClean) && !artFailed
  return <span className={`thumb crt ${art ? 'thumb--art' : ''} ${titled ? 'thumb--titled' : ''} ${className}`}>
    <canvas ref={ref} aria-hidden="true" />
    {art && !artFailed && <img src={art} srcSet={lite ? `${lite} 640w, ${art} 1280w` : undefined} sizes={lite ? sizes : undefined} alt="" loading="lazy" decoding="async" onError={() => setArtFailed(true)} />}
    {titled && <span className="thumb__title" aria-hidden="true"><b>{game.title}</b>{game.subtitle && <small>{game.subtitle}</small>}</span>}
  </span>
}
