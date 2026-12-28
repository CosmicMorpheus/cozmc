/**
 * Table-space billiards, SI units. +x right, +y down and +z into the cloth.
 * See the WPA equipment specifications for dimensions. The friction and
 * restitution values are representative tuning choices for a flat, dry table.
 * No cue elevation, jumping, swerve, cloth nap or elastic cushion deformation.
 */
export const W = 2.54, H = 1.27, R = 0.028575, DT = 1 / 240
const D = 2 * R
const SLIDE = 0.2 * 9.81, ROLL = 0.0135 * 9.81, TWIST = 15
const BALL_E = 0.95, RAIL_E = 0.82, BALL_MU = 0.035, RAIL_MU = 0.16
const EPS = 1e-9

export type Ball = {
  id: number
  x: number, y: number
  vx: number, vy: number
  wx: number, wy: number, wz: number
  pocket: number // -1 on the table, otherwise an index into POCKETS
}

export type Hit = {
  kind: 'ball' | 'rail' | 'pocket'
  id: number
  other: number // partner ball ID or index into RAILS / POCKETS
  speed: number
}

export const POCKETS = [
  { x: 0, y: 0 }, { x: W / 2, y: -0.031 }, { x: W, y: 0 },
  { x: 0, y: H }, { x: W / 2, y: H + 0.031 }, { x: W, y: H },
]

const corner = 0.082, side = 0.064, mid = W / 2
const rail = (ax: number, ay: number, bx: number, by: number) => ({ ax, ay, bx, by })
// First six are the straight cushion noses. Each facing is also a solid
// segment. Swept endpoint tests below give the tips their rounded response.
export const RAILS = [
  rail(corner, 0, mid - side, 0), rail(mid + side, 0, W - corner, 0),
  rail(corner, H, mid - side, H), rail(mid + side, H, W - corner, H),
  rail(0, corner, 0, H - corner), rail(W, corner, W, H - corner),
]
for (const i of [1, -1]) {
  for (const j of [1, -1]) {
    const x = i > 0 ? 0 : W, y = j > 0 ? 0 : H
    RAILS.push(
      rail(x + i * corner, y, x + i * 0.018, y - j * 0.050),
      rail(x, y + j * corner, x - i * 0.050, y + j * 0.018),
      rail(mid + i * side, y, mid + i * 0.051, y - j * 0.052),
    )
  }
}
const faces = RAILS.map(({ ax, ay, bx, by }) => {
  const length = Math.hypot(bx - ax, by - ay)
  return {
    ax, ay, bx, by, length, tx: (bx - ax) / length, ty: (by - ay) / length,
    left: Math.min(ax, bx) - R, right: Math.max(ax, bx) + R,
    top: Math.min(ay, by) - R, bottom: Math.max(ay, by) + R,
  }
})

export function ball(id: number, x: number, y: number): Ball {
  return { id, x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, pocket: -1 }
}

/** Horizontal cue impulse. Positive top follows and positive side means right
 * English when viewed from behind the cue. Keep the tip within 0.48 radii. */
export function strike(cue: Ball, angle: number, speed: number, side: number, top: number) {
  if (cue.pocket >= 0) return
  const v = Math.max(0, Math.min(12, speed))
  const spin = 1.2 / (R * Math.max(1, Math.hypot(side, top)))
  cue.vx = Math.cos(angle) * v
  cue.vy = Math.sin(angle) * v
  cue.wx = top * spin * cue.vy
  cue.wy = -top * spin * cue.vx
  cue.wz = -side * spin * v
}

/** Contact slip is v + omega x (0, 0, R). Since I = 2mR²/5, reducing
 * linear speed by dv reduces slip by 7dv/2. Split exactly at pure roll. */
