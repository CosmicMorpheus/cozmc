/* The foil brush of the Holo Studio: paint where the foil should shine on an artwork, or erase it again. After the brush
   editor of COZMC Holo Studio 1.3 (studio/brush.js): the selection shows in mint only here, never on the card; what is painted
   is a list of strokes (design.mjs, FINISH), kept with the artwork's look and laid over the picture by the renderer.

   Mouse, touch and pen paint by dragging. With the keyboard: the arrow keys move the brush (Shift: further), Space held down
   paints. Ctrl or Cmd with Z takes a stroke back, with Y or Shift+Z brings it again. Cancel, Escape and the close button leave
   everything as it was; only Apply changes the look. */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { FINISH } from './design.mjs'
import type { Stroke } from './design.mjs'

type Picture = { src: string; srcSet: string; alt: string }
/** The canvas the selection is drawn on, in pixels a side: the strokes themselves are kept as parts of the picture's side. */
const SIDE = 1200, MINT = '#9af9d5'
const fit = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 10000) / 10000
const pointsOf = (strokes: Stroke[]) => strokes.reduce((sum, s) => sum + s.path.length / 2, 0)

export function FoilBrush({ picture, strokes: saved, apply, close }: { picture: Picture; strokes: Stroke[]; apply: (strokes: Stroke[]) => void; close: () => void }): ReactNode {
  const dialog = useRef<HTMLDialogElement>(null), map = useRef<HTMLCanvasElement>(null)
  const [strokes, setStrokes] = useState(saved)
  const [past, setPast] = useState<Stroke[][]>(() => saved.map((_, i) => saved.slice(0, i)))   // (Undo takes back what was there before, stroke by stroke)
  const [future, setFuture] = useState<Stroke[][]>([])
  const [erasing, setErasing] = useState(false)
  const [size, setSize] = useState<number>(FINISH.size.start)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)   // where the brush is; null: not over the picture
  /** what the pointer and the keys work with, as it is right now */
  const now = useRef({ strokes, erasing, size, x: .5, y: .5, active: null as Stroke | null, pointer: null as number | null })
  Object.assign(now.current, { strokes, erasing, size })
  const full = pointsOf(strokes) >= FINISH.maxPoints || strokes.length >= FINISH.maxStrokes

  const mark = ({ path, size, erase }: Stroke, start = 0) => {
    const c = map.current!.getContext('2d')!
    c.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
    c.lineWidth = SIDE * size / 100
    c.strokeStyle = c.fillStyle = MINT
    c.lineJoin = c.lineCap = 'round'
    c.beginPath()
    if (path.length === 2) { c.arc(path[0] * SIDE, path[1] * SIDE, c.lineWidth / 2, 0, 2 * Math.PI); c.fill(); return }
    c.moveTo(path[start] * SIDE, path[start + 1] * SIDE)
    for (let i = start + 2; i < path.length; i += 2) c.lineTo(path[i] * SIDE, path[i + 1] * SIDE)
    c.stroke()
  }
  const redraw = (all: Stroke[]) => { map.current!.getContext('2d')!.clearRect(0, 0, SIDE, SIDE); for (const stroke of all) mark(stroke) }
  /** A step that Undo takes back. */
  const commit = (next: Stroke[]) => { setPast(p => [...p, now.current.strokes].slice(-FINISH.maxStrokes)); setFuture([]); setStrokes(next) }
  const undo = () => { if (now.current.active || !past.length) return; setFuture(f => [...f, strokes]); setStrokes(past[past.length - 1]); setPast(past.slice(0, -1)); redraw(past[past.length - 1]) }
  const redo = () => { if (now.current.active || !future.length) return; setPast(p => [...p, strokes]); setStrokes(future[future.length - 1]); setFuture(future.slice(0, -1)); redraw(future[future.length - 1]) }
  const clear = () => { if (now.current.active || !strokes.length) return; redraw([]); commit([]) }

  const move = (nx: number, ny: number) => {
    const n = now.current
    n.x = fit(nx); n.y = fit(ny)
    setAt({ x: n.x, y: n.y })
    if (!n.active) return
    const p = n.active.path, length = p.length
    if (pointsOf(n.strokes) + length / 2 >= FINISH.maxPoints || (n.x === p[length - 2] && n.y === p[length - 1])) return
    p.push(n.x, n.y)
    mark(n.active, Math.max(0, length - 2))
  }
  const begin = () => {
    const n = now.current
    if (n.active || pointsOf(n.strokes) >= FINISH.maxPoints || n.strokes.length >= FINISH.maxStrokes || (n.erasing && !n.strokes.length)) return
    n.active = { erase: n.erasing, size: n.size, path: [] }
    move(n.x, n.y)
  }
  const end = (cancel = false) => {
    const n = now.current, stroke = n.active
    n.pointer = null
    if (!stroke) return n.strokes
    n.active = null
    if (cancel) { redraw(n.strokes); return n.strokes }
    const next = [...n.strokes, stroke]
    commit(next)
    return next
  }
  const locate = (e: { clientX: number; clientY: number }) => { const r = map.current!.getBoundingClientRect(); move((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) }

  useEffect(() => {
    const d = dialog.current!
    redraw(saved)
    d.showModal()
    return () => d.close()
  }, [])

  return (
    <dialog className="holo-brush" ref={dialog} aria-labelledby="holo-brush-title" aria-describedby="holo-brush-tip" onCancel={e => { e.preventDefault(); close() }}
      onKeyDown={e => {
        const key = e.key.toLowerCase()
        if (!(e.ctrlKey || e.metaKey) || (key !== 'z' && key !== 'y')) return
        e.preventDefault()
        if (e.shiftKey || key === 'y') redo(); else undo()
      }}>
      <div className="holo-brush__bar">
        <h2 id="holo-brush-title">Foil brush</h2>
        <button type="button" aria-label="Close without applying" title="Close without applying" onClick={close}><svg className="holo-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M5 19 19 5" /></svg></button>
      </div>
      <p id="holo-brush-tip">Paint where the foil should shine. Mint shows your selection.</p>
      <div className="holo-brush__tools">
        <div className="holo-brush__mode" role="group" aria-label="Brush mode">
          <button type="button" aria-pressed={!erasing} onClick={() => setErasing(false)}>Paint</button>
          <button type="button" aria-pressed={erasing} onClick={() => setErasing(true)}>Erase</button>
        </div>
        <label htmlFor="holo-brush-size">Size</label>
        <input type="range" id="holo-brush-size" min={FINISH.size.min} max={FINISH.size.max} value={size} aria-valuetext={`${size}% of the artwork’s width`}
          style={{ '--pct': `${100 * (size - FINISH.size.min) / (FINISH.size.max - FINISH.size.min)}%` } as never} onChange={e => setSize(Number(e.target.value))} />
        <output htmlFor="holo-brush-size">{size}%</output>
      </div>
      <div className="holo-brush__paper">
        <img src={picture.src} srcSet={picture.srcSet} sizes="(max-width: 700px) 90vw, 590px" alt={picture.alt} draggable={false} />
        <canvas ref={map} width={SIDE} height={SIDE} tabIndex={0} role="application" aria-label="Foil selection" aria-describedby="holo-brush-keys"
          onPointerDown={e => {
            const n = now.current
            if (!e.isPrimary || e.button !== 0 || n.pointer !== null || n.active) return
            e.currentTarget.setPointerCapture(e.pointerId)
            n.pointer = e.pointerId
            locate(e); begin()
          }}
          onPointerMove={e => { const n = now.current; if (n.pointer === e.pointerId || (!n.active && e.isPrimary && e.pointerType !== 'touch')) locate(e) }}
          onPointerUp={e => { if (now.current.pointer !== e.pointerId) return; locate(e); end(); if (e.pointerType !== 'mouse') setAt(null) }}
          onPointerCancel={e => { if (now.current.pointer === e.pointerId) { end(true); setAt(null) } }}
          onLostPointerCapture={e => { if (now.current.pointer === e.pointerId) { end(true); setAt(null) } }}
          onPointerLeave={() => { if (!now.current.active) setAt(null) }}
          onFocus={() => move(now.current.x, now.current.y)}
          onBlur={() => { if (now.current.pointer === null) end(); setAt(null) }}
          onKeyDown={e => {
            const n = now.current
            if (n.pointer !== null || e.ctrlKey || e.metaKey || e.altKey) return
            const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
            if (e.key === ' ') { e.preventDefault(); if (!e.repeat) begin() }
            else if (way) { e.preventDefault(); const step = e.shiftKey ? .05 : .005; move(n.x + step * way[0], n.y + step * way[1]) }
          }}
          onKeyUp={e => { if (e.key === ' ' && now.current.pointer === null) end() }} />
        {at && <span className="holo-brush__cursor" data-erase={erasing || undefined} style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, width: `${size}%` }} />}
        <span id="holo-brush-keys" data-above={(at?.y ?? 0) > .8 || undefined}>Move with the arrow keys. Hold Space to paint or erase.</span>
      </div>
      <p className="holo-brush__warning" role="status">{full ? 'Brush limit reached. Undo a stroke or clear the selection to keep painting.' : ''}</p>
      <div className="holo-brush__footer">
        <button type="button" aria-disabled={!past.length} onClick={undo}>Undo</button>
        <button type="button" aria-disabled={!future.length} onClick={redo}>Redo</button>
        <button type="button" aria-disabled={!strokes.length} onClick={clear}>Clear</button>
        <button type="button" onClick={close}>Cancel</button>
        <button type="button" className="holo-brush__apply" onClick={() => apply(end())}>Apply foil</button>
      </div>
    </dialog>
  )
}
