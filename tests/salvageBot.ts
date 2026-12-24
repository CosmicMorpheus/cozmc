import { CARGO_RADIUS, HAZARD_RADIUS, TUG_RADIUS, ahead, lockable, nextGate, nextModule, type Input, type SalvageState } from '../src/arcade/games/salvageEngine'

/** A plain pilot for the tests: it flies at the next module, latches it, flies at the next gate, and goes round
 * wreckage that is in its way. `care` is how much room it leaves (lane units); a careless bot clips things. */
export function botInput(s: SalvageState, care = 3): Input {
  const { x: tx, y: ty } = aim(s, care), tug = s.tug, dead = 0.5
  return {
    x: tx - tug.x > dead ? 1 : tx - tug.x < -dead ? -1 : 0,
    y: ty - tug.y > dead ? 1 : ty - tug.y < -dead ? -1 : 0,
    tow: s.towing < 0 && lockable(s) != null && s.tick % 2 === 0,
  }
}
/** Where it wants to be across the lane. */
function aim(s: SalvageState, care = 3): { x: number; y: number } {
  const tug = s.tug, towing = s.towing >= 0
  let tx = tug.x, ty = tug.y
  if (towing) { const g = nextGate(s, tug.z).gate; tx = g.x; ty = g.y }
  else { const m = nextModule(s); if (m) { tx = m.x; ty = m.y } }
  // wreckage coming up: if the line to the target passes too close, go round it on the nearer side
  const room = care + (towing ? CARGO_RADIUS + 2 : 0)
  for (const h of s.hazards) {
    const dz = ahead(h.z, tug.z)
    if (dz < -(towing ? 16 : 4) || dz > 55) continue
    const reach = HAZARD_RADIUS[h.kind] + TUG_RADIUS + room
    const dx = tug.x - h.x, dy = tug.y - h.y
    if (dx * dx + dy * dy > reach * reach) continue
    const d = Math.sqrt(dx * dx + dy * dy) || 1
    tx = h.x + (dx / d) * (reach + 1); ty = h.y + (dy / d) * (reach + 1)
    if (d < 0.5) { tx = h.x + reach + 1; ty = h.y }
    break
  }
  return { x: tx, y: ty }
}

/** The same pilot with slow hands: it looks only every `lag` ticks and holds what it decided until the next look. */
export function slowHands(lag: number): (s: SalvageState) => Input {
  let held: Input = {}
  return s => { if (s.tick % lag === 0) held = botInput(s); return { ...held, tow: botInput(s).tow } }
}

/** The same pilot with a thumb on a stick: it eases off as it nears where it is going, instead of tapping full left and right. */
export function thumb(s: SalvageState): Input {
  const want = botInput(s), full = aim(s), soft = (d: number) => Math.max(-1, Math.min(1, d / 5))
  return { x: soft(full.x - s.tug.x - s.tug.vx * 5), y: soft(full.y - s.tug.y - s.tug.vy * 5), tow: want.tow }
}
