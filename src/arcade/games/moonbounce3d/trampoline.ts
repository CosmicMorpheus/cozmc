import { BoxGeometry, BufferAttribute, type BufferGeometry, Color, CylinderGeometry, Mesh, type MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, Vector4 } from 'three'
import { BRAND, FOIL_STOPS } from '../../gfx/brand'
import { assemble, dress, type Dress, type StuffName } from '../../gfx/materials'
import { createNeon } from '../../gfx/neon'
import { TUBE } from '../../gfx/night'
import { type CreatePart, NET, NET_BACK, NET_FRONT, W, WRAP, shown, subject } from './contract'

/* ============================================================
   THE TRAMPOLINE: a long lunar bounce deck. A taut woven membrane
   lit by cyan light fibres, hung on steel springs between two carbon
   rails that stand on titanium legs, one every 16 units where the
   classic picture has its posts.
   COZMC's green is in the frame: a phosphor marker lamp on each front
   post and one phosphor neon tube under the front rail, the whole width
   of the picture: the court's lit edge. It swells once at a landing,
   turns gold with a chain of 5 and runs slowly through the foil from 7,
   as the stomp ring does, until the chain ends (steady green with
   reduced motion). The fibres and the landing
   light stay cyan: the hoppers are green and stand on the net.
   The membrane's top is the game's net: netY() in the contract, for
   every Z, bent on the graphics card. It also dips where the
   astronaut's second copy stands (WRAP further along), so both land
   on it. On it: the landing light (where the game has its white bar:
   a soft cyan glow in the fibres, brightest under the astronaut), the soft shade of whatever is close
   above, the sun's real shadows, and a ripple running out from a
   bounce. Subject layer: the net moves, and it must hide what falls
   behind it.
   ============================================================ */

/** What is built: a little more than the screen, for the shake. The cloth itself ends HEM short of the rails; springs bridge the gap. */
const X0 = -16, X1 = W + 16, HEM = 1.4, RAIL = 0.55, RAIL_Y = NET - 0.62, FRONT = NET_FRONT + 0.5, BACK = NET_BACK - 0.5, STEP = 16, FIRST = 6
/** The tube under the front rail: how far below the rail's middle and in front of it. Its halo stays small, or it would hide the landing light right above it. */
const EDGE = { down: 0.55, out: 0.72, wide: 0.5, halo: 2.6, glow: 1.25 } as const
/** At a landing it swells to SWELL times its light, once, and is back after this many seconds. FOIL_ROUND: seconds for one slow run through the foil. */
const SWELL = 1.6, SWELLS = 0.35, FOIL_ROUND = 3
/** The same bend as sag() in the contract, at the bounce and one screen-wrap to each side of it. */
const SAG = /* glsl */`uniform vec4 dip;
float sagAt(float x, float at) { float d = max(0.0, 1.0 - abs(x - at) / 26.0); return d * d; }
float sag(float x) { return dip.y * (sagAt(x, dip.x) + sagAt(x, dip.x + ${WRAP}.0) + sagAt(x, dip.x - ${WRAP}.0)); }
float slope(float x) { return (sag(x + 0.25) - sag(x - 0.25)) * 2.0; }`

