/* The site background, "After Dark": a looping galaxy video over its still poster. Mark's 4K masters (Nov 30,
   2026) as 3840x2160 for big high-resolution screens, 1920x1080 for others and 1080x1920 for phones. Plays only while visible, never with reduced motion or save-data, and pauses with the Pause background
   button and while a game is played. Mark's review package, Nov 29, 2026.
   The clip (1.6 MB on a phone) starts downloading only once the page has settled (src/lib/settled.ts), so it never
   competes with the first screen; the still picture shows until then. */
import { whenSettled } from '../lib/settled'

/** Device pixels across from which the 4K clip (3840x2160) is used instead of the 1080p one. */
export const BIG_SCREEN_PIXELS = 2560

export function mountAfterDark(host: HTMLElement, video: HTMLVideoElement, assetRoot: string, initiallyPaused = false) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const portrait = matchMedia('(orientation: portrait)')
  const failed = new Set<string>()
  const root = assetRoot.replace(/\/$/, '')
  let paused = initiallyPaused
  let inView = !('IntersectionObserver' in window)
  let visible = true
  let settled = false
  let dead = false
  let generation = 0

  const still = () => { video.style.opacity = '0' }
  // a visitor who asked their browser to save data gets the still picture, not a looping video
  const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
  const canPlay = () => !dead && settled && visible && inView && !paused && !reduced.matches && !saveData() && !document.hidden
  const update = () => {
    const token = ++generation
    const mp4 = !!video.canPlayType('video/mp4')
    // a big, high-resolution landscape screen gets the 4K clip first; the 1080p one, then WebM, if that can't play
    const big = Math.max(screen.width, innerWidth) * (devicePixelRatio || 1) >= BIG_SCREEN_PIXELS
    const candidates = portrait.matches ? [...(mp4 ? ['mobile.mp4'] : []), 'mobile.webm']
      : [...(mp4 && big ? ['desktop-2160.mp4'] : []), ...(mp4 ? ['desktop.mp4'] : []), 'desktop.webm']
    const url = candidates.map(name => root + '/' + name).find(path => !failed.has(path))
    if (video.getAttribute('src') !== url || reduced.matches) still()
    if (!canPlay() || !url) { video.pause(); return }
    if (video.getAttribute('src') !== url) video.src = url
    video.play().then(() => {
      if (token === generation && canPlay() && !video.paused) video.style.opacity = '1'
    }).catch(() => {
      if (token === generation) still()
    })
  }
  const onError = () => {
    if (dead) return
    const src = video.getAttribute('src')
    if (src) failed.add(src)
    still()
    update()
  }
  const hide = () => { visible = false; update() }
  const show = () => { visible = true; update() }
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    const latest = entries[entries.length - 1]
    inView = latest.isIntersecting && latest.intersectionRatio > 0
    update()
  }) : undefined
  still()
  observer?.observe(host)
  reduced.addEventListener('change', update)
  portrait.addEventListener('change', update)
  document.addEventListener('visibilitychange', update)
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', show)
  video.addEventListener('error', onError)
  const cancelSettled = whenSettled(() => { settled = true; update() })
  update()
  return {
    setPaused(value: boolean) { paused = value; update() },
    destroy() {
      dead = true
      generation++
      cancelSettled()
      observer?.disconnect()
      reduced.removeEventListener('change', update)
      portrait.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
      video.removeEventListener('error', onError)
      video.pause()
      video.removeAttribute('src')
      video.load()
    },
  }
}
