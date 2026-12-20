import { useState, type CSSProperties } from 'react'

// The COZMC puzzle logo, animated: the pieces fly in and snap together left to right, then a light runs along the
// gold and the cosmic colours inside the pieces slowly drift. Click it to play the assembly again.
// Pieces are cut from the logo artwork (public/assets/cozmc-puzzle); each row is [file, left, top, width, height]
// in percent of the whole logo, ordered left to right.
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

// a fixed scatter per piece, so the fly-in looks the same on every visit
function scatter(i: number) {
  const r = (n: number) => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x) }
  const ang = r(1) * Math.PI * 2
  return { dx: Math.cos(ang) * (260 + r(2) * 260), dy: Math.sin(ang) * (180 + r(3) * 200), rot: (r(4) - .5) * 300 }
}

export function PuzzleLogo({ className = '' }: { className?: string }) {
  const [run, setRun] = useState(0)
  return (
    <div key={run} className={`plogo ${className}`} role="img" aria-label="COZMC" title="Play again" onClick={() => setRun(n => n + 1)}
      style={{ '--last': `${(PIECES.length - 1) * 55}ms` } as CSSProperties}>
      {PIECES.map(([src, x, y, w, h], i) => {
        const s = scatter(i)
        return <img key={src} className="plogo__piece" src={BASE + src} alt="" draggable={false} decoding="async"
          style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%`,
            '--dx': `${s.dx}%`, '--dy': `${s.dy}%`, '--rot': `${s.rot}deg`, '--d': `${i * 55}ms` } as CSSProperties} />
      })}
      <img className="plogo__cosmic" src={BASE + 'cosmic.webp'} alt="" draggable={false} />
      <span className="plogo__shine" aria-hidden="true" />
    </div>
  )
}
