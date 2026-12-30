import { DT, type Ball } from './physics'

export type Ctx = CanvasRenderingContext2D
export type Rotation = [number, number, number, number]
export const identity = (): Rotation => [1, 0, 0, 0]

// Integrate a world-space angular velocity into a unit quaternion. z points
// into the screen. Orientation is purely visual and never used for collisions.
export function tumble(q: Rotation, b: Ball) {
  const w = Math.hypot(b.wx, b.wy, b.wz)
  if (!w) return
  const half = DT * w * .5, s = Math.sin(half) / w
  const a = Math.cos(half), x = b.wx * s, y = b.wy * s, z = b.wz * s
  const [m, i, j, k] = q
  q[0] = a * m - x * i - y * j - z * k
  q[1] = a * i + x * m + y * k - z * j
  q[2] = a * j + y * m + z * i - x * k
  q[3] = a * k + z * m + x * j - y * i
}

const colors = ['#fffdf4', '#ffdd04', '#1263cc', '#e44325', '#944dce', '#ff8122', '#00ae70', '#ac1941', '#171827']
const centers = [
  [1081, 1062, 136],
  [168, 170, 134], [475, 170, 133], [778, 171, 134], [1083, 170, 134],
  [168, 473, 134], [475, 473, 134], [779, 472, 134], [1083, 472, 134],
  [168, 771, 134], [474, 771, 134], [778, 771, 134], [1082, 771, 134],
  [168, 1063, 134], [475, 1063, 134], [778, 1063, 134]
]
const N = 192
const maps: Uint8ClampedArray[] = []
let sheet: HTMLImageElement | undefined
let hero: HTMLImageElement | undefined
let loading: Promise<void> | undefined
let scene: Promise<void> | undefined

// Both pictures are fetched when the cabinet opens, never with the site. They must stay behind import(): the daily
// payout job (scripts/daily-payout.ts) loads the games registry in Node, which can't import a picture.
export function artwork() {
  if (!loading) loading = new Promise<void>(resolve => {
    const failed = () => { loading = undefined; resolve() }   // play goes on with drawn balls; the next visit tries again
    const im = new Image()
    im.onload = () => {
      sheet = im
      const tile = document.createElement('canvas')
      tile.width = tile.height = N
      const c = tile.getContext('2d', { willReadFrequently: true })!
      try {
        for (const [x, y, r] of centers) {
          c.drawImage(im, x - r, y - r, 2 * r, 2 * r, 0, 0, N, N)
          maps.push(c.getImageData(0, 0, N, N).data)
        }
      } catch { maps.length = 0 } // A restrictive host can still draw the atlas.
      resolve()
    }
    im.onerror = failed
    import('./art/celestial.webp').then(a => { im.src = a.default }, failed)
  })
  return loading
}

/** The start screen's picture. The cards on the arcade floor and Home show public/assets/cosmic-pool/cover.webp. */
export function observatory() {
  if (!scene) scene = new Promise<void>(resolve => {
    const failed = () => { scene = undefined; resolve() }
    const im = new Image()
    im.onload = () => { hero = im; resolve() }
    im.onerror = failed
    import('./art/observatory.webp').then(a => { im.src = a.default }, failed)
  })
  return scene
}

export function cover(c: Ctx) {
  const { width: w, height: h } = c.canvas
  c.save()
  c.imageSmoothingEnabled = true
  c.fillStyle = '#031625'; c.fillRect(0, 0, w, h)
  if (hero) {
    // Keep the complete line-up visible even in a 4:3 thumbnail.
    const height = w * hero.height / hero.width
    c.drawImage(hero, 0, 0, w, height)
  } else {
    // Until the picture arrives (and under the cards' own cover): the same five balls, drawn.
    c.fillStyle = '#0d3b4c'; c.fillRect(0, h * .2, w, h * .8)
    for (const [id, x, y, r] of [[2, .315, .27, .095], [4, .63, .27, .092], [0, .13, .45, .102], [8, .82, .46, .125], [1, .465, .49, .125]])
      face(c, id, w * x, h * y, w * r)
  }
  const g = c.createLinearGradient(0, h * .56, 0, h)
  g.addColorStop(0, '#02060a00'); g.addColorStop(.64, '#03080f'); g.addColorStop(1, '#03060a')
  c.fillStyle = g; c.fillRect(0, h * .56, w, h * .44)
  c.textAlign = 'center'; c.font = 'italic 900 ' + w * .1 + 'px Saira, sans-serif'
  c.fillStyle = '#f7faf3'; c.fillText('COZMC BILLIARDS', w / 2, h * .92, w * .92)
  c.restore()
}

