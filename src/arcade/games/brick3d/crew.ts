import { type CreatePart, FLOOR, PANEL, subject } from './contract'
import { COUNT, createStance, S, stance } from './crewPose'
import { createSuit } from './crewSuit'

/* ============================================================
   THE BUILDER: the Moonshot astronaut, in the player's suit, standing at
   the left foot of the rig and watching the work. A picture only: the
   game knows nothing of it, and it never comes near the well. The head
   follows the falling piece; an arm goes up for a finished line, both
   for four; in danger they step back and look up; when the well tops
   out they slump and then sit down; before a run they wave. With
   reduced motion: one calm standing pose.
   Driven by the frame and its clock alone; what is remembered from
   picture to picture is looks only.
   ============================================================ */
const K = 0.8                                                             // 26 units tall on their feet: the suit is made 32.5 tall
const HOME = PANEL.crew.x + PANEL.crew.w / 2 - 2, DEPTH = -12, TURN = 0.82  // where they stand, and how far the chest is turned from the well towards us
const HANG = [1.3, -8.8, 1.7, 0.9, -0.2, -1, 0.25, 0.05, 0.45], LEG = [0.6, 0, 0, 0.12, 0, 1, 0]
const STANCES = {
  /** Watching: at ease, the near hand on the hip. */
  stand: stance({ high: 26.0, far: HANG, near: [-0.9, -6.9, 2.6, 1, 0.1, -0.5, 0.7, 0.3, 0.7], legFar: [0.9, 0, 0.6, 0.2, 0, 1, 0], legNear: [0.7, 0, -0.5, 0.1, 0, 1, 0] }),
  /** Reduced motion: both arms down. */
  calm: stance({ high: 26.1, far: HANG, near: HANG, legFar: LEG, legNear: LEG }),
  /** A line: the near fist up. */
  cheer: stance({ high: 26.3, lean: -0.05, bow: 0.05, far: HANG, near: [2.6, 8.9, 1.2, 1, -0.5, -0.2, 0.2, 0, 0.95], legFar: LEG, legNear: LEG }),
  /** Four lines: both arms thrown up, up on the toes. */
  cheer4: stance({ high: 26.5, lean: -0.10, bow: 0.10, far: [3.6, 8.4, 0.8, 1, -0.5, -0.2, 0.2, 0, 0.1], near: [3.6, 8.6, 1.0, 1, -0.5, -0.2, 0.2, 0, 0.1], legFar: [1.1, 0, 0, 0.2, 0, 1, 0.12], legNear: [1.1, 0, 0, 0.2, 0, 1, 0.12] }),
  /** Danger: a step back, hands half up, looking up the well. */
  wary: stance({ high: 25.5, lean: -0.13, bow: 0.13, shift: -0.8, far: [3.2, -3.4, 4.6, 1, -0.7, -0.3, 0.4, -0.5, 0.1], near: [3.0, -4.2, 4.2, 1, -0.7, -0.3, 0.4, -0.5, 0.1], legFar: [1.2, 0, 1.6, 0.2, 0, 1, 0], legNear: [1.0, 0, -1.8, 0.1, 0, 1, 0] }),
  /** Topped out: shoulders down, head down. */
  slump: stance({ high: 24.3, lean: 0.36, bow: -0.30, far: [0.6, -8.7, 2.6, 0.8, -0.1, -1, 0.2, 0, 0.3], near: [0.6, -8.8, 2.2, 0.8, -0.1, -1, 0.2, 0, 0.3], legFar: [0.8, 0, 0.4, 0.3, 0, 1, 0], legNear: [0.8, 0, -0.4, 0.3, 0, 1, 0] }),
  /** And then sat down on the regolith, hands on the knees. */
  sit: stance({ high: 17.0, lean: 0.24, bow: -0.20, ahead: -1.5, far: [-0.4, -6.2, 6.6, 1, -0.4, -0.4, 0.3, 0.2, 0.3], near: [-0.2, -6.4, 6.4, 1, -0.4, -0.4, 0.3, 0.2, 0.3], legFar: [1.4, 0, 9.4, 0.3, 1, 0.4, 0], legNear: [1.2, 0, 7.4, 0.3, 1, 0.6, 0] }),
  /** Before a run: a wave. */
  wave: stance({ high: 26.1, tilt: -0.04, far: HANG, near: [5.6, 6.6, 1.6, 1, -0.9, -0.1, 1.2, 0, 0.05], legFar: LEG, legNear: LEG }),
}

