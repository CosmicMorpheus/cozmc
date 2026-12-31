/* The foil brush (Holo Studio 1.3, Mark's own Studio): paint where the foil should shine on the artwork. Mint shows what is
   painted. Paint or erase, the brush's size, undo, redo and clear, and Apply foil hands the strokes to the look; Cancel keeps
   the look as it was. By keyboard: the arrow keys move the brush (with Shift, further), and Space held down paints or erases.

   A stroke is { erase, size, path }: its size in % of the artwork's width, its path x, y, x, y… from 0 to 1 across the square
   in which the renderer draws the artwork (public/holo/kit/cozmc-card.js), with the renderer's own limits (STROKES). */
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import { STROKES } from './design.mjs'
import type { Stroke } from './design.mjs'

const SIDE = 1200
const fit = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 10000) / 10000
const numbers = (strokes: Stroke[]) => strokes.reduce((n, s) => n + s.path.length, 0)

type Props = {
  /** the artwork as the Studio shows it */
  art: { src: string; srcSet?: string; alt: string }
  strokes: Stroke[]
  apply: (strokes: Stroke[]) => void
  close: () => void
}

export function FoilBrush({ art, strokes: saved, apply, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), map = useRef<HTMLCanvasElement>(null)
  const [strokes, setStrokes] = useState<Stroke[]>(() => saved.map(s => ({ ...s, path: [...s.path] })))
  const [past, setPast] = useState<Stroke[][]>([]), [future, setFuture] = useState<Stroke[][]>([])
  const [erasing, setErasing] = useState(false), [size, setSize] = useState(8)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const active = useRef<Stroke | null>(null), pointer = useRef<number | null>(null), at = useRef({ x: .5, y: .5 })
  const full = strokes.length >= STROKES.most || numbers(strokes) >= STROKES.numbers

  useEffect(() => { dialog.current?.showModal() }, [])

  /** Draws a stroke, or the part of it from point `start` on. */
  const mark = ({ path, size, erase }: Stroke, start = 0) => {
    const c = map.current?.getContext('2d')
    if (!c) return
    c.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
    c.lineWidth = SIDE * size / 100
    c.strokeStyle = c.fillStyle = '#9af9d5'
    c.lineJoin = c.lineCap = 'round'
    c.beginPath()
    if (path.length === 2) { c.arc(path[0] * SIDE, path[1] * SIDE, c.lineWidth / 2, 0, 2 * Math.PI); c.fill() }
    else {
      c.moveTo(path[start] * SIDE, path[start + 1] * SIDE)
      for (let i = start + 2; i < path.length; i += 2) c.lineTo(path[i] * SIDE, path[i + 1] * SIDE)
      c.stroke()
    }
  }
  // the canvas always shows exactly the strokes there are
  useEffect(() => {
    map.current?.getContext('2d')?.clearRect(0, 0, SIDE, SIDE)
    for (const s of strokes) mark(s)
  }, [strokes])

  const commit = (next: Stroke[]) => { setPast(p => [...p, strokes].slice(-STROKES.most)); setFuture([]); setStrokes(next) }
  const undo = () => { if (active.current || !past.length) return; setFuture(f => [...f, strokes]); setStrokes(past.at(-1)!); setPast(p => p.slice(0, -1)) }
  const redo = () => { if (active.current || !future.length) return; setPast(p => [...p, strokes]); setStrokes(future.at(-1)!); setFuture(f => f.slice(0, -1)) }
  const clear = () => { if (active.current || !strokes.length) return; commit([]) }

  const move = (x: number, y: number) => {
    at.current = { x: fit(x), y: fit(y) }
    setCursor(at.current)
    const stroke = active.current
    if (!stroke) return
    const p = stroke.path, n = p.length
    if (numbers(strokes) + n >= STROKES.numbers || (at.current.x === p[n - 2] && at.current.y === p[n - 1])) return
    p.push(at.current.x, at.current.y)
    mark(stroke, Math.max(0, n - 2))
  }
  const begin = () => {
    if (active.current || full || (erasing && !strokes.length)) return
    active.current = { erase: erasing, size, path: [] }
    move(at.current.x, at.current.y)
  }
  const end = (cancel = false) => {
    pointer.current = null
    const stroke = active.current
    active.current = null
    if (!stroke) return
    if (cancel) setStrokes(s => [...s])   // (drawn again without it)
    else commit([...strokes, stroke])
  }
  const locate = (e: PointerEvent) => { const r = map.current!.getBoundingClientRect(); move((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) }
  const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

  const done = () => { end(); apply(strokes.map(s => ({ ...s, path: [...s.path] }))); close() }

  return (
    <dialog ref={dialog} className="holo-brush" aria-labelledby="holo-brush-title" aria-describedby="holo-brush-tip" onClose={close}
      onKeyDown={e => {
        if (!(e.ctrlKey || e.metaKey) || !['z', 'y'].includes(e.key.toLowerCase())) return
        e.preventDefault()
        if (e.shiftKey || e.key.toLowerCase() === 'y') redo(); else undo()
      }}>
      <div className="holo-brush__bar">
        <h2 id="holo-brush-title">Foil brush</h2>
        <button type="button" className="holo-studio__round" aria-label="Cancel" title="Cancel" onClick={() => dialog.current?.close()}>✕</button>
      </div>
      <p id="holo-brush-tip">Paint where the foil should shine. Mint shows what you’ve painted.</p>
      <div className="holo-brush__tools">
        <div className="holo-brush__mode" role="group" aria-label="Brush mode">
          <button type="button" aria-pressed={!erasing} onClick={() => setErasing(false)}>Paint</button>
          <button type="button" aria-pressed={erasing} onClick={() => setErasing(true)}>Erase</button>
        </div>
        <label className="holo-brush__size">Size
          <input type="range" min={STROKES.minSize} max={STROKES.maxSize} value={size} aria-valuetext={`${size}% of the artwork’s width`}
            style={{ '--pct': `${(size - 1) / 39 * 100}%` } as CSSProperties} onChange={e => setSize(Number(e.target.value))} />
          <output>{size}%</output>
        </label>
      </div>
      <div className="holo-brush__paper">
        <img src={art.src} srcSet={art.srcSet} sizes="(max-width: 700px) 90vw, 600px" alt={art.alt} draggable={false} />
        <canvas ref={map} width={SIDE} height={SIDE} tabIndex={0} role="application" aria-label="Foil selection" aria-describedby="holo-brush-keys"
          onPointerDown={e => {
            if (!e.isPrimary || e.button !== 0 || pointer.current !== null || active.current) return
            e.currentTarget.setPointerCapture(e.pointerId)
            pointer.current = e.pointerId
            locate(e); begin()
          }}
          onPointerMove={e => { if (pointer.current === e.pointerId || (!active.current && e.isPrimary && e.pointerType !== 'touch')) locate(e) }}
          onPointerUp={e => { if (pointer.current !== e.pointerId) return; locate(e); end(); if (e.pointerType !== 'mouse') setCursor(null) }}
          onPointerCancel={e => { if (pointer.current === e.pointerId) { end(true); setCursor(null) } }}
          onLostPointerCapture={e => { if (pointer.current === e.pointerId) { end(true); setCursor(null) } }}
          onPointerLeave={() => { if (!active.current) setCursor(null) }}
          onFocus={() => move(at.current.x, at.current.y)}
          onBlur={() => { if (pointer.current === null) end(); setCursor(null) }}
          onKeyDown={(e: KeyboardEvent) => {
            if (pointer.current !== null || e.ctrlKey || e.metaKey || e.altKey) return
            const way = KEYS[e.key]
            if (e.key === ' ') { e.preventDefault(); if (!e.repeat) begin() }
            else if (way) { e.preventDefault(); const step = e.shiftKey ? .05 : .005; move(at.current.x + step * way[0], at.current.y + step * way[1]) }
          }}
          onKeyUp={e => { if (e.key === ' ' && pointer.current === null) end() }} />
        {cursor && <span className="holo-brush__cursor" data-erase={erasing || undefined} style={{ left: `${cursor.x * 100}%`, top: `${cursor.y * 100}%`, width: `${size}%` }} aria-hidden="true" />}
        <span id="holo-brush-keys" className="holo-brush__keys" data-above={cursor && cursor.y > .8 ? '' : undefined}>Move with the arrow keys. Hold Space to paint or erase.</span>
      </div>
      <p className="holo-brush__warning" role="status">{full ? 'The brush is full. Undo a stroke or clear to paint more.' : ''}</p>
      <div className="holo-studio__buttons holo-brush__footer">
        <button type="button" aria-disabled={!past.length} onClick={undo}>Undo</button>
        <button type="button" aria-disabled={!future.length} onClick={redo}>Redo</button>
        <button type="button" aria-disabled={!strokes.length} onClick={clear}>Clear</button>
        <button type="button" className="holo-brush__apply" onClick={done}>Apply foil</button>
      </div>
    </dialog>
  )
}
