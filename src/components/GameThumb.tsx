import { useEffect, useRef, useState } from 'react'
import type { ArcadeGame } from '../arcade/types'

/** The 640px copy beside a game's `cover.webp` or `cover-clean.webp` (tests/game-covers.test.ts checks each one is there). */
const small = (src: string) => /\/cover(-clean)?\.webp$/.test(src) ? src.replace(/\.webp$/, '-640.webp') : null

/** A game's cover art on a little CRT. Redraws once the pixel font has loaded. Text-free artwork (`coverArtClean`, the brand
    kit's cover template) is shown when there is one; the page beside it always names the game, so the picture carries no
    title (one visible title per card). If that picture can't load, the game's original cover is tried, then the canvas
    drawing underneath stays as the fallback. */
export function GameThumb({ game, className = '', sizes = '(max-width: 600px) 92vw, 340px' }: { game: ArcadeGame; className?: string; sizes?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(0)   // how many pictures in turn couldn't load
  useEffect(() => {
    setFailed(0)
    const c = ref.current!; c.width = game.width; c.height = game.height
    const ctx = c.getContext('2d')!; ctx.imageSmoothingEnabled = false
    game.drawCover(ctx)
    document.fonts.load('700 16px Silkscreen').then(() => game.drawCover(ctx), () => {})
  }, [game])
  const pictures = [game.coverArtClean, game.coverArt].filter((src): src is string => Boolean(src))
  const art = pictures[failed], lite = art && small(art)
  return <span className={`thumb crt ${pictures.length ? 'thumb--art' : ''} ${className}`}>
    <canvas ref={ref} aria-hidden="true" />
    {art && <img key={art} src={art} srcSet={lite ? `${lite} 640w, ${art} 1280w` : undefined} sizes={lite ? sizes : undefined} alt="" loading="lazy" decoding="async" onError={() => setFailed(n => n + 1)} />}
  </span>
}
