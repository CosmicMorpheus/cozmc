/* "Settled": the page has finished loading, its first screen has stopped filling in, and the browser has had a quiet
   moment. What the first screen doesn't need (the background video, the Home card's video, the news ticker's chain
   data) waits until then, so it doesn't compete with what a visitor sees first.
   - "Stopped filling in": half a second with no new largest paint, where the browser reports those (Chrome, Edge,
     Firefox); elsewhere, half a second after loading. The app draws after the load event on a fast connection, so
     the load event alone comes too early.
   - A backstop settles the page anyway if this takes too long, so nothing waits for ever.
   Outside a browser (tests, server rendering) the page never settles by itself. */
import { useSyncExternalStore } from 'react'

/** How long the first screen must go without a new largest paint, once the page has loaded. */
export const QUIET_MS = 500
/** The longest anything waits, counted from the first time something asks to wait (as the app starts). */
export const SETTLE_BACKSTOP_MS = 6000

let settled = false
let started = false
let paints: PerformanceObserver | undefined
const waiting = new Set<() => void>()

function settle() {
  if (settled) return
  settled = true
  paints?.disconnect()
  for (const run of [...waiting]) {
    waiting.delete(run)
    try { run() } catch (e) { console.error(e) }
  }
}

function start() {
  if (started || typeof window === 'undefined' || typeof document === 'undefined') return
  started = true
  let lastPaint = 0, loadedAt = 0
  try {
    if (PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint')) {
      paints = new PerformanceObserver(list => { for (const e of list.getEntries()) lastPaint = Math.max(lastPaint, e.startTime) })
      paints.observe({ type: 'largest-contentful-paint', buffered: true })
    }
  } catch { /* then the load event and the half second after it decide */ }
  const quietMoment = () => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(settle, { timeout: 1500 })
    else setTimeout(settle, 200)
  }
  const check = () => {
    if (settled) return
    const still = performance.now() - Math.max(lastPaint, loadedAt)
    if (still >= QUIET_MS) quietMoment()
    else setTimeout(check, QUIET_MS - still)
  }
  const loaded = () => { loadedAt = performance.now(); check() }
  if (document.readyState === 'complete') loaded()
  else addEventListener('load', loaded, { once: true })
  setTimeout(settle, SETTLE_BACKSTOP_MS)
}

export const isSettled = () => settled

/** Runs `run` once the page has settled (at once if it has). Returns a function that cancels a run still waiting. */
export function whenSettled(run: () => void): () => void {
  if (settled) { run(); return () => {} }
  start()
  waiting.add(run)
  return () => { waiting.delete(run) }
}

/** True once the page has settled; the component renders again when it does. */
export function useSettled(): boolean {
  return useSyncExternalStore(whenSettled, isSettled, () => false)
}

/** For tests: settle now. */
export function settleNowForTests() { settle() }