export const createTrampoline: CreatePart = ({ scene, mats, tier }) => {
  const fine = tier.layered, low = !tier.shadows, junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  const uniforms = {
    dip: { value: new Vector4(96, 0, 0, 0) },
    /** x, half width, strength: the landing light. */ land: { value: new Vector4(96, 6, 1, 0) },
    /** how far the ripple has run, its strength. */ pulse: { value: new Vector4(0, 0, 0, 0) },
    spots: { value: Array.from({ length: 12 }, () => new Vector4()) }, spotCount: { value: 0 },
  }

  /* ---- the membrane ---- */
  const z0 = NET_BACK + HEM, z1 = NET_FRONT - HEM, columns = Math.round((X1 - X0) / 2)
  const cloth = keep(new PlaneGeometry(X1 - X0, z1 - z0, columns, 1)); cloth.rotateX(-Math.PI / 2); cloth.translate((X0 + X1) / 2, 0, (z0 + z1) / 2)
  { const at = cloth.attributes.position, uv = cloth.attributes.uv; for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / 5, at.getZ(i) / 5) }
  const weave: MeshStandardMaterial = keep(mats.surface({ color: '#31545f', rough: 0.66, detail: 'fabric', normal: 0.9 }).clone())
  weave.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 vNet; ${SAG}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      objectNormal = normalize(vec3(slope(position.x), 1.0, 0.0));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.y = ${NET.toFixed(1)} - sag(position.x); vNet = transformed;`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vNet; uniform vec4 land, pulse, spots[12]; uniform int spotCount; ${SAG}
      float near(float x, float at) { float d = abs(x - at); return min(d, abs(d - ${WRAP}.0)); }
      /** A thread w wide at distance d from its middle, when a pixel is px wide: as much light as really lands in the pixel, so it never sparkles. */
      float thread(float d, float w, float px) { return clamp((w * 0.5 - d) / max(px, 0.0001) + 0.5, 0.0, 1.0) * min(1.0, w / max(px, w)); }
      vec3 netGlow; float netShade;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec2 p = vNet.xz, px = vec2(fwidth(p.x), fwidth(p.y)); float edge = min(p.y - ${z0.toFixed(2)}, ${z1.toFixed(2)} - p.y);
        // light fibres: one across every 4 units (the classic net's bright stitches), three along, and one in each hem
        float across = thread(abs(fract(p.x / 4.0 + 0.5) - 0.5) * 4.0, 0.34, px.x);
        float along = max(thread(abs(p.y + 5.2), 0.30, px.y), max(thread(abs(p.y + 10.2), 0.30, px.y), thread(abs(p.y + 0.2), 0.30, px.y)));
        float hem = thread(abs(edge - 0.55), 0.50, px.y), fibre = max(max(across, along * 0.8), hem);
        // the landing light: a lit strip under the astronaut, with dark ends
        float d = near(p.x, land.x), across_ = 1.0 - 0.75 * smoothstep(1.5, 9.5, abs(p.y + 5.0)), lit = exp(-pow(d / (land.y * 0.85 + 0.6), 2.0)) * land.z * across_, ends = 0.0;
        // a ripple running out from the bounce
        float run = near(p.x, dip.x), ring = exp(-pow((run - pulse.x) / 1.5, 2.0)) * pulse.y;
        diffuseColor.rgb *= (1.0 - 0.5 * smoothstep(0.9, 0.1, edge)) * (1.0 - 0.55 * ends) * (1.0 + 0.7 * fibre);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.32, 0.31), 0.30 * smoothstep(3.0, 0.0, edge) * (0.6 + 0.4 * sin(p.x * 0.9 + 3.0 * sin(p.x * 0.23))));      // dust drifts in from the edges
        netGlow = vec3(0.10, 0.62, 0.80) * (0.30 * fibre * (1.0 - 0.8 * ends) + 0.035) + vec3(0.16, 0.85, 1.0) * ring * (0.5 + fibre) + vec3(0.25, 1.02, 1.25) * lit * (0.85 + 1.4 * fibre) + vec3(0.94, 1.21, 1.25) * lit * lit * lit * 0.9;
        netShade = 1.0;
        for (int i = 0; i < 12; i++) {                                     // soft dark where something is close above the net
          if (i >= spotCount) break;
          vec3 to = spots[i].xyz - vNet; float d2 = max(dot(to, to), 0.01), reach = spots[i].w * 1.7;
          netShade *= 1.0 - 0.88 * clamp(to.y * 1.4 / sqrt(d2), 0.0, 1.0) * min(1.0, reach * reach / d2);
        }
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += netGlow * mix(1.0, netShade, 0.6);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directDiffuse *= netShade; reflectedLight.directSpecular *= netShade; reflectedLight.indirectDiffuse *= mix(1.0, netShade, 0.7); reflectedLight.indirectSpecular *= netShade;`)
  }
  weave.customProgramCacheKey = () => 'bounce net'
  const net = subject(new Mesh(cloth, weave), false); net.receiveShadow = tier.shadows; net.frustumCulled = false; net.renderOrder = -2

  /* ---- what holds it: all one shape, drawn with the shared material ---- */
  const up = new Vector3(0, 1, 0), way = new Vector3(), turn = new Quaternion()
  /** A rod from a to b. */
  const rod = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, sides: number, stuff: StuffName, o: Dress = {}, r2 = r) => {
    way.set(bx - ax, by - ay, bz - az); const long = way.length(), g = new CylinderGeometry(r2, r, long, sides, 1, true)
    g.applyQuaternion(turn.setFromUnitVectors(up, way.normalize())); g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2)
    return dress(g, stuff, o)
  }
  const block = (x: number, y: number, z: number, w: number, h: number, d: number, stuff: StuffName, o: Dress = {}) => dress(new BoxGeometry(w, h, d).translate(x, y, z), stuff, o)
  const parts: BufferGeometry[] = [], round = fine ? 10 : low ? 5 : 6
  for (const z of [FRONT, BACK]) {
    const front = z > 0, out = front ? 1 : -1
    parts.push(rod(X0, RAIL_Y, z, X1, RAIL_Y, z, RAIL, fine ? 10 : 6, 'carbon', { wrap: 'x', size: 3.2, dust: 0.3, wear: 0.4, rough: 0.34 }))
    for (let x = FIRST - STEP; x <= X1; x += STEP) {
      const lx = x + 0.5, foot = z + out * 0.35
      // a leg, leaning out a little, on a dusty pad; a collar where it meets the rail
      parts.push(rod(lx, 0.3, foot, lx, RAIL_Y - 0.1, z, 0.50, round, 'titanium', { wrap: 'y', size: 2.4, dust: 0.5, wear: 0.5 }, 0.42))
      if (front || !low) {                                                 // (on Low the back row goes without: it stands in the deck's shade, and the tier needs the triangles)
        parts.push(dress(new CylinderGeometry(0.85, 1.15, 0.34, fine ? 10 : 6).translate(lx, 0.17, foot), 'gunmetal', { dust: 0.9, size: 2 }))
        parts.push(block(lx, RAIL_Y, z, 1.5, 1.42, 1.42, 'gunmetal', { size: 2.2, wear: 0.8, dust: 0.3 }))
      }
      if (front) parts.push(block(lx, RAIL_Y + 0.05, z + 0.74, 0.62, 0.42, 0.14, 'lamp', { color: BRAND.phosphor, glow: 2.2 }))      // a small phosphor marker light on each post
      if (!low) {
        // knee braces up to the rail
        for (const s of [-1, 1]) parts.push(rod(lx, 2.3, z + out * 0.16, lx + s * 3.0, RAIL_Y - 0.3, z, 0.19, 4, 'steel', { wrap: 'y', size: 2, dust: 0.25 }))
      }
    }
  }
  const frame = subject(new Mesh(keep(assemble(parts, { low: 1.3, floor: 0 })), mats.real()), false); frame.frustumCulled = false

  /* ---- springs: steel, one every few units along each hem; the cloth's end goes down with the cloth ---- */
  const every = fine ? 2 : 4, coils: BufferGeometry[] = []
  if (!low) for (const [a, b] of [[z1, FRONT - RAIL * 0.6], [z0, BACK + RAIL * 0.6]]) for (let x = X0 + 1; x < X1; x += every)
    coils.push(rod(x, NET - 0.06, a, x, RAIL_Y + 0.2, b, 0.13, 3, 'steel', { wrap: 'z', size: 0.5, dust: 0.1 }))
  let springs: Mesh | null = null
  if (coils.length) {
    const g = keep(assemble(coils, { shade: 0 })), at = g.attributes.position, hang = new Float32Array(at.count)
    for (let i = 0; i < at.count; i++) { const z = at.getZ(i); hang[i] = z > 0 ? (FRONT - z) / (FRONT - z1) : (z - BACK) / (z0 - BACK) }
    g.setAttribute('hang', new BufferAttribute(hang, 1))
    springs = subject(new Mesh(g, mats.real({ own: 'bounce springs', patch: shader => {
      shader.uniforms.dip = uniforms.dip
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nattribute float hang; ${SAG}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y -= clamp(hang, 0.0, 1.0) * sag(position.x);')
    } })), false)
    springs.frustumCulled = false
  }
  /* ---- the court's lit edge ---- */
  const tube = createNeon([{ a: [X0, RAIL_Y - EDGE.down, FRONT + EDGE.out], b: [X1, RAIL_Y - EDGE.down, FRONT + EDGE.out], color: TUBE.green, wide: EDGE.wide, halo: EDGE.halo, glow: EDGE.glow }])
  const gold = new Color(TUBE.gold), foil = FOIL_STOPS.map(c => new Color(c)), now = new Color()
  scene.add(frame, net, tube.mesh); if (springs) scene.add(springs)

  let was = 0, since = -1e9
  return {
    update(f, w) {
      const v = f.v, p = f.hero
      uniforms.dip.value.set(v.dipX, shown(v.dip), 0, 0)
      // the landing light: narrow from high up, widening as they come down; out once they are hit
      uniforms.land.value.set(p.x, 2 + 4 * Math.max(0, Math.min(1, 1 - (122 - p.y) / 120)), f.dead < 0 ? 1 : 0, 0)
      if (v.dip > was + 0.5) since = f.now
      was = v.dip
      const age = (f.now - since) / 1000, on = !f.calm && f.now > 0 && age >= 0 && age < 0.4
      uniforms.pulse.value.set(3 + age * 130, on ? (1 - age / 0.4) ** 1.5 * 1.3 : 0, 0, 0)
      const swell = !f.calm && f.now > 0 && age >= 0 && age < SWELLS ? Math.sin(Math.PI * Math.sqrt(age / SWELLS)) : 0
      tube.power(0, 1 + (SWELL - 1) * swell)
      if (f.calm || v.combo < 5) tube.tint(0, null)
      else if (v.combo < 7) tube.tint(0, gold)
      else { const t = ((f.now / 1000 / FOIL_ROUND) % 1) * foil.length, i = Math.floor(t); tube.tint(0, now.copy(foil[i]).lerp(foil[(i + 1) % foil.length], t - i)) }
      const c = w.contacts.data, n = Math.min(12, w.contacts.count)
      uniforms.spotCount.value = n
      for (let i = 0; i < n; i++) uniforms.spots.value[i].set(c[i * 4], c[i * 4 + 1], c[i * 4 + 2], c[i * 4 + 3])
    },
    showAll() { frame.visible = net.visible = true; if (springs) springs.visible = true },
    dispose() { tube.dispose(); for (const o of junk) o.dispose() },
  }
}
