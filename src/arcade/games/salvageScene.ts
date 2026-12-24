/** Nightshift Salvage: the 3D picture. Loaded only when the cabinet is opened (it brings Three.js with it), drawn
 * small and scaled up with hard pixels for a mid-90s console look, with the instruments drawn sharp on top by
 * salvageArt.ts. Everything here is simple shapes for now: the real models come from Blender as one GLB.
 *
 * It reads the game's state and changes nothing. The lane runs along the game's +z, which is the scene's -z, and
 * the tug sits at the scene's z = 0: everything else is placed by how far ahead of the tug it is. */
import {
  AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, Fog, Group,
  HemisphereLight, IcosahedronGeometry, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Points,
  PointsMaterial, Scene, SphereGeometry, TetrahedronGeometry, TorusGeometry, WebGLRenderer, type Material, type Object3D,
} from 'three'
import { CARGO_RADIUS, GATE_RADIUS, HAZARD_RADIUS, LANE, STEER, ahead, type Hazard, type SalvageState } from './salvageEngine'
import { CAM, H, W, ferryPose, moduleAhead, type View } from './salvageArt'

export interface SalvageScene {
  canvas: HTMLCanvasElement
  /** the device has taken the graphics away (phones do, in the background): nothing can be drawn until it gives them back */
  lost(): boolean
  /** the picture's size in pixels: 320 × 240, or 640 × 480 */
  setSize(width: number, height: number): void
  render(s: SalvageState, v: View): void
  dispose(): void
}

const VIEW_AHEAD = 520, SKY = 0x05050f
const flat = (color: number, emissive = 0) => new MeshLambertMaterial({ color, emissive, flatShading: true })
const glow = (color: number) => new MeshBasicMaterial({ color, fog: false })

/** A lump of rock: a ball with its corners pushed in and out, the same way every time for the same number. */
function rock(radius: number, salt: number) {
  const g = new IcosahedronGeometry(radius, 1), p = g.getAttribute('position') as BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    // by where the corner is, so corners that share a place move together and the rock stays closed
    const k = 0.8 + 0.4 * Math.abs(Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + salt) * 43758.5453 % 1)
    p.setXYZ(i, x * k, y * k, z * k)
  }
  g.computeVertexNormals()
  return g
}

function hazardModel(h: Hazard, index: number): Object3D {
  const r = HAZARD_RADIUS[h.kind], g = new Group()
  if (h.kind === 'asteroid') g.add(new Mesh(rock(r * 0.9, index), flat(0x7d6f66)))
  else if (h.kind === 'booster') {
    // a spent rocket stage: a white tube, a dark band, an engine bell
    const tube = new Mesh(new CylinderGeometry(r * 0.42, r * 0.42, r * 1.7, 8), flat(0xd6d2e0))
    const band = new Mesh(new CylinderGeometry(r * 0.44, r * 0.44, r * 0.22, 8), flat(0x8a2a36)); band.position.y = r * 0.45
    const bell = new Mesh(new ConeGeometry(r * 0.36, r * 0.5, 8, 1, true), flat(0x3b3848)); bell.position.y = -r * 1.0
    g.add(tube, band, bell)
  } else if (h.kind === 'truss') {
    // a length of station truss: four rails and the braces between them
    const rail = new BoxGeometry(r * 0.12, r * 2, r * 0.12), brace = new BoxGeometry(r * 0.7, r * 0.1, r * 0.1), metal = flat(0x9aa0b5)
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const m = new Mesh(rail, metal); m.position.set(x * r * 0.32, 0, z * r * 0.32); g.add(m) }
    for (let i = -2; i <= 2; i++) for (const turn of [0, 1]) { const m = new Mesh(brace, metal); m.position.y = i * r * 0.42; m.rotation.y = turn * Math.PI / 2 + (i % 2 ? 0.6 : -0.6); g.add(m) }
  } else g.add(new Mesh(new TetrahedronGeometry(r * 1.1), flat(0xd9b25a, 0x2a2008)))
  return g
}

/** A dead satellite module: a foil-wrapped body, two solar wings, a dish. */
function moduleModel(): Object3D {
  const g = new Group(), r = CARGO_RADIUS
  g.add(new Mesh(new BoxGeometry(r * 1.1, r * 1.1, r * 1.4), flat(0xd9a842, 0x1c1404)))
  const wing = new BoxGeometry(r * 0.7, r * 0.06, r * 0.8), blue = flat(0x2c5fae, 0x06122a)
  for (const side of [-1, 1]) { const w = new Mesh(wing, blue); w.position.x = side * r * 0.88; g.add(w) }
  const dish = new Mesh(new ConeGeometry(r * 0.45, r * 0.3, 8, 1, true), flat(0xe9e6f2)); dish.position.set(0, r * 0.75, 0); g.add(dish)
  return g
}

