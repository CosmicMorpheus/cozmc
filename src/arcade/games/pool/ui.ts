import { circle, label, lime, gray, sky, milk, line, round, Table, X, Y, S } from './table'
import { face, type Ctx } from './spheres'
import { Session, MAX_TRIES } from './session'

export type Control = 'spin' | 'power' | 'less' | 'more' | 'reset' | 'action' | 'table' | 'replay' | 'help' | 'close' | 'mode' | 'none'
const dark = '#071119', edge = '#264254'
const layouts = [
  { w: 1200, h: 900, spin: 86, cy: 824, r: 55, p0: 292, p1: 649, py: 844, step0: 722, step1: 873, stepY: 842, btn: 951, by: 777, bw: 220, bh: 94 },
  { w: 768, h: 1570, spin: 91, cy: 1468, r: 71, p0: 200, p1: 471, py: 1451, step0: 215, step1: 452, stepY: 1523, btn: 523, by: 1411, bw: 222, bh: 116 }
]
export const angleStep = Math.PI / 720
const turns = ['top right', 'bottom right', 'bottom left', 'top left']
export function oriented(text: string, port: boolean) {
  if (!port) return text
  return text.replace(/(top|bottom) (right|left)|[Tt]op (cushion|rail)|below the center|^(Left|Right) by/g,
    t => turns.includes(t) ? turns[(turns.indexOf(t) + 1) % 4] : t === 'Left by' ? 'Above by' : t === 'Right by' ? 'Below by' :
      t === 'below the center' ? 'left of the center' : t.replace('Top', 'Right').replace('top', 'right'))
}
export class Display {
  portrait = false
  help = false
  hover: Control = 'none'
  down: Control = 'none'
  private table = new Table()
  get l() { return layouts[+this.portrait] }
  /** On the help panel: the way into unranked practice, and back to the five challenges. */
  private get modeButton() {
    return this.portrait ? { x: 62, y: 1064, w: 644, h: 74 } : { x: 224, y: 684, w: 356, h: 62 }
  }
  tablePoint(x: number, y: number) {
    const tx = this.portrait ? (y - 118) / 1.055 : x
    const ty = this.portrait ? 428 - (x - 384) / 1.055 : y
    return { x: (tx - X) / S, y: (ty - Y) / S }
  }
  locate(s: Session, x: number, y: number): Control {
    const { w, h, spin, cy, r, p0, p1, py, step0, step1, stepY, btn, by, bw, bh } = this.l
    const p = this.portrait
    if (this.help) {
      const m = this.modeButton
      return x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h ? 'mode' : 'close'
    }
    if (y < (p ? 88 : 99) && x > w - 97) return 'help'
    if (y < (p ? 88 : 99) && x > w - 207 && s.last && s.phase !== 'rolling') return 'replay'
    if (x >= btn - 12 && x <= btn + bw + 12 && y >= by - 22 && y <= by + bh + 22) return 'action'
    if (s.phase === 'aim') {
      if (Math.hypot(x - spin, y - cy) < r + 16) return 'spin'
      if (x > p0 - 19 && x < p1 + 19 && y > py - 67 && y < py + (p ? 31 : 46)) return 'power'
      if (x >= step0 - 44 && x <= step1 + 44 && Math.abs(y - stepY) < (p ? 40 : 51))
        return x < step0 + 38 ? 'less' : x > step1 - 38 ? 'more' : 'reset'
    }
    if ((s.phase === 'aim' || s.phase === 'place') && y > (p ? 121 : 98) && y < h - (p ? 180 : 148)) return 'table'
    return 'none'
  }
  render(c: Ctx, s: Session) {
    const { w, h } = this.l
    c.setTransform(c.canvas.width / w, 0, 0, c.canvas.height / h, 0, 0)
    c.imageSmoothingEnabled = true
    const back = c.createLinearGradient(0, 0, 0, h)
    back.addColorStop(0, '#071628'); back.addColorStop(.33, '#030713'); back.addColorStop(1, '#060b12')
    c.fillStyle = back; c.fillRect(0, 0, w, h)
    c.save()
    if (this.portrait) { c.translate(384, 118); c.scale(1.055, 1.055); c.rotate(Math.PI / 2); c.translate(0, -428) }
    this.table.draw(c, s)
    c.restore()
    this.top(c, s)
    this.controls(c, s)
    if (this.help) this.helpPanel(c, s)
  }
  private top(c: Ctx, s: Session) {
    const p = this.portrait, { w } = this.l, card = s.card
    const target = s.practice && !s.breaking && s.phase === 'aim' ? this.table.target : -1
    const id = s.practice ? (target > 0 ? target : 8) : card.balls[1].id
    const title = s.practice ? 'Free rack' : card.title
    const names = ['Moon', 'Sun', 'Blue Jupiter', 'Mars', 'Star nursery', 'Lava moon', 'Aurora', 'Star cloud', 'Black hole']
    let desc = s.practice ? target > 0 ? 'Aiming at ' + target + '   /   ' + names[id > 8 ? id - 8 : id] : 'Clear all 15 balls. A scratch gives ball in hand.' : card.goal
    let highlight = milk
    if (s.phase === 'result' || s.phase === 'place') {
      desc = s.feedback; highlight = s.cleared ? lime : '#ffc377'
    } else if (s.replaying) { desc = 'Replay   /   Half speed'; highlight = sky }
    if (!s.practice && !s.replaying && s.phase === 'result' && s.cleared) desc = '+' + s.results[s.level] + '   ' + desc
    face(c, id, p ? 48 : 60, p ? 44 : 54, p ? 35 : 39)
    const tx = p ? 100 : 119
    label(c, title, tx, p ? 43 : 37, p ? 39 : 36, 800, milk, 'left', p ? 212 : 296)
    const info = s.practice ? s.totalShots + (s.totalShots === 1 ? ' shot' : ' shots') : (s.level + 1) + ' / 5'
    label(c, info, p ? 337 : 395, p ? 43 : 37, p ? 24 : 21, 700, sky, 'left', p ? 168 : 240)
    label(c, oriented(desc, p), p ? 20 : tx, p ? 104 : 78, p ? 29 : 25, 500, highlight, 'left', p ? 730 : 652)
    if (!s.practice) {
      if (!p) label(c, 'ATTEMPT', 809, 34, 17, 700, gray)
      const used = s.attempts + (s.phase === 'aim' ? 1 : 0)
      for (let i = 0; i < MAX_TRIES; i++)round(c, (p ? 449 : 809) + i * 33, p ? 38 : 60, 26, 8, 4, i < used ? lime : '#2b3c4e')
    }
    if (p && s.practice) label(c, s.potted + ' / 15', 449, 43, 24, 700, lime, 'left', 98)
    if (!p && s.practice) {
      for (let i = 0; i < 15; i++) {
        const b = s.frame.balls.find(b => b.id === i + 1)
        c.globalAlpha = b?.pocket === -1 ? .36 : 1
        face(c, i + 1, 722 + (i % 8) * 31, 36 + Math.floor(i / 8) * 31, 14)
      }
      c.globalAlpha = 1
    }
    const y = p ? 44 : 54
    const replay = !!s.last && s.phase !== 'rolling'
    c.globalAlpha = replay ? 1 : .34
    const rx = w - 148
    round(c, rx - 44, y - 33, 88, 66, 18, this.hover === 'replay' ? '#173044' : dark, edge, 1.4)
    c.strokeStyle = sky; c.lineWidth = 3.5; c.beginPath(); c.arc(rx, y - 7, 12, -Math.PI * .78, Math.PI * 1.1); c.stroke()
    line(c, rx - 11, y - 9, rx - 11, y - 20, sky, 3); line(c, rx - 11, y - 9, rx, y - 9, sky, 3)
    label(c, 'REPLAY', rx, y + 18, 15, 700, milk, 'center')
    c.globalAlpha = 1
    round(c, w - 89, y - 33, 68, 66, 18, this.hover === 'help' ? '#173044' : dark, edge, 1.4)
    label(c, '?', w - 55, y + 1, 39, 600, milk, 'center')
  }
  private controls(c: Ctx, s: Session) {
    const p = this.portrait
    const { spin, cy, r, p0, p1, py, step0, step1, stepY, btn, by, bw, bh } = this.l
    if (s.phase === 'aim') {
      const { power, side, top, angle } = s.shot
      circle(c, spin, cy, r + 6, '#0c1d2a', this.down === 'spin' ? lime : '#3d576a', 1.5)
      face(c, 0, spin, cy, r)
      line(c, spin - r + 5, cy, spin + r - 5, cy, '#10223199', 1.6); line(c, spin, cy - r + 5, spin, cy + r - 5, '#10223199', 1.6)
      circle(c, spin, cy, r * .78, undefined, '#07142195', 1.6)
      circle(c, spin + side * r * .8, cy - top * r * .8, p ? 13 : 10, '#fe553d', '#fff', 3)
      if (!p) {
        label(c, 'SPIN', 162, 798, 19, 700, gray)
        const mode = Math.abs(side) > Math.abs(top) ? (side > 0 ? 'Right' : 'Left') : top > 0 ? 'Follow' : top < 0 ? 'Draw' : 'Center'
        label(c, mode, 162, 837, 27, 700, milk)
        line(c, 261, 785, 261, 867, edge, 1)
      }
      label(c, s.breaking ? 'BREAK' : 'POWER', p0, py - 43, p ? 23 : 19, 700, gray)
      label(c, power + '%', p1, py - 43, p ? 29 : 26, 750, milk, 'right')
      round(c, p0, py - 7, p1 - p0, 14, 7, '#253847')
      const fill = (p1 - p0) * power * .01
      if (fill > 0) round(c, p0, py - 7, fill, 14, 7, sky)
      for (let i = 1; i < 10; i++)line(c, p0 + i * (p1 - p0) * .1, py + 12, p0 + i * (p1 - p0) * .1, py + 18, '#526879', 1.25)
      circle(c, p0 + fill, py, p ? 16 : 13, milk, '#031223', 3)
      for (const [x, sign, control] of [[step0, -1, 'less'], [step1, 1, 'more']] as const) {
        round(c, x - 29, stepY - 27, 58, 54, 13, this.hover === control ? '#243c51' : '#112335', edge, 1.5)
        line(c, x - sign * 6, stepY - 10, x + sign * 5, stepY, milk, 3.4)
        line(c, x + sign * 5, stepY, x - sign * 6, stepY + 10, milk, 3.4)
      }
      const delta = (angle - (s.practice ? 0 : s.card.angle)) * 180 / Math.PI
      const offset = delta - 360 * Math.round(delta / 360)
      const mid = (step0 + step1) / 2
      if (!p) label(c, 'FINE AIM', mid, 799, 19, 700, gray, 'center')
      label(c, Math.abs(offset) < .01 ? 'Reset' : (offset > 0 ? '+' : '') + offset.toFixed(2) + '°', mid, stepY + 1, p ? 26 : 20, 650, sky, 'center', p ? 145 : 89)
    } else {
      const title = s.phase === 'place' ? 'Ball in hand' : s.phase === 'rolling' ? (s.replaying ? 'Replay' : 'In motion') :
        s.cleared ? 'Nice shot' : s.done ? 'On to the next' : 'Try again'
      const action = s.phase === 'place' ? 'Choose a spot or use the default.' : s.phase === 'rolling' ?
        (s.replaying ? 'The dotted line tracks the Moon.' : 'Finish roll skips the wait.') : s.practice ? 'Rack up for another break.' :
          s.cleared ? 'Replay the stroke or keep going.' : s.done ? 'Three attempts used.' : s.card.hint
      label(c, title, 32, cy - 24, p ? 40 : 33, 800, s.cleared && !s.replaying ? lime : milk)
      label(c, oriented(action, p), 32, cy + 24, p ? 26 : 24, 500, gray, 'left', btn - 60)
    }
    round(c, btn, by + 5, bw, bh, 21, '#376940')
    round(c, btn, by + (this.down === 'action' ? 4 : 0), bw, bh, 21, this.hover === 'action' ? '#b5ff98' : lime)
    label(c, s.action.toUpperCase(), btn + bw / 2, by + bh / 2 + 2, p ? 35 : 31, 850, '#06110d', 'center', bw - 34)
  }
  private helpPanel(c: Ctx, s: Session) {
    const p = this.portrait
    const { w, h } = this.l
    c.fillStyle = '#000915c9'; c.fillRect(0, 0, w, h)
    const pw = p ? 722 : 830, ph = p ? 910 : 660, x = (w - pw) / 2, y = (h - ph) / 2
    round(c, x, y, pw, ph, 30, '#091725', '#355065', 2)
    const tx = x + 39
    label(c, s.practice ? 'Free rack' : s.card.title, tx, y + 64, 47, 800, milk)
    label(c, '×', x + pw - 55, y + 52, 55, 400, gray, 'center')
    const h1 = s.practice ? 'Clear all 15 in as few strokes as you can.' : s.card.hint
    label(c, oriented(h1, p), tx, y + 124, 28, 600, sky, 'left', pw - 78)
    const rows = [
      ['Aim', 'Tap the cloth or drag to set your line.', 'Tap the arrows to fine-tune. Reset restores aim.'],
      ['Spin', 'Move the red dot on the Moon.', 'High for follow, low for draw, sides for English.'],
      ['Power', 'Slide the meter, then press Shoot.', s.practice ? 'Scratch? Tap clear cloth to place the Moon.' : 'Three tries per shot. Earn 1,000, 800 or 600 points.'],
      ['Replay', 'Watch the last shot at half speed.', 'Replays do not change your score.']
    ]
    if (!p) rows[3] = ['Keys', 'Arrows aim and set power. WASD sets spin.', 'Space shoots. R replays. 0 centers spin. ? opens help.']
    rows.forEach(([caption, a, b], i) => {
      const rowY = y + 179 + i * (p ? 141 : 90)
      line(c, tx, rowY - 18, x + pw - 39, rowY - 18, edge)
      label(c, caption, tx, rowY + 10, p ? 29 : 26, 700, lime)
      const left = p ? tx : tx + 131, top = p ? rowY + 49 : rowY + 10
      label(c, a, left, top, p ? 26 : 24, 500, milk, 'left', pw - (left - x) - 36)
      label(c, b, left, top + 34, p ? 26 : 23, 450, gray, 'left', pw - (left - x) - 36)
    })
    const m = this.modeButton
    round(c, m.x, m.y, m.w, m.h, 16, this.hover === 'mode' ? '#243c51' : '#112335', sky, 1.6)
    label(c, s.practice ? 'Back to the challenges' : 'Free rack practice', m.x + m.w / 2, m.y + m.h / 2 + 1, p ? 32 : 27, 750, sky, 'center', m.w - 28)
    const note = s.practice ? 'Starts a new five-shot run.' : 'All 15 balls, unranked.' + (s.totalShots ? ' Ends this run.' : '')
    if (p) {
      label(c, note, w / 2, m.y + 101, 24, 450, gray, 'center')
      label(c, 'Tap to return', w / 2, m.y + 141, 26, 750, lime, 'center')
    } else {
      label(c, note, m.x + m.w + 28, m.y + 15, 22, 450, gray, 'left', 368)
      label(c, 'Tap to return', m.x + m.w + 28, m.y + 46, 26, 750, lime)
    }
  }
}
