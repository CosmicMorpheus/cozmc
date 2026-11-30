import { useEffect, useRef, type CSSProperties } from 'react'
import { mountAfterDark } from './afterDarkPlayback'

const assetRoot = '/assets/after-dark-4k'
const cover: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }

export function CosmicBackground({ paused }: { paused: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const controller = useRef<ReturnType<typeof mountAfterDark> | undefined>(undefined)
  const firstPause = useRef(paused)

  useEffect(() => {
    if (!host.current || !video.current) return
    const playback = mountAfterDark(host.current, video.current, assetRoot, firstPause.current)
    controller.current = playback
    return () => { playback.destroy(); controller.current = undefined }
  }, [])
  useEffect(() => { controller.current?.setPaused(paused) }, [paused])

  return (
    <div ref={host} className="cosmic-background" aria-hidden="true" style={{ overflow: 'hidden', background: '#000' }}>
      <picture>
        <source media="(orientation: portrait)" srcSet={assetRoot + '/mobile.webp'} />
        <img alt="" src={assetRoot + '/desktop.webp'} style={cover} />
      </picture>
      <video ref={video} muted loop playsInline preload="none" tabIndex={-1} style={{ ...cover, opacity: 0 }} />
    </div>
  )
}
