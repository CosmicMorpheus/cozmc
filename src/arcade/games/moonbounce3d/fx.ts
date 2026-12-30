import { Color, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, PlaneGeometry, ShaderMaterial, ZeroFactor } from 'three'
import { BRAND, FOIL_GLSL } from '../../gfx/brand'
import { type CreatePart, R, WRAP, Y, subject } from './contract'

/* ============================================================
   SPARKS AND FLASHES: everything without a surface. The game's own
   sparks (v.bits) as short hot streaks along their flight, a hard
   flash with a pressure ring, and a fainter echo behind it, where an alien is stomped (larger
   at chains of 5, 10 and 15; COZMC's phosphor green for a plain stomp,
   gold from a chain of 5, and from 7 the ring is holographic foil, its
   colours running round it), and a white flash where the astronaut
   is hit. All are one draw call of flat squares that only add light.
   Nothing is simulated and no random number is taken: the sparks are
   the game's, the flashes follow from their age. With reduced motion
   none of it shows, as in the classic picture.
   ============================================================ */

const MOST = 288, SPARK = 0, FLASH = 1, RING = 2, FOIL = 3, FRONT = 3, BEHIND = -5
const STOMP = 0.14, HIT = 0.17

export const createFx: CreatePart = ({ scene }) => {
  const g = new InstancedBufferGeometry(), square = new PlaneGeometry(2, 2)
  g.setAttribute('position', square.attributes.position); g.setIndex(square.index)
  const spot = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4), axis = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4), tint = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4)
  for (const a of [spot, axis, tint]) a.setUsage(DynamicDrawUsage)
  g.setAttribute('spot', spot); g.setAttribute('axis', axis); g.setAttribute('tint', tint)
  const m = new ShaderMaterial({
    depthWrite: false, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    // spot: place and half width. axis: the long half axis (x, y), what it is, how far through its life (0 to 1)
    vertexShader: /* glsl */`attribute vec4 spot, axis, tint; varying vec2 at; varying vec4 vTint; varying vec3 vKind;
      void main() {
        float l = max(length(axis.xy), 0.0001); vec2 along = axis.xy / l, p = position.xy;
        at = p; vTint = tint; vKind = vec3(axis.z, axis.w, spot.w / l);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(spot.xy + along * p.x * l + vec2(-along.y, along.x) * p.y * spot.w, spot.z, 1.0);
      }`,
    fragmentShader: /* glsl */`varying vec2 at; varying vec4 vTint; varying vec3 vKind; ${FOIL_GLSL}
      void main() {
        float kind = vKind.x, age = vKind.y, light = 0.0; vec3 c = vTint.rgb;
        if (kind < 0.5) {                                                // a spark: a hot head and a cooling tail behind it
          float across = exp(-at.y * at.y * 5.0), head = exp(-pow((at.x - 0.55) / 0.22, 2.0)), tail = smoothstep(-1.0, 0.6, at.x) * smoothstep(1.0, 0.7, at.x);
          light = across * (0.55 * tail + 1.6 * head); c = mix(c, vec3(1.0, 0.96, 0.88), 0.75 * head * across);
        } else if (kind < 1.5) {                                         // a flash: white hot in the middle, gone in a blink; four short rays
          float r = length(at), fade = (1.0 - age) * (1.0 - age), ray = max(exp(-abs(at.y) * 22.0) * exp(-abs(at.x) * 2.6), exp(-abs(at.x) * 22.0) * exp(-abs(at.y) * 3.4));
          light = (exp(-r * r * 9.0) * 2.6 + exp(-r * 3.2) * 0.5 * smoothstep(1.0, 0.6, r) + ray * 1.5 * smoothstep(1.0, 0.7, r)) * fade; c = mix(vec3(1.0), c, smoothstep(0.0, 0.5, r));
        } else {                                                         // a pressure ring: thin, running outwards, flattened as if seen from the side
          float r = length(at), at_ = 0.25 + 0.70 * (1.0 - (1.0 - age) * (1.0 - age)), thin = 0.035 + 0.05 * age;
          light = exp(-pow((r - at_) / thin, 2.0)) * (1.0 - age) * 1.95;
          if (kind > 2.5) c = mix(c, cozmcFoil(atan(at.y, at.x) / 6.2831853 + age * 0.9), 0.85);      // foil: its colours run round the ring
        }
        gl_FragColor = vec4(c * light * vTint.a, 0.0);
      }`,
  })
  const mesh = subject(new Mesh(g, m), false); mesh.frustumCulled = false; mesh.renderOrder = 20; scene.add(mesh)

  const tones = new Map<string, Color>(), tone = (c: string) => { let v = tones.get(c); if (!v) tones.set(c, v = new Color(c)); return v }
  let n = 0
  const put = (x: number, y: number, z: number, half: number, ax: number, ay: number, kind: number, age: number, c: Color, strength: number) => {
    if (n >= MOST) return
    spot.setXYZW(n, x, y, z, half); axis.setXYZW(n, ax, ay, kind, age); tint.setXYZW(n, c.r, c.g, c.b, strength); n++
  }
  /** The last stomp and the hit: where, when (ms) and how big. */
  const stomp = { x: 0, y: 0, at: -1e9, big: 1, foil: false }, hit = { x: 0, y: 0, at: -1e9 }
  const seen = new WeakSet<object>(), GREEN = new Color(BRAND.phosphor), GOLD = new Color(BRAND.gold), WHITE = new Color('#fff4e6')
  let combo = 0, alive = true

  return {
    update(f, w) {
      const v = f.v, p = f.hero
      n = 0
      // what the game has just done
      let fresh: { x: number; y: number; h: number } | null = null
      for (const o of v.foes) if (o.dead && !seen.has(o)) { seen.add(o); fresh = o }
      if (v.combo > combo) {
        stomp.x = fresh ? fresh.x : p.x; stomp.y = fresh ? Y(fresh.y) + fresh.h / 2 : Y(p.y) - R; stomp.at = f.now
        stomp.big = v.combo >= 15 ? 1.9 : v.combo >= 10 ? 1.6 : v.combo >= 5 ? 1.3 : 1; stomp.foil = v.combo >= 7
      }
      combo = v.combo
      if (f.dead >= 0 && alive) { hit.x = p.x; hit.y = Y(p.y); hit.at = f.now - f.dead * 1000 }
      alive = f.dead < 0
      if (f.calm || f.now <= 0) { g.instanceCount = 0; mesh.visible = false; return }

      const since = (f.now - stomp.at) / 1000
      if (since >= 0 && since < STOMP * 1.6) {
        const k = stomp.big, age = since / (STOMP * 1.6), tint_ = k > 1 ? GOLD : GREEN
        if (since < STOMP) { put(stomp.x, stomp.y, BEHIND, 4.6 * k, 4.6 * k, 0, FLASH, since / STOMP, tint_, 1); w.light(2, stomp.x, stomp.y + 2, 5, '#bff2ff', 260 * k * (1 - since / STOMP) ** 2) }
        put(stomp.x, stomp.y, BEHIND, 3.6 * k, 11 * k, 0, stomp.foil ? FOIL : RING, age, tint_, 0.9)
        if (age > 0.22) put(stomp.x, stomp.y, BEHIND, 2.7 * k, 8.2 * k, 0, stomp.foil ? FOIL : RING, (age - 0.22) / 0.78, tint_, 0.4)      // its echo, a moment later and smaller
      }
      const gone = (f.now - hit.at) / 1000
      if (!alive && gone >= 0 && gone < HIT) { put(hit.x, hit.y, BEHIND, 9, 9, 0, FLASH, gone / HIT, WHITE, 0.85); w.light(3, hit.x, hit.y, 7, '#fff0e0', 620 * (1 - gone / HIT) ** 2) }

      for (const b of v.bits) {
        const life = b.life ?? 1, vx = b.vx ?? 0, vy = b.vy ?? 0
        if (life <= 0) continue
        const speed = Math.hypot(vx, vy), long = Math.max(0.55, Math.min(2.5, speed / 48)), k = long / Math.max(speed, 0.001), c = tone(b.color), glow = Math.min(1, life / 0.22) * 1.35
        for (let x = b.x - WRAP; x < b.x + WRAP * 1.5; x += WRAP) if (x > -8 && x < 200) put(x, Y(b.y), FRONT, 0.5, speed ? vx * k : long, speed ? -vy * k : 0, SPARK, 0, c, glow)
      }
      g.instanceCount = n; mesh.visible = n > 0
      spot.needsUpdate = axis.needsUpdate = tint.needsUpdate = true
    },
    showAll() { n = 0; put(96, 60, FRONT, 4, 4, 0, FLASH, 0.5, WHITE, 1); put(110, 60, FRONT, 1, 2, 0, SPARK, 0, GREEN, 1); put(120, 60, FRONT, 2, 4, 0, RING, 0.5, GREEN, 1); put(130, 60, FRONT, 2, 4, 0, FOIL, 0.5, GOLD, 1); g.instanceCount = n; mesh.visible = true; spot.needsUpdate = axis.needsUpdate = tint.needsUpdate = true },
    dispose() { g.dispose(); square.dispose(); m.dispose() },
  }
}
