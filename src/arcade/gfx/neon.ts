import { BufferAttribute, BufferGeometry, Color, CustomBlending, type IUniform, Mesh, OneFactor, Plane, ShaderMaterial, Vector3, ZeroFactor } from 'three'
import { LAYER } from './contract'

/* ============================================================
   NEON TUBES for the 3D games: straight lines of light. A tube is one
   flat square that faces the eye; its hot middle and its soft halo are
   worked out in the shader, so it glows on every tier, also where there
   is no glow pass. A whole set is one mesh, one draw call and one
   shader, two triangles a tube, no map.
   Light is added and the picture's alpha is left alone (as mats.glow).
   Make one set for each thing that moves by itself; call while building.
   Whoever makes a set disposes of it. No tube of BRAND.blood: that is
   for what ends a run (night.ts says what each colour is for).
   Shared by the 3D games: nothing in this file knows which one.
   ============================================================ */

/** One neon tube: a straight line of light with its own soft halo, drawn by one flat square that faces the eye. */
export interface NeonLine {
  a: readonly [number, number, number]; b: readonly [number, number, number]
  color: string
  /** the tube's hot middle (white if left out). Fire takes ember here, or it reads as danger red. */
  core?: string
  /** the tube's thickness and how far its halo reaches from its middle, in world units */
  wide: number; halo: number
  /** light of the tube (1.0 stays under the glow pass once its white middle is counted; at most 2.2) */
  glow: number
  /** which of the eight powers it answers to (default 0) */
  group?: number
}
export interface Neon {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>
  readonly triangles: number
  /** 0 out, 1 as made. A number only: nothing is compiled. */
  power(group: number, k: number): void
  /** Another colour for a whole group; null: each line's own again. */
  tint(group: number, color: Color | null): void
  dispose(): void
}
const GROUPS = 8
/** `clip: false` for tubes below the world's Y = 0, where the shared materials show nothing. */
export function createNeon(lines: readonly NeonLine[], o: { clip?: boolean } = {}): Neon {
  const n = lines.length, at = new Float32Array(n * 12), way = new Float32Array(n * 16), look = new Float32Array(n * 16), more = new Float32Array(n * 8), hot = new Float32Array(n * 12), index: number[] = [], c = new Color()
  lines.forEach((l, i) => {
    const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], long = Math.hypot(dx, dy) || 1e-3, ux = dx / long, uy = dy / long, r = Math.max(l.halo, l.wide)
    c.set(l.core ?? '#ffffff'); for (let k = 0; k < 4; k++) hot.set([c.r, c.g, c.b], (i * 4 + k) * 3)
    c.set(l.color)
    ;[[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([s, t], k) => {
      const v = i * 4 + k, end = s < 0 ? l.a : l.b
      at.set([end[0] + ux * s * r - uy * t * r, end[1] + uy * s * r + ux * t * r, end[2]], v * 3)
      way.set([s < 0 ? -r : long + r, t * r, long, l.wide / 2], v * 4)
      look.set([c.r, c.g, c.b, l.glow], v * 4); more.set([r, l.group ?? 0], v * 2)
    })
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('way', new BufferAttribute(way, 4)); g.setAttribute('look', new BufferAttribute(look, 4)); g.setAttribute('more', new BufferAttribute(more, 2)); g.setAttribute('hot', new BufferAttribute(hot, 3)); g.setIndex(index)
  const powers = new Float32Array(GROUPS).fill(1), tints = Array.from({ length: GROUPS }, () => new Color(-1, 0, 0))
  const m = new ShaderMaterial({
    uniforms: { uPower: { value: powers }, uTint: { value: tints } } as Record<string, IUniform>, transparent: true, depthWrite: false, clipping: true,
    clippingPlanes: o.clip === false ? null : [new Plane(new Vector3(0, 1, 0), 0)],
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    vertexShader: /* glsl */`attribute vec4 way, look; attribute vec2 more; attribute vec3 hot; varying vec3 vHot; uniform float uPower[${GROUPS}]; uniform vec3 uTint[${GROUPS}]; varying vec4 vWay; varying vec3 vCol; varying vec2 vMore;
      #include <clipping_planes_pars_vertex>
      void main() { int i = int(more.y + 0.5); vWay = way; vHot = hot; vCol = uTint[i].r < 0.0 ? look.rgb : uTint[i]; vMore = vec2(more.x, look.a * uPower[i]);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: /* glsl */`varying vec4 vWay; varying vec3 vCol; varying vec2 vMore; varying vec3 vHot;
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        float d = length(vec2(vWay.x - clamp(vWay.x, 0.0, vWay.z), vWay.y)), px = max(fwidth(vWay.y), 1e-4), h = vWay.w;
        float core = clamp((h - d) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * h / px), k = max(0.0, 1.0 - d / vMore.x);      // under a pixel thick it dims and does not break up
        vec3 c = mix(vCol, vHot, 0.35 + 0.55 * smoothstep(h, 0.0, d)) * core + vCol * (0.30 * k * k * k + 0.06 * k);
        gl_FragColor = vec4(c * vMore.y, 0.0);
      }`,
  })
  const mesh = new Mesh(g, m); mesh.layers.set(LAYER.subject); mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = 6; mesh.frustumCulled = false
  return {
    mesh, triangles: n * 2,
    power(i, k) { powers[i] = Math.max(0, k) },
    tint(i, color) { if (color) tints[i].copy(color); else tints[i].setRGB(-1, 0, 0) },
    dispose() { g.dispose(); m.dispose() },
  }
}
/** The four sides of a square frame, corner to corner, at depth z. */
export const neonFrame = (x0: number, y0: number, x1: number, y1: number, z: number, o: Omit<NeonLine, 'a' | 'b'>): NeonLine[] =>
  [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]].map(([a, b]) => ({ ...o, a: [a[0], a[1], z] as const, b: [b[0], b[1], z] as const }))