/** The work tug, built to be seen from behind: a broad hull, a forked nose, two engines and a bright stern stripe. */
function tugModel() {
  const g = new Group()
  g.add(new Mesh(new BoxGeometry(2.6, 1.0, 2.8), flat(0xcfcbdd)))
  const cab = new Mesh(new BoxGeometry(1.2, 0.6, 1.1), flat(0x3a4a6e, 0x0a1020)); cab.position.set(0, 0.75, -0.5); g.add(cab)
  for (const side of [-1, 1]) {
    const prong = new Mesh(new BoxGeometry(0.4, 0.4, 1.8), flat(0xb9862e)); prong.position.set(side * 0.9, -0.1, -2.2); g.add(prong)
    const pod = new Mesh(new BoxGeometry(0.8, 0.8, 1.0), flat(0x6d6a80)); pod.position.set(side * 0.85, 0, 1.5); g.add(pod)
  }
  const stripe = new Mesh(new BoxGeometry(2.2, 0.22, 0.06), glow(0x5dfc8a)); stripe.position.set(0, 0.25, 1.42); g.add(stripe)
  const flames = [-1, 1].map(side => { const f = new Mesh(new BoxGeometry(0.5, 0.5, 0.2), glow(0xff9d4a)); f.position.set(side * 0.85, 0, 2.02); g.add(f); return f })
  g.scale.setScalar(1.6)   // about as wide as what counts as a hit (TUG_RADIUS)
  return { group: g, flames }
}

function ferryModel(): Object3D {
  const g = new Group()
  g.add(new Mesh(new BoxGeometry(7, 6, 30), flat(0xdcd9ea)))
  const nose = new Mesh(new ConeGeometry(3.6, 7, 4), flat(0xc6c2d8)); nose.rotation.x = -Math.PI / 2; nose.rotation.z = Math.PI / 4; nose.position.z = -18.5; g.add(nose)
  const pane = new BoxGeometry(0.1, 1.1, 1.2), light = glow(0xffd98a)
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) { const w = new Mesh(pane, light); w.position.set(side * 3.52, 0.8, -11 + i * 2.7); g.add(w) }
  for (const side of [-1, 1]) { const e = new Mesh(new BoxGeometry(1.8, 1.8, 0.3), glow(0x8fd8ff)); e.position.set(side * 1.8, 0, 15.1); g.add(e) }
  return g
}