export function face(c: Ctx, id: number, x: number, y: number, r: number) {
  c.save(); c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.clip()
  if (sheet) {
    const [u, v, d] = centers[id]
    c.drawImage(sheet, u - d, v - d, 2 * d, 2 * d, x - r, y - r, 2 * r, 2 * r)
  } else {
    c.fillStyle = colors[id > 8 ? id - 8 : id]; c.fillRect(x - r, y - r, r * 2, r * 2)
    if (id > 8) { c.fillStyle = 'white'; for (const d of [-1, .54]) c.fillRect(x - r, y + r * d, r * 2, .46 * r) }
    if (id) {
      c.fillStyle = 'white'; c.beginPath(); c.arc(x, y, .52 * r, 0, Math.PI * 2); c.fill()
      c.font = 'bold ' + .7 * r + 'px sans-serif'; c.fillStyle = 'black'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(id), x, y)
    }
  }
  c.restore()
}

// Inverse-project each visible surface normal into the supplied hemisphere.
// Repeat the printed face on the opposite pole. Fold only at the equator.
// This is a lit photographic material, so baked reflections remain in the map.
type Tile = { canvas: HTMLCanvasElement, ctx: Ctx, pixels: ImageData, stamp: string }
export class Spheres {
  private tiles = new Map<number, Tile>()
  draw(c: Ctx, id: number, q: Rotation, x: number, y: number, r: number) {
    const tex = maps[id]
    if (!tex || q[0] === 1) { face(c, id, x, y, r); return }
    const dim = Math.min(96, Math.max(36, Math.ceil(2 * r * Math.hypot(c.getTransform().a, c.getTransform().b))))
    let t = this.tiles.get(id)
    if (!t || t.canvas.width !== dim) {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = dim
      const ctx = canvas.getContext('2d')!
      t = { canvas, ctx, pixels: ctx.createImageData(dim, dim), stamp: '' }; this.tiles.set(id, t)
    }
    const stamp = q.join(',')
    if (t.stamp !== stamp) {
      const [w, a, b, d] = q
      const xx = 1 - 2 * (b * b + d * d), xy = 2 * (a * b + w * d), xz = 2 * (a * d - w * b)
      const yx = 2 * (a * b - w * d), yy = 1 - 2 * (a * a + d * d), yz = 2 * (b * d + w * a)
      const zx = 2 * (a * d + w * b), zy = 2 * (b * d - w * a), zz = 1 - 2 * (a * a + b * b)
      const pixels = t.pixels.data
      let off = 0
      for (let j = 0; j < dim; j++) {
        const v = 2 * (j + .5) / dim - 1
        for (let i = 0; i < dim; i++, off += 4) {
          const u = 2 * (i + .5) / dim - 1, rr = u * u + v * v
          if (rr > 1) continue
          const z = -Math.sqrt(1 - rr)
          const back = zx * u + zy * v + zz * z > 0
          const sx = (.5 + .487 * (xx * u + xy * v + xz * z) * (back ? -1 : 1)) * N | 0
          const sy = (.5 + .487 * (yx * u + yy * v + yz * z)) * N | 0
          const idx = (sy * N + sx) * 4
          const light = 1.13 - .30 * rr - .088 * (u + v)
          pixels[off] = tex[idx] * light
          pixels[off + 1] = tex[idx + 1] * light
          pixels[off + 2] = tex[idx + 2] * light
          pixels[off + 3] = Math.min(255, (1 - rr) * dim * 72)
        }
      }
      t.ctx.putImageData(t.pixels, 0, 0); t.stamp = stamp
    }
    c.drawImage(t.canvas, x - r, y - r, 2 * r, 2 * r)
  }
}
