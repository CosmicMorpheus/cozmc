/** Nightshift Salvage: the 3D scene. Loaded only when the cabinet is opened (it brings Three.js with it). The models
 * are built here from simple shapes until finished ones arrive; what they are made of and what lights them is in
 * salvageLook.ts, and how a frame is made is in salvagePipeline.ts. The instruments are drawn on top by salvageArt.ts.
 *
 * It reads the game's state and changes nothing. The lane runs along the game's +z, which is the scene's -z, and
 * the tug sits at the scene's z = 0: everything else is placed by how far ahead of the tug it is. */
import {
  ACESFilmicToneMapping, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DirectionalLight, Euler, Group, IcosahedronGeometry,
  InstancedMesh, Matrix4, Mesh, PCFShadowMap, PerspectiveCamera, Points, PointsMaterial, Quaternion, Scene, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, WebGLRenderer, type Material, type Object3D,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mark, whenSettled } from '../gfx/compile'
import { drawnByProcessor, hook } from '../gfx/stage'
import { CARGO_RADIUS, GATE_RADIUS, HAZARD_RADIUS, LANE, MODULES, PULSES, STEER, ahead, type Hazard, type SalvageState } from './salvageEngine'
import { CAM, H, MARKERS, MARKER_X, W, covering, ferryPose, moduleAhead, solidity, type View } from './salvageArt'
import { SUN, VIEW_AHEAD, createLook, mapBySize, type Look } from './salvageLook'
import { RUNGS, createPace } from './salvagePace'
import { EXPOSURE, able, createPipeline } from './salvagePipeline'

/** 'full': every step of the pipeline, as large as the screen and the device allow. 640 and 320: the classic picture, that many pixels across. */
export type Picture = 'full' | 640 | 320
export interface SalvageScene {
  canvas: HTMLCanvasElement
  /** the device has taken the graphics away (phones do, in the background): nothing can be drawn until it gives them back */
  lost(): boolean
  /** they were taken away at some time: what was painted there is gone, so it all has to be made again, even once they are given back */
  taken(): boolean
  /** can this device draw the full picture at all? */
  full: boolean
  /** which picture, and for the full one how many pixels tall the screen shows it */
  setPicture(p: Picture, lines: number): void
  /** the time a drawn frame took: 'out' when even the lightest full picture is too slow here */
  pace(ms: number): '' | 'down' | 'back' | 'out'
  /** what is being drawn now, for the bottom line of the screen */
  readonly lines: number
  /** the next frame is a new shot: nothing of the last one is kept */
  cut(): void
  render(s: SalvageState, v: View): void
  dispose(): void
}

/** Collects a model's parts and joins those made of the same thing, so a model is a few draws and not dozens. */
class Parts {
  private by = new Map<Material, BufferGeometry[]>()
  add(look: Material, g: BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, tile = 3) {
    let shape = g.index ? g.toNonIndexed() : g; if (shape !== g) g.dispose()
    if (tile) mapBySize(shape, tile)
    shape.clearGroups()
    shape.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1)))
    const list = this.by.get(look) ?? []; list.push(shape); this.by.set(look, list)
    return this
  }
  build(shadows = true) {
    const g = new Group()
    for (const [look, list] of this.by) { const m = new Mesh(mergeGeometries(list), look); list.forEach(x => x.dispose()); m.castShadow = shadows && !(look as any).isMeshBasicMaterial; m.receiveShadow = shadows; g.add(m) }
    return g
  }
}
const box = (w: number, h: number, d: number, edge = 0.08) => new RoundedBoxGeometry(w, h, d, 2, Math.min(edge, w / 2.2, h / 2.2, d / 2.2))

/** How far out a rock's surface is in a direction, for a radius of one. */
function bumps(salt: number) {
  const dents = Array.from({ length: 5 }, (_, i) => new Vector3(Math.sin(salt * 3 + i * 2.4), Math.sin(salt * 5 + i * 4.1), Math.cos(salt * 2 + i * 1.7)).normalize())
  return (d: Vector3) => {
    const wave = (f: number, k: number) => Math.sin(d.x * f + salt * 1.7 + k) * Math.sin(d.y * f * 1.13 + salt * 2.3 + k * 2) * Math.sin(d.z * f * 0.91 + salt * 0.9 + k * 3)
    let k = 0.92 + wave(2.1, 0) * 0.34 + wave(4.7, 1) * 0.16 + Math.abs(wave(9.3, 2)) * 0.10
    dents.forEach((c, j) => { const a = d.dot(c), r = 0.86 + j * 0.02; if (a > r) k -= 0.13 * Math.sqrt((a - r) / (1 - r)) })
    return k
  }
}
/** The glowing crack that says the laser can break it: all the way round, from top to bottom, on the rock's own surface. */
function seam(radius: number, salt: number, width: number) {
  const reach = bumps(salt), points = Array.from({ length: 40 }, (_, i) => { const a = i / 40 * Math.PI * 2, d = new Vector3(Math.sin(i * 2.3 + salt) * 0.07 + Math.sin(i * 5.1) * 0.04, Math.cos(a), Math.sin(a)).normalize(); return d.multiplyScalar(reach(d) * radius * 1.004) })
  return new TubeGeometry(new CatmullRomCurve3(points, true), 160, width, 6, true)
}

