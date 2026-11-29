/* The site background, "After Dark": a looping galaxy video (desktop 1600x900, phone 720x1280) over its still
   poster. Plays only while visible, never with reduced motion or save-data, and pauses with the Pause background
   button and while a game is played. Mark's review package, Nov 29, 2026. */
export function mountAfterDark(host: HTMLElement, video: HTMLVideoElement, assetRoot: string, initiallyPaused = false) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const portrait = matchMedia('(orientation: portrait)')
  const failed = new Set<string>()
  const root = assetRoot.replace(/\/$/, '')
  let paused = initiallyPaused
  let inView = !('IntersectionObserver' in window)
  let visible = true
  let dead = false
  let generation = 0

  const still = () => { video.style.opacity = '0' }
  // a visitor who asked their browser to save data gets the still picture, not a looping video
  const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
  const canPlay = () => !dead && visible && inView && !paused && !reduced.matches && !saveData() && !document.hidden
  const update = () => {
    const token = ++generation
    const device = portrait.matches ? 'mobile' : 'desktop'
    const formats = video.canPlayType('video/mp4') ? ['mp4', 'webm'] : ['webm']
    const url = formats.map(ext => root + '/' + device + '.' + ext).find(path => !failed.has(path))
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
  update()
  return {
    setPaused(value: boolean) { paused = value; update() },
    destroy() {
      dead = true
      generation++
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
