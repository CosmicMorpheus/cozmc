import { useState, type CSSProperties } from 'react'

// The COZMC puzzle logo, animated after the founder's video (Dec 2026), on an 11 s loop:
// loose pieces drift into place, gather and fuse into the solid lettering (seams first, then smooth), a gleam
// runs across it, it holds, cracks along the seams, bursts apart and drifts back in. Click to start it over.
// Pieces are cut from the logo still and the seamed lettering from a frame of the video; the solid lettering is the
// official wordmark (brand/README.md). Each piece row is [file, left, top, width, height] in percent of the pieces logo;
// FUSED is where the seamed lettering sits in that box, and WORDMARK where the official one lines up with it, letter for
// letter, at its own proportions (912 x 241).
const BASE = '/assets/cozmc-puzzle/'
const PIECES: [string, number, number, number, number][] = [
  ['p16.webp', 0.0, 56.923, 8.611, 23.462],
  ['p07.webp', 0.556, 25.769, 8.472, 29.615],
  ['p19.webp', 2.639, 70.0, 16.667, 27.308],
  ['p05.webp', 3.889, 6.923, 17.917, 23.846],
  ['p14.webp', 18.333, 50.385, 8.056, 28.462],
  ['p23.webp', 19.306, 80.769, 8.056, 19.231],
  ['p11.webp', 19.861, 29.231, 7.5, 20.769],
  ['p00.webp', 20.833, 0.0, 8.75, 24.615],
  ['p21.webp', 28.333, 73.462, 9.722, 21.154],
  ['p01.webp', 30.556, 1.923, 9.028, 21.538],
  ['p15.webp', 33.194, 54.231, 7.639, 20.0],
  ['p08.webp', 33.472, 26.923, 7.639, 28.846],
  ['p12.webp', 40.556, 48.846, 8.333, 25.0],
  ['p20.webp', 37.778, 70.385, 19.306, 25.385],
  ['p09.webp', 44.583, 26.923, 8.611, 25.769],
  ['p02.webp', 41.111, 3.462, 15.972, 24.615],
  ['p22.webp', 58.333, 73.846, 7.917, 21.154],
  ['p03.webp', 58.611, 4.615, 10.0, 21.154],
  ['p10.webp', 58.333, 28.846, 13.194, 37.308],
  ['p17.webp', 64.444, 63.846, 6.944, 27.692],
  ['p18.webp', 69.583, 65.769, 10.972, 28.462],
  ['p06.webp', 69.167, 9.231, 12.083, 46.538],
  ['p13.webp', 80.694, 48.846, 18.333, 48.846],
  ['p04.webp', 81.944, 6.154, 18.056, 40.769],
]
const FUSED = { x: 6.853, y: 19.66, w: 87.281, h: 64.428 }
const WORDMARK = { x: 6.571, y: 20.09, w: 86.858, h: 63.562 }

// a fixed scatter per piece, so the loop looks the same every time: loose (where it drifts in from) and wide (the
// burst), both pushed away from the middle of the logo, in percent of the piece's own size
function scatter(i: number, x: number, y: number, w: number, h: number) {
  const r = (n: number) => { const v = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v) - .5 }
  const cx = x + w / 2 - 50, cy = y + h / 2 - 50
  const pct = (ox: number, size: number) => `${(ox / size * 100).toFixed(1)}%`
  return {
    '--lx': pct(cx * .2 + r(1) * 12, w), '--ly': pct(cy * .4 + r(2) * 26, h), '--lr': `${(r(3) * 70).toFixed(0)}deg`,
    '--wx': pct(cx * .32 + r(4) * 14, w), '--wy': pct(cy * .6 + r(5) * 28, h), '--wr': `${(r(6) * 160).toFixed(0)}deg`,
  }
}
const box = (b: { x: number; y: number; w: number; h: number }): CSSProperties => ({ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` })

export function PuzzleLogo({ className = '' }: { className?: string }) {
  const [run, setRun] = useState(0)
  const fused = box(FUSED), wordmark = box(WORDMARK)
  return (
    <div key={run} className={`plogo ${className}`} role="img" aria-label="COZMC" title="Play again" onClick={() => setRun(n => n + 1)}
      style={{ '--gx': `${FUSED.x + FUSED.w / 2}%`, '--gy': `${FUSED.y + FUSED.h / 2}%` } as CSSProperties}>
      <div className="plogo__pieces">
        {PIECES.map(([src, x, y, w, h], i) => (
          <img key={src} className="plogo__piece" src={BASE + src} alt="" draggable={false} decoding="async"
            style={{ ...box({ x, y, w, h }), ...scatter(i, x, y, w, h) } as CSSProperties} />
        ))}
      </div>
      <img className="plogo__seamed" src={BASE + 'seamed.webp'} alt="" draggable={false} style={fused} />
      <img className="plogo__solid" src="/assets/cozmc-wordmark-v2-912.webp" alt="" draggable={false} style={wordmark} />
      <span className="plogo__shine" aria-hidden="true" style={wordmark} />
    </div>
  )
}