export function createScene(): SalvageScene {
  const renderer = new WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'low-power' })
  renderer.setPixelRatio(1)
  renderer.setSize(320, 240, false)
  const scene = new Scene()
  scene.background = new Color(SKY)
  scene.fog = new Fog(SKY, VIEW_AHEAD * 0.55, VIEW_AHEAD)
  const fov = (2 * Math.atan(H / 2 / CAM.focal) * 180) / Math.PI
  const camera = new PerspectiveCamera(fov, W / H, 0.5, 4000)
  scene.add(new AmbientLight(0x4a4f78, 1.1), new HemisphereLight(0x9cc8ff, 0x1a2a55, 0.9))
  const sun = new DirectionalLight(0xfff2d8, 2.4); sun.position.set(0.6, 0.9, 0.5); scene.add(sun)

  /* the far things, which keep their place around the camera: stars, and Earth low in the frame */
  const far = new Group(); scene.add(far)
  const starAt = new Float32Array(420 * 3)
  for (let i = 0; i < 420; i++) {
    const u = (i * 0.61803398875) % 1, w = (i * 0.75487766625) % 1, a = u * Math.PI * 2, y = w * 1.6 - 0.6, r = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y)))
    starAt.set([Math.cos(a) * r * 2600, y * 2600, Math.sin(a) * r * 2600], i * 3)
  }
  const starShape = new BufferGeometry(); starShape.setAttribute('position', new BufferAttribute(starAt, 3))
  far.add(new Points(starShape, new PointsMaterial({ color: 0xcfd4ff, size: 2, sizeAttenuation: false, fog: false })))
  const earth = new Mesh(new SphereGeometry(1500, 40, 24), new MeshLambertMaterial({ color: 0x2a6fc0, emissive: 0x08204a, flatShading: true, fog: false }))
  earth.position.set(-400, -2010, -600); far.add(earth)
  const cloud = new Mesh(new SphereGeometry(1506, 14, 9), new MeshLambertMaterial({ color: 0xdfeaff, flatShading: true, fog: false, transparent: true, opacity: 0.22 }))
  cloud.position.copy(earth.position); far.add(cloud)

  /* the lane's lights, along its lower edges */
  const lampShape = new BoxGeometry(1.1, 1.1, 1.1), lampRed = glow(0xd0524f), lampGreen = glow(0x5dfc8a)
  const lamps: Mesh[] = []
  for (let i = 0; i < 52; i++) { const m = new Mesh(lampShape, lampRed); lamps.push(m); scene.add(m) }

  let built = -1
  let hazards: Object3D[] = [], gates: Object3D[] = [], modules: Object3D[] = []
  const lane = new Group(); scene.add(lane)
  const owned: (BufferGeometry | Material)[] = []
  const track = (o: Object3D) => { o.traverse(c => { const m = c as Mesh; if (m.geometry) owned.push(m.geometry); if (m.material) owned.push(m.material as Material) }); return o }
  function build(s: SalvageState) {
    lane.clear(); owned.splice(0).forEach(o => o.dispose())
    hazards = s.hazards.map((h, i) => track(hazardModel(h, i)))
    gates = s.gates.map(() => {
      const g = new Group()
      g.add(new Mesh(new TorusGeometry(GATE_RADIUS, 0.55, 5, 20), glow(0x5fe3ff)))
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, b = new Mesh(new BoxGeometry(1.6, 1.6, 2.4), flat(0x4a5578)); b.position.set(Math.cos(a) * (GATE_RADIUS + 1.2), Math.sin(a) * (GATE_RADIUS + 1.2), 0); g.add(b) }
      return track(g)
    })
    modules = s.modules.map(() => track(moduleModel()))
    lane.add(...hazards, ...gates, ...modules)
    built = s.seed
  }

  const tug = tugModel(); scene.add(tug.group)
  const ferry = ferryModel(); scene.add(ferry)
  const lineAt = new Float32Array(9 * 3), lineShape = new BufferGeometry(); lineShape.setAttribute('position', new BufferAttribute(lineAt, 3))
  const lineLook = new LineBasicMaterial({ color: 0xc9c4d6, fog: false })
  const tether = new Line(lineShape, lineLook); tether.frustumCulled = false; scene.add(tether)

  return {
    canvas: renderer.domElement,
    lost: () => renderer.getContext().isContextLost(),
    setSize(width, height) { renderer.setSize(width, height, false) },
    render(s, v) {
      if (built !== s.seed || hazards.length !== s.hazards.length) build(s)
      const t = s.tug
      camera.position.set(v.eye.x, v.eye.y, CAM.back)
      camera.rotation.set(-CAM.pitch, 0, 0)
      far.position.copy(camera.position)

      const first = Math.floor(t.z / 40) * 40 - 40
      lamps.forEach((lamp, i) => {
        // four rows, along the lane's corners, so its edges can be read at a glance
        const z = first + Math.floor(i / 4) * 40
        lamp.position.set((i % 2 ? 1 : -1) * LANE.halfWidth, (i % 4 < 2 ? -1 : 1) * LANE.halfHeight, -(z - t.z))
        lamp.material = s.ferry > 0 ? lampGreen : lampRed
      })
      s.hazards.forEach((h, i) => {
        const dz = ahead(h.z, t.z), o = hazards[i]
        o.visible = dz > -30 && dz < VIEW_AHEAD
        o.position.set(h.x, h.y, -dz)
        const turn = v.reduced ? 0 : v.time
        o.rotation.set(i * 1.3 + turn * (0.25 + (i % 3) * 0.12), i * 0.7 + turn * 0.17, i * 2.1 + turn * (h.kind === 'booster' ? 0.5 : 0.1))
      })
      s.gates.forEach((g, i) => { const dz = ahead(g.z, t.z), o = gates[i]; o.visible = dz > -12 && dz < VIEW_AHEAD; o.position.set(g.x, g.y, -dz); o.rotation.z = v.reduced ? 0 : v.time * 0.2 })
      s.modules.forEach((m, i) => {
        const dz = moduleAhead(s, m), o = modules[i]
        o.visible = m.state !== 'delivered' && dz > -CAM.back - 5 && dz < VIEW_AHEAD
        o.position.set(m.x, m.y, -dz)
        const turn = v.reduced ? 0 : v.time
        o.rotation.set(i + turn * 0.21, i * 2 + turn * 0.33, i * 0.5 + (m.state === 'towed' ? m.vx * 0.8 : 0))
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

      const towed = s.towing >= 0 ? s.modules[s.towing] : null
      tether.visible = !!towed
      if (towed) {
        // the cable hangs slack in a curve and pulls straight as the tension comes on
        const ax = t.x, ay = t.y, az = 1.2, bx = towed.x, by = towed.y, bz = -(towed.z - t.z), slack = (1 - Math.min(1, s.tension * 3)) * 1.6
        for (let i = 0; i < 9; i++) {
          const k = i / 8, sag = Math.sin(k * Math.PI) * slack
          lineAt.set([ax + (bx - ax) * k, ay + (by - ay) * k - sag, az + (bz - az) * k], i * 3)
        }
        lineShape.getAttribute('position').needsUpdate = true
        lineLook.color.set(s.tension > 0.6 ? 0xffb347 : 0xc9c4d6)
      }
      renderer.render(scene, camera)
    },
    dispose() {
      scene.traverse(o => { const m = o as Mesh; m.geometry?.dispose(); const look = m.material as Material | Material[] | undefined; (Array.isArray(look) ? look : look ? [look] : []).forEach(x => x.dispose()) })
      lampGreen.dispose()
      renderer.dispose(); renderer.forceContextLoss()
    },
  }
}
