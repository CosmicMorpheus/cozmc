import { useEffect, useRef, type CSSProperties } from 'react'
import { mountAfterDark } from './afterDarkPlayback'
import { paintSharpStars } from './sharpStars'

const assetRoot = '/assets/after-dark'
const cover: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }

export function CosmicBackground({ paused }: { paused: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const stars = useRef<HTMLCanvasElement>(null)
  const controller = useRef<ReturnType<typeof mountAfterDark> | undefined>(undefined)
  const firstPause = useRef(paused)

  useEffect(() => {
    if (!host.current || !video.current) return
    const playback = mountAfterDark(host.current, video.current, assetRoot, firstPause.current)
    controller.current = playback
    return () => { playback.destroy(); controller.current = undefined }
  }, [])
  useEffect(() => { controller.current?.setPaused(paused) }, [paused])

  // Sharp stars and a vignette over the soft galaxy on big screens (see sharpStars.ts); repainted on resize.
  useEffect(() => {
    const canvas = stars.current
    const box = host.current
    if (!canvas || !box) return
    let size = ''
    const paint = () => {
      const width = box.clientWidth
      const height = box.clientHeight
      const scale = window.devicePixelRatio || 1
      const next = `${width}x${height}@${scale}`
      if (!width || !height || next === size) return
      size = next
      box.toggleAttribute('data-sharp', paintSharpStars(canvas, width, height, scale))
    }
    paint()
    window.addEventListener('resize', paint, { passive: true })
    return () => window.removeEventListener('resize', paint)
  }, [])

  return (
    <div ref={host} className="cosmic-background" aria-hidden="true" style={{ overflow: 'hidden', background: '#000' }}>
      <picture>
        <source media="(orientation: portrait)" srcSet={assetRoot + '/mobile.webp'} />
        <img alt="" src={assetRoot + '/desktop.webp'} style={cover} />
      </picture>
      <video ref={video} muted loop playsInline preload="none" tabIndex={-1} style={{ ...cover, opacity: 0 }} />
      <div className="cosmic-background__vignette" />
      <canvas ref={stars} className="cosmic-background__stars" />
    </div>
  )
}
