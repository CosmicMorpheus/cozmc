import { useEffect, useRef } from 'react'
import type { IntroPage } from './types'

/** A game's introduction, laid over its screen: one page at a time, in the page's own type so it is sharp at any size,
 * while the game acts each page out above the words. */
export function Intro({ pages, page, focus, onPage, onShow, onSkip, onStart }: {
  pages: IntroPage[]
  page: number
  /** opened with a button: the keyboard's place moves here with it */
  focus: boolean
  onPage: (page: number) => void
  /** the page is up: `covered` is the share of the screen its words take */
  onShow: (page: number, covered: number) => void
  onSkip: () => void
  onStart: () => void
}) {
  const card = useRef<HTMLDivElement>(null), show = useRef(onShow); show.current = onShow
  const { title, text } = pages[page], last = page === pages.length - 1
  useEffect(() => {
    const el = card.current!, screen = el.closest('.screen')!
    let was = -1
    const tell = () => { const picture = (screen.querySelector('canvas') ?? screen).getBoundingClientRect(), covered = Math.max(0, Math.round((picture.bottom - el.getBoundingClientRect().top) / Math.max(1, picture.height) * 50) / 50); if (covered !== was) { was = covered; show.current(page, covered) } }
    tell()
    const watch = new ResizeObserver(tell); watch.observe(el); watch.observe(screen)
    return () => watch.disconnect()
  }, [page, title, text])   // the words change with the mode as well: another clip then
  useEffect(() => { if (focus) card.current?.focus({ preventScroll: true }) }, [])
  return (
    <div className="intro" role="group" aria-label="How to play">
      <button type="button" className="intro__skip" onClick={onSkip}>Skip</button>
      <div className="intro__card" ref={card} tabIndex={-1}>
        <div aria-live="polite">
          <h3>{title}</h3>
          <p>{text}</p>
        </div>
        <div className="intro__nav">
          <button type="button" className="btn btn--ghost btn--sm" aria-disabled={page === 0} onClick={() => { if (page) onPage(page - 1) }}>Back</button>
          <span className="intro__at" aria-label={`Page ${page + 1} of ${pages.length}`}>{pages.map((p, i) => <i key={p.title} className={i === page ? 'on' : ''} />)}</span>
          <button type="button" className="btn btn--phos btn--sm" onClick={() => last ? onStart() : onPage(page + 1)}>{last ? 'Start' : 'Next'}</button>
        </div>
      </div>
    </div>
  )
}