function friction(b: Ball, dt: number) {
  const sx = b.vx + R * b.wy, sy = b.vy - R * b.wx
  const slip = Math.sqrt(sx * sx + sy * sy)
  if (b.wz) b.wz = Math.sign(b.wz) * Math.max(0, Math.abs(b.wz) - TWIST * dt)
  if (slip > EPS) {
    const sliding = Math.min(dt, slip / (3.5 * SLIDE))
    const k = sliding * SLIDE / slip
    b.vx -= sx * k
    b.vy -= sy * k
    b.wx += 2.5 * sy * k / R
    b.wy -= 2.5 * sx * k / R
    dt -= sliding
    if (dt <= 0) return
  }
  const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy)
  if (speed <= ROLL * dt + EPS) {
    b.vx = b.vy = b.wx = b.wy = 0
    return
  }
  const k = 1 - ROLL * dt / speed
  b.vx *= k
  b.vy *= k
  b.wx = b.vy / R
  b.wy = -b.vx / R
}

// Earliest intersection of a relative path with a disk. Infinity means a
// separating pair, a tangent or a miss. The second form avoids cancellation
// near a frozen rack and returns zero for approaching objects already touching.
function diskTime(x: number, y: number, vx: number, vy: number, r: number, limit: number) {
  const approach = -(x * vx + y * vy)
  if (approach <= r * EPS) return Infinity
  const gap = x * x + y * y - r * r
  if (gap > 2 * approach * limit) return Infinity
  if (gap <= 0) return 0
  const disc = approach * approach - (vx * vx + vy * vy) * gap
  return disc <= 0 ? Infinity : gap / (approach + Math.sqrt(disc))
}

type Contact = {
  time: number, a: Ball | null, b: Ball | null, rail: number, nx: number, ny: number
}

function searchRails(a: Ball, c: Contact) {
  const { x, y, vx, vy } = a
  const dx = Math.abs(vx) * c.time, dy = Math.abs(vy) * c.time
  if (x > R + dx && x < W - R - dx && y > R + dy && y < H - R - dy) return
  for (let index = 0; index < faces.length; index++) {
    const f = faces[index]
    if (x + dx < f.left || x - dx > f.right || y + dy < f.top || y - dy > f.bottom) continue
    const px = x - f.ax, py = y - f.ay
    const signed = py * f.tx - px * f.ty
    const sign = signed < 0 ? -1 : 1
    const nx = -f.ty * sign, ny = f.tx * sign
    const toward = -(vx * nx + vy * ny)
    if (toward > EPS) {
      const t = Math.max(0, (Math.abs(signed) - R) / toward)
      if (t <= c.time) {
        const along = (px + t * vx) * f.tx + (py + t * vy) * f.ty
        if (along >= 0 && along <= f.length) {
          c.time = t; c.a = a; c.b = null; c.rail = index; c.nx = nx; c.ny = ny
          continue
        }
      }
    }
    for (let end = 0; end < 2; end++) {
      const ex = end ? x - f.bx : px, ey = end ? y - f.by : py
      const t = diskTime(ex, ey, vx, vy, R, c.time)
      if (t > c.time) continue
      const ux = ex + t * vx, uy = ey + t * vy
      const len = Math.sqrt(ux * ux + uy * uy)
      c.time = t; c.a = a; c.b = null; c.rail = index; c.nx = ux / len; c.ny = uy / len
    }
  }
}

function search(balls: Ball[], c: Contact) {
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i]
    if (a.pocket >= 0) continue
    if (a.vx || a.vy) searchRails(a, c)
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j]
      if (b.pocket >= 0) continue
      const x = a.x - b.x, y = a.y - b.y, vx = a.vx - b.vx, vy = a.vy - b.vy
      if (Math.abs(x) > D + Math.abs(vx) * c.time || Math.abs(y) > D + Math.abs(vy) * c.time) continue
      const t = diskTime(x, y, vx, vy, D, c.time)
      if (t > c.time) continue
      const ux = x + vx * t, uy = y + vy * t
      const len = Math.sqrt(ux * ux + uy * uy)
      c.time = t; c.a = a; c.b = b; c.nx = ux / len; c.ny = uy / len
    }
  }
}

function clampImpulse(value: number, cap: number) {
  return Math.max(-cap, Math.min(cap, value))
}