export const createCrew: CreatePart = ({ scene, mats, tier, rules }) => {
  const pose = createStance(), suit = createSuit(mats, tier, pose.skeleton, pose.capsA, pose.capsB), all = suit.all, goal = new Float32Array(COUNT)
  subject(all); suit.glass.castShadow = false; scene.add(all)
  /* what is remembered from picture to picture: looks only */
  let last = -1, cheer = 0, cheerTill = 0, step = 0, seen = false
  const { C, BX, BY, HIDDEN, ROWS, COLS } = rules
  const place = (snap: boolean, dt: number) => {
    const high = pose.update(goal, dt, snap), v = pose.values
    all.position.set(HOME + step + v[S.shift] * K, high * K, DEPTH + v[S.ahead] * K); all.scale.setScalar(K); suit.helmet.quaternion.copy(pose.head)
  }
  return {
    ready: suit.ready,
    update(f, w) {
      const s = f.s, t = f.now / 1000, dt = (f.now - last) / 1000, snap = !seen || f.still || f.calm || dt < 0 || dt > 0.25
      last = f.now; seen = true
      suit.dress(f.skin)
      // what has happened: a line just finished is cheered for a moment longer than the game shows it
      const lines = s.clearing.length
      if (lines) { cheer = lines >= 4 ? 2 : 1; cheerTill = f.now + (lines >= 4 ? 1300 : 700) }
      else if (f.now > cheerTill || f.now < cheerTill - 1400 || f.still) cheer = 0
      const out = f.grey < ROWS, sat = out && (s.overT > 0.75 || f.still)
      const name: keyof typeof STANCES = f.calm ? 'calm' : sat ? 'sit' : out ? 'slump' : f.samples ? 'wave' : cheer === 2 ? 'cheer4' : cheer === 1 || lines ? 'cheer' : f.danger ? 'wary' : 'stand'
      goal.set(STANCES[name]); goal[S.face] = TURN + (name === 'wary' ? -0.25 : name === 'sit' ? -0.42 : 0)
      const back = f.danger && !f.calm && !out ? -3.2 : 0; step = snap ? back : step + (back - step) * Math.min(1, dt * 5)

      // where the visor looks: at the falling piece; up the well in danger; down when it is over; at us to wave
      const hx = HOME + step, hy = goal[S.high] * K; let tx = BX + COLS * C / 2, ty = FLOOR - (BY + 9 * C), near = 0.62
      if (s.cur && !f.samples && !lines) { tx = BX + (s.cur.x + 2) * C; ty = FLOOR - (BY + (s.cur.y - HIDDEN + 1) * C) }
      if (f.calm) { ty = hy + 6 } else if (out) { tx = hx + 22; ty = hy - (sat ? 20 : 30); near = 0.75 } else if (f.samples) { tx = hx + 6; ty = hy + 2; near = 1.6 } else if (f.danger) { ty = FLOOR - BY - 8 } else if (lines || cheer) { ty = FLOOR - (BY + (s.clearing[0] ?? 20) * C - HIDDEN * C); near = 0.7 }
      const dx = tx - hx, dy = Math.max(-34, Math.min(46, ty - hy)), l = Math.hypot(dx, dy) || 1
      goal[S.look] = dx / l; goal[S.look + 1] = dy / l * 0.8; goal[S.look + 2] = near
      goal[S.tilt] += (dy / l) * 0.0; goal[S.lean] -= name === 'stand' || name === 'wary' ? Math.max(0, dy / l) * 0.10 : 0; goal[S.bow] += name === 'stand' || name === 'wary' ? Math.max(0, dy / l) * 0.10 : 0   // looking up, the whole back leans a little

      if (!f.calm && !f.still) {                                          // alive: weight from boot to boot, breath, hands never quite still
        const sway = Math.sin(t * 0.55), breath = Math.sin(t * 1.5)
        goal[S.shift] += sway * (sat ? 0.15 : 0.55); goal[S.tilt] += sway * 0.022; goal[S.high] += breath * 0.06 - Math.abs(sway) * 0.05
        goal[S.far + 2] += Math.sin(t * 0.9 + 1) * 0.35; goal[S.far] += breath * 0.12; goal[S.near + 1] += breath * 0.10
        if (name === 'cheer' || name === 'cheer4') { const pump = Math.sin(t * 13); goal[S.near + 1] += pump * 0.9; if (name === 'cheer4') { goal[S.far + 1] -= pump * 0.9; goal[S.high] += Math.abs(pump) * 0.25 } }
        if (name === 'wary') { goal[S.far + 1] += Math.sin(t * 5.2) * 0.3; goal[S.near + 1] += Math.sin(t * 5.2 + 1.3) * 0.3 }
      }
      if (name === 'wave') { const beat = f.calm || f.still ? 0.4 : Math.sin(t * 6.5); goal[S.near] += beat * 1.5; goal[S.near + 1] -= Math.abs(beat) * 0.4; goal[S.near + 6] += beat * 0.25 }
      place(snap, snap ? 0 : dt)
      suit.blink.value = f.calm ? 1 : 0.75 + 0.25 * Math.sin(f.now * 0.006)
      for (const b of pose.boots) w.contact(all.position.x + b.x * K, 0, all.position.z + b.z * K, 3.0 * K)
      if (sat) w.contact(all.position.x - 1, 0, all.position.z - 3, 5.2 * K)
    },
    showAll() { suit.dress('classic'); goal.set(STANCES.stand); goal[S.face] = TURN; goal[S.look] = 0.6; goal[S.look + 2] = 0.7; place(true, 0); seen = false },
    dispose() { pose.dispose(); suit.dispose() },
  }
}