/** A lump of rock: a fine ball pushed in and out by the direction of each corner, so it stays closed, with a few large dents. */
function rock(radius: number, salt: number, fine = 9) {
  const g = new IcosahedronGeometry(1, fine), at = g.getAttribute('position') as BufferAttribute, d = new Vector3(), reach = bumps(salt)
  const seen = new Map<string, Vector3>(), key = (i: number) => `${Math.round(at.getX(i) * 4e3)},${Math.round(at.getY(i) * 4e3)},${Math.round(at.getZ(i) * 4e3)}`
  const keys = Array.from({ length: at.count }, (_, i) => key(i))
  for (let i = 0; i < at.count; i++) {
    d.fromBufferAttribute(at, i)
    d.multiplyScalar(reach(d) * radius); at.setXYZ(i, d.x, d.y, d.z)
  }
  // smooth across corners that share a place
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  for (let i = 0; i < at.count; i += 3) { a.fromBufferAttribute(at, i); b.fromBufferAttribute(at, i + 1).sub(a); c.fromBufferAttribute(at, i + 2).sub(a); b.cross(c); for (let j = 0; j < 3; j++) { const n = seen.get(keys[i + j]); if (n) n.add(b); else seen.set(keys[i + j], b.clone()) } }
  const normal = g.getAttribute('normal') as BufferAttribute
  keys.forEach((k, i) => { a.copy(seen.get(k)!).normalize(); normal.setXYZ(i, a.x, a.y, a.z) })
  return g
}

function hazardModel(look: Look, h: Hazard, index: number): Object3D {
  const r = HAZARD_RADIUS[h.kind], p = new Parts()
  if (h.kind === 'asteroid') p.add(look.surface('rock', [0xb59f8c, 0x9c938c, 0xa88672][index % 3]), rock(r * 0.98, index + 1), 0, 0, 0, 0, 0, 0, 0).add(look.glow(0xffa03c, 1.6), seam(r * 0.98, index + 1, 0.09), 0, 0, 0, 0, 0, 0, 0)
  else if (h.kind === 'rock') p.add(look.surface('rock', 0xb59f8c), rock(r, index + 1, 5), 0, 0, 0, 0, 0, 0, 0).add(look.glow(0xffa03c, 1.6), seam(r, index + 1, 0.07), 0, 0, 0, 0, 0, 0, 0)
  else if (h.kind === 'marked') p.add(look.surface('rock', 0xa88672), rock(r * 0.98, index + 1), 0, 0, 0, 0, 0, 0, 0).add(look.glow(0xffa03c, 3.4), seam(r * 0.98, index + 1, 0.17), 0, 0, 0, 0, 0, 0, 0)
  else if (h.kind === 'half') p.add(look.surface('rock', 0xa88672), rock(r * 1.05, index + 1).scale(0.85, 1.15, 1.1), 0, 0, 0, 0, 0, 0, 0).add(look.glow(0xff6a24, 1.1), new CylinderGeometry(r * 0.62, r * 0.7, r * 0.3, 11), (h.vx > 0 ? -1 : 1) * r * 0.62, 0, 0, 0, 0, Math.PI / 2, 0)   // the cut face, still hot: no crack, for nothing more will break it
  else if (h.kind === 'booster') {
    // a spent rocket stage: a white tube with bands, a tank dome, an engine bell and its scorched skirt
    const white = look.surface('paint', 0xe6e3ea), dark = look.surface('metal', 0x5a5866, { open: true }), red = look.surface('paint', 0xa8323c)
    p.add(white, new CylinderGeometry(r * 0.42, r * 0.42, r * 1.5, 40, 1), 0, 0, 0, 0, 0, 0, 0).add(red, new CylinderGeometry(r * 0.43, r * 0.43, r * 0.2, 40), 0, r * 0.45, 0, 0, 0, 0, 0)
      .add(white, new SphereGeometry(r * 0.42, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0, r * 0.75, 0).add(dark, new CylinderGeometry(r * 0.42, r * 0.36, r * 0.14, 40), 0, -r * 0.8, 0)
      .add(dark, new CylinderGeometry(r * 0.12, r * 0.34, r * 0.42, 32, 1, true), 0, -r * 1.05, 0).add(red, new CylinderGeometry(r * 0.425, r * 0.425, r * 0.05, 40), 0, -r * 0.55, 0, 0, 0, 0, 0)
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; p.add(dark, box(r * 0.06, r * 1.4, r * 0.06), Math.cos(a) * r * 0.44, 0, Math.sin(a) * r * 0.44) }
  } else if (h.kind === 'truss') {
    // a length of station truss: four rails, the braces between them, and a torn panel
    const metal = look.surface('metal', 0xb8bdcc), rust = look.surface('paint', 0xc08a3a)
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.add(metal, new CylinderGeometry(r * 0.065, r * 0.065, r * 2, 14), x * r * 0.32, 0, z * r * 0.32)
    for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) {
      p.add(metal, new CylinderGeometry(r * 0.035, r * 0.035, r * 0.78, 8), 0, i * r * 0.42, s * r * 0.32, 0, 0, i % 2 ? 1.0 : -1.0)
      p.add(metal, new CylinderGeometry(r * 0.035, r * 0.035, r * 0.78, 8), s * r * 0.32, i * r * 0.42, 0, i % 2 ? 1.0 : -1.0, 0, 0)
    }
    for (const y of [-1, 1]) p.add(rust, box(r * 0.8, r * 0.1, r * 0.8), 0, y * r * 0.92, 0)
  } else {
    // a torn piece of hull
    p.add(look.surface('paint', 0xe0b45c), box(r * 1.5, r * 0.18, r * 1.1), 0, 0, 0, 0.2, 0, 0.35).add(look.surface('metal', 0x8d8a98), box(r * 0.5, r * 0.3, r * 1.4), r * 0.25, r * 0.12, 0, 0, 0.5, 0)
      .add(look.surface('foil', 0xf0b84a), box(r * 0.7, r * 0.5, r * 0.6), -r * 0.35, r * 0.25, 0.1, 0.4, 0.3, 0)
  }
  return p.build()
}