function collide(a: Ball, b: Ball, nx: number, ny: number) {
  const vx = a.vx - b.vx, vy = a.vy - b.vy
  const speed = -(vx * nx + vy * ny)
  const normal = (1 + BALL_E) * speed / 2
  const slip = -vx * ny + vy * nx - R * (a.wz + b.wz)
  const tangent = clampImpulse(-slip / 7, BALL_MU * normal)
  const dx = nx * normal - ny * tangent, dy = ny * normal + nx * tangent
  a.vx += dx; a.vy += dy; b.vx -= dx; b.vy -= dy
  a.wz -= 2.5 * tangent / R
  b.wz -= 2.5 * tangent / R
  return speed
}

function rebound(a: Ball, nx: number, ny: number) {
  const speed = -(a.vx * nx + a.vy * ny)
  // Cushion nose about 0.27R above center. For an extremely glancing
  // draw shot, shorten the effective lever to keep the impulse separating.
  const transverse = R * (-a.wx * ny + a.wy * nx)
  const h = transverse < 0 ? Math.min(0.27, 0.25 * speed / -transverse) : 0.27
  const span = Math.sqrt(1 - h * h)
  const normal = (1 + RAIL_E) * (speed + h * transverse) / (1 + 2.5 * h * h)
  const slip = -a.vx * ny + a.vy * nx + R * (h * (a.wx * nx + a.wy * ny) - span * a.wz)
  const tangent = clampImpulse(-slip / 3.5, RAIL_MU * normal)
  const dx = nx * normal - ny * tangent, dy = ny * normal + nx * tangent
  a.vx += dx; a.vy += dy
  a.wx += 2.5 * h * dy / R
  a.wy -= 2.5 * h * dx / R
  a.wz -= 2.5 * span * tangent / R
  return speed
}

function travel(balls: Ball[], dt: number, emit?: (e: Hit) => void) {
  for (const b of balls) {
    if (b.pocket >= 0) continue
    b.x += dt * b.vx
    b.y += dt * b.vy
    // Drop only when the center passes the support edge behind the jaws.
    // Shelf depth is ~34 mm at corners, 6 mm at sides. No capture force.
    const x = Math.min(b.x, W - b.x), y = Math.min(b.y, H - b.y)
    const row = b.y < H / 2 ? 0 : 3
    if (x + y <= 0.034) b.pocket = row + (b.x < mid ? 0 : 2)
    else if (y <= -0.006 && Math.abs(b.x - mid) <= side) b.pocket = row + 1
    else continue
    const speed = Math.hypot(b.vx, b.vy)
    b.vx = b.vy = b.wx = b.wy = b.wz = 0
    emit?.({ kind: 'pocket', id: b.id, other: b.pocket, speed })
  }
}

/** One fixed tick. Keep the array order stable for simultaneous rack contacts.
 * Returns true while any ball is translating or spinning. */
export function step(balls: Ball[], emit?: (e: Hit) => void): boolean {
  for (const b of balls) if (b.pocket < 0) friction(b, DT / 2)
  let left = DT
  const c: Contact = { time: left, a: null, b: null, nx: 0, ny: 0, rail: -1 }
  // Continuous impacts within each drift, bracketed by half-step friction.
  // Bound pathological contact chains rather than letting them hang the UI.
  for (let count = 0; left > 0 && count < 256; count++) {
    c.time = left; c.a = null
    search(balls, c)
    travel(balls, c.time, emit)
    left -= c.time
    const { a, b, nx, ny } = c as Contact
    if (!a) break
    if (a.pocket >= 0 || (b && b.pocket >= 0)) continue
    if (b) {
      const speed = collide(a, b, nx, ny)
      emit?.({ kind: 'ball', id: a.id, other: b.id, speed })
    } else {
      const speed = rebound(a, nx, ny)
      emit?.({ kind: 'rail', id: a.id, other: c.rail, speed })
    }
  }
  let moving = false
  for (const b of balls) {
    if (b.pocket >= 0) continue
    friction(b, DT / 2)
    if (b.vx || b.vy || b.wx || b.wy || b.wz) moving = true
  }
  return moving
}
