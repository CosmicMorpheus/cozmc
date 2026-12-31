import { BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, OneFactor, ShaderMaterial, SrcAlphaFactor, ZeroFactor } from 'three'
import { type Cell, type CreatePart, FLOOR, subject } from './contract'
import { BOTTOM, LEFT, RIGHT, TOP } from './brickShape'

/* ============================================================
   THE GHOST: where the falling piece will land. A mark of light thrown
   on the well's back, never a brick: thin dashes along the outside
   edges of the landing cells (corners lit, the middle of each side
   dark, as the classic's two-on three-off) and one dot a cell, in the
   piece's colour lifted until it shows on black. Where it touches the
   falling piece a dark gap is left, so the two outlines never merge.
   Light only: added to the picture, no depth written, steady.
   ============================================================ */
const VERT = /* glsl */`
attribute vec4 aGhost; attribute vec3 aTint; varying vec4 vGhost; varying vec3 vTint; varying vec2 vAt;
void main() { vGhost = aGhost; vTint = aTint; vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`
const FRAG = /* glsl */`
varying vec4 vGhost; varying vec3 vTint; varying vec2 vAt;
vec4 bits(float m) { return vec4(mod(m, 2.0), mod(floor(m / 2.0), 2.0), mod(floor(m / 4.0), 2.0), mod(floor(m / 8.0), 2.0)); }
void main() {
  vec2 p = vAt; float px = max(length(dFdx(p)), length(dFdy(p)));
  vec4 open = bits(vGhost.x), shut = bits(vGhost.y), corner = bits(vGhost.z), d = vec4(3.5 - p.y, 3.5 - p.x, 3.5 + p.y, 3.5 + p.x);   // top, right, bottom, left
  // the colour, lifted to show on black (the classic's lifted(), 188 of 255)
  vec3 c = sqrt(vTint); float l = dot(c, vec3(0.299, 0.587, 0.114)), least = 188.0 / 255.0; c = mix(c, vec3(1.0), l < least ? (least - l) / (1.0 - l) : 0.0); c *= c;
  float wide = 0.26 + 0.5 * px, soft = 0.10 + px;
  vec4 line = smoothstep(wide + soft, wide, abs(d - 0.55)) * open;        // a line just inside each open side
  vec4 dash = smoothstep(0.75, 1.0, abs(vec4(p.x, p.y, p.x, p.y)));       // a short gap in the middle of each side: never taken for a brick
  float glow = max(max(line.x * dash.x, line.y * dash.y), max(line.z * dash.z, line.w * dash.w));
  glow = max(glow, smoothstep(0.42 + soft, 0.30, length(p)));             // one dot a cell, so its bricks can be counted
  glow = max(glow, 0.035);                                                 // the landing cells are filled with a faint light: they read as one shape
  glow += 0.12 * max(max(open.x * smoothstep(1.6, 0.0, d.x), open.y * smoothstep(1.6, 0.0, d.y)), max(open.z * smoothstep(1.6, 0.0, d.z), open.w * smoothstep(1.6, 0.0, d.w)));   // a breath of light inside the outline
  // the dark seam against the falling piece: sides, and the four corners (top left, top right, bottom right, bottom left)
  float gap = 0.9; vec4 near = step(d, vec4(gap));
  float cut = max(max(near.x * shut.x, near.y * shut.y), max(near.z * shut.z, near.w * shut.w));
  cut = max(cut, max(max(corner.x * near.x * near.w, corner.y * near.x * near.y), max(corner.z * near.z * near.y, corner.w * near.z * near.w)));
  gl_FragColor = vec4(c * glow * (1.0 - cut) * vGhost.w, 1.0);
}`

export const createGhost: CreatePart = ({ scene, rules }) => {
  const { HIDDEN, C, BX, BY } = rules, N = 4
  const g = new BufferGeometry(), h = C / 2
  g.setAttribute('position', new BufferAttribute(new Float32Array([-h, -h, 0, h, -h, 0, h, h, 0, -h, -h, 0, h, h, 0, -h, h, 0]), 3))
  const marks = new InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(DynamicDrawUsage), tint = new InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(DynamicDrawUsage)
  g.setAttribute('aGhost', marks); g.setAttribute('aTint', tint)
  // added light that leaves alpha alone, as mats.glow() does: plain additive blending would darken the world on High
  const look = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, depthWrite: false, transparent: true, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor })
  const mesh = subject(new InstancedMesh(g, look, N), false), m = new Matrix4()
  mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 4; scene.add(mesh)
  let cells: readonly Cell[] = []
  const own = (x: number, y: number) => { for (let i = 0; i < cells.length; i++) if (cells[i][0] === x && cells[i][1] === y) return true; return false }   // in the piece's own box
  return {
    update(f, w) {
      const cur = f.s.cur; let used = 0
      if (cur && !f.s.clearing.length && !f.samples && f.s.ghostY > cur.y) {
        const now = rules.cellsOf(cur.p, cur.r), drop = f.s.ghostY - cur.y, c = w.tone(f.pal[cur.p])
        cells = now
        for (let i = 0; i < cells.length; i++) {
          const cx = cells[i][0], cy = cells[i][1], row = cy + drop, r = f.s.ghostY + cy
          if (r < HIDDEN || own(cx, row) || used >= N) continue             // where they share a cell only the piece shows
          const open = (own(cx, cy - 1) ? 0 : TOP) | (own(cx + 1, cy) ? 0 : RIGHT) | (own(cx, cy + 1) ? 0 : BOTTOM) | (own(cx - 1, cy) ? 0 : LEFT)
          const shut = (own(cx, row - 1) ? TOP : 0) | (own(cx + 1, row) ? RIGHT : 0) | (own(cx, row + 1) ? BOTTOM : 0) | (own(cx - 1, row) ? LEFT : 0)
          const corner = (own(cx - 1, row - 1) ? 1 : 0) | (own(cx + 1, row - 1) ? 2 : 0) | (own(cx + 1, row + 1) ? 4 : 0) | (own(cx - 1, row + 1) ? 8 : 0)
          m.makeTranslation(BX + (cur.x + cx) * C + C / 2, FLOOR - (BY + (r - HIDDEN) * C + C / 2), 0.02); mesh.setMatrixAt(used, m)
          marks.setXYZW(used, open, shut, corner, 0.9); tint.setXYZ(used, c.r, c.g, c.b); used++
        }
        mesh.instanceMatrix.needsUpdate = marks.needsUpdate = tint.needsUpdate = true
      }
      mesh.count = used; mesh.visible = used > 0
    },
    showAll() { mesh.count = 1; mesh.visible = true; m.makeTranslation(96, 60, 0.02); mesh.setMatrixAt(0, m); marks.setXYZW(0, 15, 0, 0, 1); tint.setXYZ(0, 1, 1, 1); mesh.instanceMatrix.needsUpdate = marks.needsUpdate = tint.needsUpdate = true },
    dispose() { g.dispose(); look.dispose() },
  }
}