/** A dead satellite: a foil-wrapped body, two solar wings, a dish and its feed. */
function moduleModel(look: Look): Object3D {
  const r = CARGO_RADIUS, p = new Parts(), foil = look.surface('foil', 0xffc24d), frame = look.surface('metal', 0xaab0c0), white = look.surface('paint', 0xf0eef5, { open: true })
  p.add(foil, box(r * 1.0, r * 1.0, r * 1.3, 0.12), 0, 0, 0, 0, 0, 0, 2.4)
  for (const x of [-1, 1]) for (const y of [-1, 1]) p.add(frame, box(r * 0.09, r * 0.09, r * 1.36), x * r * 0.49, y * r * 0.49, 0)
  p.add(look.surface('paint', 0xdedbe6), box(r * 0.5, r * 0.16, r * 0.5), 0, -r * 0.54, r * 0.2).add(frame, new CylinderGeometry(r * 0.2, r * 0.26, r * 0.22, 24), 0, 0, r * 0.74, Math.PI / 2)
  for (const s of [-1, 1]) {
    p.add(frame, new CylinderGeometry(r * 0.05, r * 0.05, r * 0.3, 10), s * r * 0.58, 0, 0, 0, 0, Math.PI / 2)
    p.add(look.surface('solar', 0x3f7bff), box(r * 0.62, r * 0.05, r * 1.0, 0.03), s * r * 0.98, 0, 0, 0, 0, 0, r)
    for (const k of [-1, 1]) p.add(frame, box(r * 0.66, r * 0.07, r * 0.05), s * r * 0.98, 0, k * r * 0.51).add(frame, box(r * 0.05, r * 0.07, r * 1.06), s * r * (0.98 + k * 0.32), 0, 0)
  }
  p.add(white, new SphereGeometry(r * 0.62, 32, 10, 0, Math.PI * 2, 0, 0.85), 0, r * 1.22, 0, Math.PI, 0, 0).add(frame, new CylinderGeometry(r * 0.03, r * 0.03, r * 0.5, 8), 0, r * 0.95, 0)
  p.add(look.glow(0xff5a4a, 3), new SphereGeometry(r * 0.06, 10, 8), 0, r * 1.22, 0)
  return p.build()
}

