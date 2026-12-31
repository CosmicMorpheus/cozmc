/* The Adrift scene, built from the Sector 07 art (public/assets/adrift): the nebula behind (in CSS), the COZMC
   freighter with its open airlock and winch, and the floating COZMC explorer. The game draws the tether itself,
   so it can tighten, fray and snap. Placements follow the art's asset guide, in the 520 × 530 scene units of
   scene.ts: the winch centre lands on WINCH, the airlock on DOOR and the suit's carabiner on tetherPoint().
   The two endings (crew safe, signal lost) fade in over the scene once a rescue is over.
   RescueScene finds its moving parts by data-part. */
import { rescuePose, tetherPoint, WINCH, DOOR } from './scene'

// a fixed scatter of pixel stars (same every load), twinkling over the painted nebula
const STARS = Array.from({ length: 36 }, (_, i) => {
  const h = Math.imul(i + 1, 2654435761) >>> 0
  return { x: h % 520, y: (h >>> 9) % 470, s: (h >>> 20) % 7 === 0 ? 3 : 2, d: ((h >>> 13) % 40) / 10 }
})

export function RescueArt({ id = 'ad' }: { id?: string }) {
  const u = (n: string) => `${id}-${n}`
  const p = rescuePose(0), end = tetherPoint(p)
  const actorAt = `translate(${p.x} ${p.y}) rotate(${p.angle}) scale(${p.scale}) translate(-220 -250)`
  const ropeAt = `M${WINCH.x} ${WINCH.y} Q${(WINCH.x + end.x) / 2} ${(WINCH.y + end.y) / 2 + 22} ${end.x} ${end.y}`
  return (
    <>
      <svg className="ad-art" viewBox="0 0 520 530" preserveAspectRatio="xMidYMid meet" role="img" aria-label="The COZMC explorer, tethered to a rescue ship in deep space">
        <defs>
          <filter id={u('glow')} x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <mask id={u('hull')} style={{ maskType: 'alpha' }}><image href="/assets/adrift/freighter.webp" x="11" y="40" width="320" height="160" /></mask>
          <radialGradient id={u('door')}><stop stopColor="#c9ffb8" /><stop offset=".45" stopColor="#8dff6a" stopOpacity=".7" /><stop offset="1" stopColor="#8dff6a" stopOpacity="0" /></radialGradient>
        </defs>
        <g className="ad-stars" aria-hidden="true">
          {STARS.map((s, i) => <rect key={i} x={s.x} y={s.y} width={s.s} height={s.s} style={{ animationDelay: `${s.d}s` }} />)}
        </g>
        {/* the COZMC freighter (its winch centre sits on WINCH, its open airlock on DOOR) */}
        <g className="ad-ship" aria-hidden="true">
          <image className="ad-ship__img" href="/assets/adrift/freighter.webp" x="11" y="40" width="320" height="160" />
          {/* stage 5: red emergency light washing over the hull (only where the ship is) */}
          <rect className="ad-ship__alarm" x="11" y="40" width="320" height="160" mask={`url(#${u('hull')})`} />
          <circle data-part="hatch" className="ad-hatch" cx={DOOR.x} cy={DOOR.y} r="34" fill={`url(#${u('door')})`} opacity=".18" />
        </g>
        {/* the tether: the taut line, a frayed overlay for stage 2 on, and the loose end left after a snap */}
        <path data-part="rope" className="ad-rope" d={ropeAt} fill="none" stroke="#8dff6a" strokeWidth="2.6" strokeLinecap="round" filter={`url(#${u('glow')})`} />
        <path data-part="fray" className="ad-fray" d={ropeAt} fill="none" stroke="#ffb020" strokeWidth="2.6" strokeLinecap="round" />
        <path data-part="loose" className="ad-loose" d={`M${WINCH.x} ${WINCH.y} q30 50 50 70`} fill="none" stroke="#8dff6a" strokeWidth="2.6" strokeLinecap="round" opacity="0" />
        {/* the explorer: a 360 × 360 sprite whose carabiner lands on tetherPoint() */}
        <g data-part="actor" transform={actorAt} aria-hidden="true">
          <image className="ad-explorer" href="/assets/adrift/explorer-sprite.webp" x="71" y="105" width="360" height="360" />
        </g>
        <g data-part="fx" aria-hidden="true" />
        <text data-part="readout" x="260" y="512" textAnchor="middle" fill="#b6d4ba" fontSize="12" fontFamily="monospace" letterSpacing=".7">TETHER SECURE · EXPLORER IN RANGE</text>
      </svg>
      <img className="ad-ending ad-ending--won" src="/assets/adrift/crew-safe.webp" alt="" width={1040} height={1060} loading="lazy" decoding="async" />
      <img className="ad-ending ad-ending--lost" src="/assets/adrift/signal-lost.webp" alt="" width={1040} height={1060} loading="lazy" decoding="async" />
    </>
  )
}