/** The work tug, built to be seen from behind: a broad hull, a cab, a forked nose, two engines and a bright stern stripe. */
function tugModel(look: Look) {
  const hull = look.surface('paint', 0xdcd9e6), dark = look.surface('metal', 0x6d6a7c), gold = look.surface('paint', 0xe0a02e), glass = look.surface('solar', 0x1c2c48, { rough: 0.5 }), bell = look.surface('metal', 0x8b8794, { open: true }), g = new Group(), p = new Parts()
  p.add(hull, box(2.2, 0.9, 2.8, 0.18)).add(hull, box(1.5, 0.3, 1.9, 0.1), 0, 0.55, 0.1).add(glass, box(1.15, 0.5, 1.1, 0.16), 0, 0.85, -0.45).add(hull, box(1.2, 0.12, 0.9, 0.05), 0, 1.13, -0.4)
    .add(dark, box(2.3, 0.18, 2.4, 0.06), 0, -0.42, 0).add(dark, new CylinderGeometry(0.26, 0.26, 0.7, 20), 0, 0.32, 1.35, 0, 0, Math.PI / 2).add(dark, box(0.9, 0.35, 0.4), 0, 0.15, 1.35)
    .add(dark, new CylinderGeometry(0.02, 0.03, 0.8, 6), 0.45, 1.5, 0.05).add(look.glow(0xff4a3a, 4), new SphereGeometry(0.05, 8, 6), 0.45, 1.92, 0.05)
  for (const s of [-1, 1]) {
    p.add(gold, box(0.36, 0.36, 1.8, 0.08), s * 0.9, -0.1, -2.1).add(gold, box(0.3, 0.3, 0.6, 0.06), s * 0.68, -0.1, -2.95, 0, s * 0.6, 0)
      .add(hull, box(0.85, 0.85, 1.9, 0.2), s * 1.05, 0, 0.7).add(gold, box(0.87, 0.2, 0.3, 0.05), s * 1.05, 0.02, 0.1).add(dark, box(0.55, 0.12, 1.0), s * 1.05, 0.45, 0.8)
      .add(bell, new CylinderGeometry(0.24, 0.40, 0.5, 28, 1, true), s * 1.05, 0, 1.85, Math.PI / 2, 0, 0).add(look.glow(0xffb070, 6), new CylinderGeometry(0.26, 0.26, 0.04, 20), s * 1.05, 0, 1.72, Math.PI / 2, 0, 0)
  }
  p.add(look.glow(0x8dff6a, 2.6), box(1.1, 0.09, 0.05, 0.02), 0, 0.62, 1.07)
  g.add(p.build())
  const flames = [-1, 1].map(s => { const f = new Mesh(new ConeGeometry(0.2, 1.1, 16, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.55), look.glow(0x7ab8ff, 5)); f.position.set(s * 1.05, 0, 1.75); g.add(f); return f })
  g.scale.setScalar(1.36)   // about as wide as what counts as a hit (TUG_RADIUS)
  return { group: g, flames }
}

function ferryModel(look: Look): Object3D {
  const p = new Parts(), hull = look.surface('paint', 0xe9e6f0), dark = look.surface('metal', 0x7a7888), band = look.surface('paint', 0x2f7f8f), light = look.glow(0xffcf7a, 3.2)
  p.add(hull, box(7, 6, 26, 1.3), 0, 0, 0, 0, 0, 0, 6).add(hull, new SphereGeometry(3.3, 32, 20).scale(1.02, 0.86, 1.9), 0, -0.1, -12.6, 0, 0, 0, 6).add(band, box(7.1, 0.7, 24, 0.3), 0, -0.9, 0, 0, 0, 0, 6).add(dark, box(4.6, 1.2, 14, 0.4), 0, 3.2, 2).add(look.surface('solar', 0x1c2c48, { rough: 0.5 }), box(4.2, 0.8, 1.4, 0.3), 0, 1.6, -15.6, 0.45)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 11; i++) p.add(light, box(0.12, 0.8, 0.9, 0.05), s * 3.5, 0.9, -11 + i * 2.1)
    p.add(dark, new CylinderGeometry(1.2, 1.5, 3, 28, 1), s * 1.9, 0, 14, Math.PI / 2).add(look.glow(0x8fd8ff, 6), new CylinderGeometry(1.05, 1.05, 0.1, 24), s * 1.9, 0, 15.5, Math.PI / 2).add(hull, box(0.4, 3.6, 5, 0.15), s * 2.4, 3.8, 9.5, 0, 0, s * -0.25)
  }
  return p.build()
}

const ROWS = 13, STEP = 40   // the lane's lights: rows, and how far apart
const SIDES = 6, RINGS = 13  // the tether, as a thin tube

/** Makes the scene a little at a time, while the flat view plays: `pause` is asked wherever the page may draw, and ends the work by throwing. Every
 * shader goes to the graphics card first, all together, and is waited for without holding the page up; nothing is drawn before they are finished
 * (gfx/compile.ts says why). `wanted` is the picture it will be asked for, and `start` the lane it will show. Fails where there is no WebGL, and
 * where the processor draws it: the game would crawl. */
export async function createScene(coarse: boolean, wanted: Picture, start: SalvageState, pause: () => Promise<void>): Promise<SalvageScene> {
  const renderer = new WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' }), gl = renderer.getContext() as WebGL2RenderingContext
  let taken = false; renderer.domElement.addEventListener('webglcontextlost', () => { taken = true })
  try {
    if (drawnByProcessor(gl) && !hook()?.software) throw new Error('drawn by the processor')
    const made = await make(renderer, coarse, wanted, start, pause)
    if (gl.isContextLost()) throw new Taken()
    return Object.assign(made, { lost: () => gl.isContextLost(), taken: () => taken })
  } catch (e) {
    // told to drop a shader that is still being made, the browser stands still, every tab of it, until that is finished: so wait, then give it all back
    void whenSettled(renderer, async () => {}, 60_000).then(() => { renderer.dispose(); renderer.forceContextLoss() })
    throw taken || gl.isContextLost() ? new Taken() : e
  }
}
/** The graphics were taken away while the scene was being made. */
export class Taken extends Error {}

async function make(renderer: WebGLRenderer, coarse: boolean, wanted: Picture, start: SalvageState, pause: () => Promise<void>): Promise<Omit<SalvageScene, 'lost' | 'taken'>> {
  const gl = renderer.getContext() as WebGL2RenderingContext
  renderer.setPixelRatio(1); renderer.setSize(320, 240, false)
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = EXPOSURE   // for the classic picture; the full one has its own last step
  const full = able(renderer), look = createLook(renderer), scene = new Scene()
  scene.environment = look.environment
  const fov = (2 * Math.atan(H / 2 / CAM.focal) * 180) / Math.PI
  const camera = new PerspectiveCamera(fov, W / H, 0.5, 6000)
  const sun = new DirectionalLight(0xffeccf, 4.2); sun.castShadow = true; scene.add(sun, sun.target)
  Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 1, far: 260 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.5; sun.shadow.mapSize.set(1024, 1024)
  const pipeline = createPipeline(renderer, scene, camera, look.shared)
  await pause()

  /* the far things, which keep their place around the camera: the sky, Earth low in the frame, and stars */
  const far = new Group(); scene.add(far); far.add(...look.far)
  const starAt = new Float32Array(900 * 3), starTint = new Float32Array(900 * 3)
  for (let i = 0; i < 900; i++) {
    const u = (i * 0.61803398875) % 1, y = ((i * 0.75487766625) % 1) * 2 - 1, a = u * Math.PI * 2, r = Math.sqrt(1 - y * y), b = 0.25 + 3.2 * Math.pow((i * 0.56984029) % 1, 7), warm = (i * 0.381966) % 1
    starAt.set([Math.cos(a) * r * 3000, y * 3000, Math.sin(a) * r * 3000], i * 3); starTint.set([b * (0.75 + warm * 0.35), b * 0.88, b * (1.15 - warm * 0.4)], i * 3)
  }
  const starShape = new BufferGeometry(); starShape.setAttribute('position', new BufferAttribute(starAt, 3)); starShape.setAttribute('color', new BufferAttribute(starTint, 3))
  const starLook = new PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, depthWrite: false }), stars = new Points(starShape, starLook); stars.renderOrder = -9.5; far.add(stars)
  far.children.forEach(o => { o.layers.set(1); o.frustumCulled = false })

  /* the lane's lights along its four edges, and dust that shows how fast you are going: both repeat every STEP, so they slide and wrap */
  const slide = new Group(); scene.add(slide)
  const lampRed = look.glow(0xff4238, 2.6), lampGreen = look.glow(0x8dff6a, 2.6), spot = new Matrix4()
  const lamps = new InstancedMesh(box(0.9, 0.9, 0.9, 0.2), lampRed, ROWS * 4); lamps.frustumCulled = false
  for (let i = 0; i < ROWS * 4; i++) lamps.setMatrixAt(i, spot.makeTranslation((i % 2 ? 1 : -1) * LANE.halfWidth, (i % 4 < 2 ? -1 : 1) * LANE.halfHeight, STEP - Math.floor(i / 4) * STEP))
  const DUST = 14, dust = new InstancedMesh(new BoxGeometry(0.07, 0.07, 0.07), look.glow(0x9fb4d8, 0.5), DUST * 5); dust.frustumCulled = false
  for (let i = 0; i < DUST * 5; i++) { const k = i % DUST; dust.setMatrixAt(i, spot.makeTranslation((((k * 0.618) % 1) - 0.5) * 70, (((k * 0.755) % 1) - 0.5) * 46, STEP - Math.floor(i / DUST) * STEP - ((k * 0.57) % 1) * STEP)) }
  slide.add(lamps, dust)

  let first = 0, built = -1, slid = 0, picture: Picture = 640, lines = 480, limit = 1080
  let hazards: Object3D[] = [], halves: Object3D[] = [], gates: Object3D[] = [], modules: Object3D[] = []
  let markers: Object3D[] = []
  let pace = createPace(coarse ? 2 : 0)
  const lane = new Group(); scene.add(lane)
  /** The lane of one run, a model at a time. */
  function* lay(s: SalvageState) {
    lane.traverse(o => (o as Mesh).geometry?.dispose()); lane.clear()
    hazards = []; for (const h of s.hazards) { hazards.push(hazardModel(look, h, hazards.length)); yield }
    // the pieces of every asteroid that can be split are made now, so splitting one never holds up a frame
    halves = s.hazards.filter(h => h.kind === 'marked').flatMap((h, i) => [0, 1].map(k => hazardModel(look, { ...h, kind: 'half', vx: k ? 1 : -1 }, 20 + i * 2 + k)))
    halves.forEach(o => { o.visible = false }); yield
    markers = MARKERS.flatMap(([, colour]) => Array.from({ length: MODULES }, () => { const p = new Parts(), glow = look.glow(new Color(colour).getHex(), 2.4); for (const side of [-1, 1]) p.add(glow, box(0.8, 12, 0.8, 0.2), side * MARKER_X, 0, 0, 0, 0, 0, 0); return p.build(false) }))
    gates = s.gates.map(() => {
      const p = new Parts(), metal = look.surface('metal', 0x8f97ab), paint = look.surface('paint', 0x4f6fa8)
      p.add(metal, new TorusGeometry(GATE_RADIUS + 0.75, 0.55, 14, 72)).add(look.glow(0x59e6ff, 2.8), new TorusGeometry(GATE_RADIUS, 0.2, 8, 72), 0, 0, 0, 0, 0, 0, 0)
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8, k = GATE_RADIUS + 1.3; p.add(i % 2 ? metal : paint, i % 2 ? box(0.9, 1.3, 1.6, 0.15) : box(1.8, 2.2, 2.6, 0.25), Math.cos(a) * k, Math.sin(a) * k, 0, 0, 0, a) }
      return p.build()
    })
    modules = s.modules.map(() => moduleModel(look))
    lane.add(...hazards, ...halves, ...gates, ...modules, ...markers)
    built = s.seed; first = s.hazards.length; pipeline.cut()
  }
  function build(s: SalvageState) { for (const _ of lay(s)) { /* all at once */ } }

  const tug = tugModel(look); scene.add(tug.group); await pause()
  const ferry = ferryModel(look); scene.add(ferry); await pause()
  /* the laser's shots, and the bits of what it breaks */
  const pulses = new InstancedMesh(new CapsuleGeometry(0.16, 1.7, 4, 8).rotateX(Math.PI / 2), look.glow(0x8dff6a, 5), 24), bolt = new InstancedMesh(new CapsuleGeometry(0.55, 3.4, 6, 12).rotateX(Math.PI / 2), look.glow(0x8dffbc, 7), 2)
  const bitsHot = new InstancedMesh(new BoxGeometry(0.5, 0.5, 0.5), look.glow(0xffb45c, 4), 80), bitsGreen = new InstancedMesh(new BoxGeometry(0.3, 0.3, 0.3), look.glow(0x74ffb0, 4), 40)
  const loose = [pulses, bolt, bitsHot, bitsGreen], still = new Quaternion(), where = new Vector3(), big = new Vector3()
  for (const m of loose) { m.frustumCulled = false; m.count = 0; m.layers.set(1); scene.add(m) }   // (layer 1: they move too fast for the last frame to be any guide to this one)
  /* the tether: a tube, so it takes light and shadow like everything else */
  const wireAt = new BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3), wireWas = new BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3), wireOut = new BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3), wire = new BufferGeometry()
  const order: number[] = []; for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES; order.push(a, b, a + SIDES, b, b + SIDES, a + SIDES) }
  wire.setAttribute('position', wireAt); wire.setAttribute('was', wireWas); wire.setAttribute('normal', wireOut); wire.setAttribute('uv', new BufferAttribute(new Float32Array(RINGS * SIDES * 2).map((_, i) => i % 2 ? (i >> 1) % SIDES / SIDES : Math.floor((i >> 1) / SIDES)), 2)); wire.setIndex(order)
  const wireCalm = look.glow(0x8dff6a, 0.9), wireTight = look.glow(0xffb020, 3), tether = new Mesh(wire, wireCalm); tether.frustumCulled = false; tether.castShadow = true; scene.add(tether)

  function size() {
    if (picture !== 'full') { lines = picture === 640 ? 480 : 240; pipeline.setSize(picture, lines, false); shadow(512); return }
    const rung = RUNGS[pace.rung]; lines = Math.max(240, Math.round(Math.min(rung.lines, limit) / 4) * 4)
    pipeline.setSize(lines * W / H, lines, rung.rich); shadow(rung.shadow)
  }
  function shadow(n: number) { if (sun.shadow.mapSize.x === n) return; sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null }

  /* everything is there now, and nothing has been drawn */
  for (const _ of lay(start)) await pause()
  // a load in front of the tug is see-through, with shaders of its own: they are made now too, and not in the middle of the first tow
  const ghosts = new Group(); scene.add(ghosts)
  modules[0].traverse(o => { const m = o as Mesh; if (m.isMesh) { const g = new Mesh(m.geometry, look.ghost(m.material as Material)); g.layers.set(1); ghosts.add(g) } })
  const best = wanted === 'full' && full, shadowsDrawn = pipeline.handOver(best); await pause()
  // while the graphics card makes them all, the maps are worked out
  let from = performance.now(); for (const _ of look.work()) if (performance.now() - from > 8) { await pause(); from = performance.now() }
  await whenSettled(renderer, pause, 60_000)   // (the flat view plays, so there is no hurry; a browser that never says they are finished gets 3D all the same)
  /** Until the graphics card has done what it was asked for: asked for more meanwhile, the page would wait for both. */
  const caughtUp = async () => { for (const there = mark(gl, 30_000); !there();) { await new Promise(go => setTimeout(go, 8)); await pause() } }
  for (const _ of look.paint()) await caughtUp()
  /* One small picture of everything there is, out of sight: the first use of each shader, map and shape costs the graphics card time, which no picture of a run should have to wait for. */
  const all: [Object3D, boolean, boolean][] = []; scene.traverse(o => { all.push([o, o.visible, o.frustumCulled]) })
  for (const [o] of all) { o.visible = true; o.frustumCulled = false }
  camera.position.set(0, CAM.up, CAM.back); camera.rotation.set(-CAM.pitch, 0, 0); pipeline.setSize(64, 48, true); shadow(512)
  if (best) pipeline.render({ still: false, time: 0 }); else pipeline.plain()
  for (const [o, visible, culled] of all) { o.visible = visible; o.frustumCulled = culled }
  scene.remove(ghosts); shadowsDrawn(); pipeline.cut(); await caughtUp()

  return {
    canvas: renderer.domElement, full,
    get lines() { return lines },
    setPicture(p, l) { if (p === 'full' && picture !== 'full') pace = createPace(coarse ? 2 : 0); picture = p === 'full' && !full ? 640 : p; limit = l; size() },
    pace(ms) { if (picture !== 'full') return ''; const said = pace.frame(ms); if (said === 'down' || said === 'back') size(); return said },
    cut() { pipeline.cut() },
    render(s, v) {
      while (hazards.length > first && hazards.length > s.hazards.length) hazards.pop()!.visible = false   // a new lap: the pieces are gone
      if (built !== s.seed || s.hazards.length < hazards.length || s.hazards.length > first + halves.length) build(s)
      while (hazards.length < s.hazards.length) hazards.push(halves[hazards.length - first])
      const t = s.tug
      camera.position.set(v.eye.x, v.eye.y, v.eye.back ?? CAM.back)
      camera.rotation.set(-CAM.pitch, 0, 0)
      far.position.copy(camera.position)
      sun.target.position.set(t.x * 0.6, t.y * 0.6, -26); sun.position.copy(sun.target.position).addScaledVector(SUN, 130)

      const on = ((t.z % STEP) + STEP) % STEP
      slide.position.z = on; if (Math.abs(on - slid) > STEP / 2) for (const o of [lamps, dust]) (o.userData.before as Matrix4 | undefined)?.multiply(spot.makeTranslation(0, 0, on - slid > 0 ? STEP : -STEP))
      slid = on; lamps.material = s.ferry > 0 ? lampGreen : lampRed; dust.visible = !v.reduced
      s.hazards.forEach((h, i) => {
        const dz = ahead(h.z, t.z), o = hazards[i]
        o.visible = !h.gone && dz > -30 && dz < VIEW_AHEAD
        o.position.set(h.x, h.y, -dz)
        const turn = v.reduced ? 0 : v.time
        // the marked one keeps its crack to the pilot, and its pieces turn slowly away from each other
        if (h.kind === 'marked') { o.rotation.set(0.1 * Math.sin(turn * 0.5), 0.12 * Math.sin(turn * 0.4), 0.05); return }
        if (h.kind === 'half') { o.rotation.set(turn * 0.12, 0, v.reduced ? 0 : (130 - h.drift) * 0.004 * (h.vx > 0 ? -1 : 1)); return }
        o.rotation.set(i * 1.3 + turn * (0.25 + (i % 3) * 0.12), i * 0.7 + turn * 0.17, i * 2.1 + turn * (h.kind === 'booster' ? 0.5 : 0.1))
      })
      markers.forEach((o, i) => { const dz = ahead((i % MODULES) * LANE.leg + MARKERS[Math.floor(i / MODULES)][0], t.z); o.visible = dz > -30 && dz < VIEW_AHEAD; o.position.set(0, 0, -dz) })
      for (const m of loose) m.count = 0
      const place = (m: InstancedMesh, x: number, y: number, z: number, size: number) => { if (m.count < m.instanceMatrix.count) m.setMatrixAt(m.count++, spot.compose(where.set(x, y, t.z - z), still, big.setScalar(size))) }
      for (const b of s.shots) place(b.big ? bolt : pulses, b.x, b.y, b.z, 1)
      for (const k of v.sparks ?? []) place(k.hot ? bitsHot : bitsGreen, k.x, k.y, k.z, k.life)
      for (const m of loose) m.instanceMatrix.needsUpdate = true
      s.gates.forEach((g, i) => { const dz = ahead(g.z, t.z), o = gates[i]; o.visible = dz > -12 && dz < VIEW_AHEAD; o.position.set(g.x, g.y, -dz); o.rotation.z = v.reduced ? 0 : v.time * 0.2 })
      s.modules.forEach((m, i) => {
        const dz = moduleAhead(s, m), o = modules[i]
        o.visible = m.state !== 'delivered' && dz > -(v.eye.back ?? CAM.back) - 5 && dz < VIEW_AHEAD
        o.position.set(m.x, m.y, -dz)
        const turn = v.reduced ? 0 : v.time
        o.rotation.set(i + turn * 0.21, i * 2 + turn * 0.33, i * 0.5 + (m.state === 'towed' ? m.vx * 0.8 : 0))
      })

      /* the load is see-through while it is in front of the tug */
      const cover = covering(s, v.eye)
      look.solid(solidity(cover))
      modules.forEach((o, i) => {
        const clear = i === s.towing && cover > 0.01
        if (o.userData.clear === clear) return
        o.userData.clear = clear
        o.traverse(c => { const m = c as Mesh; if (!m.isMesh) return; m.userData.solid ??= m.material; m.material = clear ? look.ghost(m.userData.solid) : m.userData.solid; m.layers.set(clear ? 1 : 0) })
      })

      tug.group.position.set(t.x, t.y, 0)
      // the tug banks into its turns and noses up and down; the camera does not
      tug.group.rotation.set(v.reduced ? 0 : (t.vy / STEER) * 0.22, 0, v.reduced ? 0 : -(t.vx / STEER) * 0.42)
      tug.group.visible = !(!s.over && t.safe > 0 && Math.floor(v.time * 12) % 2 === 0)
      const burn = 0.8 + 0.4 * Math.abs(Math.sin(v.time * 30))
      tug.flames.forEach(f => f.scale.set(1, 1, v.reduced ? 1 : burn))

      const f = ferryPose(s)
      ferry.visible = f.dz > -70 && f.dz < VIEW_AHEAD
      ferry.position.set(f.x, f.y, -f.dz)

      const towed = s.towing >= 0 ? s.modules[s.towing] : null, was = tether.visible
      tether.visible = !!towed
      if (towed) {
        // the cable hangs slack in a curve and pulls straight as the tension comes on
        const ax = t.x, ay = t.y + 0.4, az = 1.9, bx = towed.x, by = towed.y, bz = -(towed.z - t.z), slack = (1 - Math.min(1, s.tension * 3)) * 1.6
        if (was) wireWas.copyArray(wireAt.array)
        const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dz) || 1, sx = dz / l, sz = -dx / l, ux = -dy * sz, uy = dx * sz - dz * sx, uz = dy * sx, ul = Math.hypot(ux, uy, uz) || 1
        for (let i = 0; i < RINGS; i++) {
          const k = i / (RINGS - 1), sag = Math.sin(k * Math.PI) * slack
          for (let j = 0; j < SIDES; j++) {
            const a = j / SIDES * Math.PI * 2, c = Math.cos(a), e = Math.sin(a) / ul, nx = sx * c + ux * e, ny = uy * e, nz = sz * c + uz * e, at = i * SIDES + j
            wireOut.setXYZ(at, nx, ny, nz); wireAt.setXYZ(at, ax + dx * k + nx * 0.09, ay + dy * k - sag + ny * 0.09, az + dz * k + nz * 0.09)
          }
        }
        if (!was) wireWas.copyArray(wireAt.array)
        wireAt.needsUpdate = wireWas.needsUpdate = wireOut.needsUpdate = true
        tether.material = s.tension > 0.6 ? wireTight : wireCalm
      }
      if (picture === 'full') pipeline.render({ still: v.reduced, time: v.time }); else pipeline.plain()
    },
    dispose() {
      scene.traverse(o => (o as Mesh).geometry?.dispose())
      starLook.dispose(); lamps.dispose(); dust.dispose(); loose.forEach(m => m.dispose()); pipeline.dispose(); look.dispose()
      renderer.dispose(); renderer.forceContextLoss()
    },
  }
}
