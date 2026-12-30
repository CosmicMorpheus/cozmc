import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, type MeshStandardMaterial, type Scene, type Texture, Vector3, Vector4 } from 'three'
import type { Materials } from '../../gfx/contract'
import { litBy } from '../../gfx/night'
import { DEEP, FLOOR, subject, type World } from './contract'

/* ============================================================
   THE BUILDING BLOCK. One shape for every brick in the game: a pressed
   face panel with a bevel that catches the sun, a recessed joint all
   round, and sides that lean in a little towards the back so that a
   brick never shows in its neighbour's cell. Many are drawn in one call,
   each with its own colour and its own state (settled, falling, lit,
   dead stone, sample). The six skins are six surfaces on the same shape:
   one shader, told what it is made of by a few numbers.

   The front face lies in Z = 0 and is centred in its cell. A settled
   brick's panel stops 0.4 unit short of the cell's edge (the joint); a
   falling piece's cells run into each other, so its lit rim goes
   unbroken round the whole piece.
   ============================================================ */

/** How a brick is to be drawn. */
export const KIND = { settled: 0, falling: 1, lit: 2, stone: 3, rubble: 4, sample: 5 } as const
/** Which sides of a cell are open: nothing of its own kind beside it there. The classic's own bits. */
export const TOP = 1, RIGHT = 2, BOTTOM = 4, LEFT = 8

const HALF = 3.5, JOINT = 0.4, BEVEL = 0.45, LEAN = 0.3
/** From the cell's edge inwards, and how far back: the panel's edge, (the bevel's middle,) the bevel's foot, the back. */
const RINGS = (fine: boolean): readonly (readonly [number, number])[] => fine
  ? [[JOINT + BEVEL, 0], [JOINT + 0.14, -0.13], [JOINT, -BEVEL], [JOINT + LEAN, -DEEP]]
  : [[JOINT + BEVEL, 0], [JOINT, -BEVEL], [JOINT + LEAN, -DEEP]]

/** The block, one cell (7 units) big, its face's middle at the origin. Every corner is in a corner of the cell: the shader tells the sides apart by sign. */
export function blockShape(fine: boolean): BufferGeometry {
  const rings = RINGS(fine), pos: number[] = [], nor: number[] = []
  const at = (ring: number, sx: number, sy: number, to: Vector3) => to.set(sx * (HALF - rings[ring][0]), sy * (HALF - rings[ring][0]), rings[ring][1])
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3(), n = new Vector3(), e = new Vector3()
  const quad = (out: Vector3) => {                                        // a, b, c, d round the face; turned so that it looks outwards
    n.subVectors(b, a).cross(e.subVectors(d, a)).normalize(); const flip = n.dot(out) < 0; if (flip) n.negate()
    for (const p of flip ? [a, d, c, a, c, b] : [a, b, c, a, c, d]) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z) }
  }
  at(0, -1, -1, a); at(0, 1, -1, b); at(0, 1, 1, c); at(0, -1, 1, d); quad(e.set(0, 0, 1).clone())
  for (let r = 0; r + 1 < rings.length; r++) for (const [x, y] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
    const tx = y, ty = -x                                                 // along the side
    at(r, x - tx, y - ty, a); at(r, x + tx, y + ty, b); at(r + 1, x + tx, y + ty, c); at(r + 1, x - tx, y - ty, d); quad(new Vector3(x, y, 0.2))
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  return g
}

/* ---- the six surfaces: what the shader is told for each skin ---- */
interface Stuff {
  rough: number; metal: number
  /** chips to bare metal along the edges */ wear: number; /** grey dust in the lower joint and on the face */ dust: number
  /** how deep the pressed frame and the screws stand */ relief: number; /** fine grain */ grain: number
  /** ice in the joints */ frost: number; /** black glass: the colour lives in the edges */ glass: number
  /** pits of bare regolith */ pits: number; /** a warm glow out of the joints */ ember: number
  screws: string; micro: 'metal' | 'rock' | 'foil'
  /** how far the pieces' own shades are pulled apart (0: as the game gives them) */
  spread?: number
}
const STUFF: Record<string, Stuff> = {
  /** enamelled alloy, worn */
  classic: { rough: 0.40, metal: 0.10, wear: 0.75, dust: 0.45, relief: 1, grain: 0.35, frost: 0, glass: 0, pits: 0, ember: 0, screws: '#8a8d92', micro: 'metal' },
  /** frosted, ice-crusted pale alloy */
  comet: { rough: 0.55, metal: 0.25, wear: 0.2, dust: 0.1, relief: 0.8, grain: 0.3, frost: 1, glass: 0, pits: 0, ember: 0, screws: '#c7dbe6', micro: 'metal' },
  /** bare sintered regolith */
  moon: { spread: 0.45, rough: 1, metal: 0, wear: 0, dust: 0.3, relief: 0.55, grain: 0.5, frost: 0, glass: 0, pits: 0.6, ember: 0, screws: '#55534f', micro: 'rock' },
  /** deep green anodised */
  planet: { rough: 0.34, metal: 0.55, wear: 0.5, dust: 0.35, relief: 1, grain: 0.25, frost: 0, glass: 0, pits: 0, ember: 0, screws: '#b08a4e', micro: 'metal' },
  /** gold foil over ceramic */
  star: { rough: 0.30, metal: 0.62, wear: 0.15, dust: 0.12, relief: 0.7, grain: 0.5, frost: 0, glass: 0, pits: 0, ember: 1, screws: '#7a5a30', micro: 'foil' },
  /** black glass */
  blackhole: { rough: 0.10, metal: 0, wear: 0, dust: 0.1, relief: 0.6, grain: 0.08, frost: 0, glass: 1, pits: 0, ember: 0, screws: '#2a2833', micro: 'metal' },
}

const VERT_DECL = /* glsl */`
attribute vec4 aState; varying vec4 vState; varying vec3 vAt, vFlat; varying vec4 vOpen;`
/* A falling piece's cells grow into each other where they touch, and out to 0.15 from the cell's edge elsewhere. */
const VERT = /* glsl */`
{ float m = aState.y; vOpen = vec4(mod(m, 2.0), mod(floor(m / 2.0), 2.0), mod(floor(m / 4.0), 2.0), mod(floor(m / 8.0), 2.0)); vState = aState; vFlat = normal;
  vec2 sg = sign(position.xy); vec2 open = vec2(sg.x > 0.0 ? vOpen.y : vOpen.w, sg.y > 0.0 ? vOpen.x : vOpen.z);
  if (abs(aState.x - 1.0) < 0.5) transformed.xy += sg * mix(vec2(${HALF.toFixed(1)}) - abs(position.xy), vec2(0.25), open);
  vAt = transformed; }`
const DECL = /* glsl */`
varying vec4 vState, vOpen; varying vec3 vAt, vFlat;
uniform vec4 uStuffA, uStuffB, uStuffC; uniform vec3 uScrew; uniform sampler2D uMicro, uRock;
float bRough, bMetal, bShut, bDust, bPanel, bRim, bGroove, bDead, bPower; vec3 bGlow; vec2 bLean;
float bh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float bn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }
/* the pressed face: x = height, y = how much of a screw is here */
vec2 bFace(vec2 p, vec4 lim, vec4 edge, float px) {
  vec4 d = vec4(lim.x - p.y, lim.y - p.x, lim.z + p.y, lim.w + p.x); float soft = 0.05 + px;
  float out_ = min(min(mix(9.0, d.x, edge.x), mix(9.0, d.y, edge.y)), min(mix(9.0, d.z, edge.z), mix(9.0, d.w, edge.w)));
  float frame = smoothstep(0.09 + soft, 0.09, abs(out_ - 0.80));                                       // a groove pressed in, all round
  float h = -0.35 * frame, screw = 0.0;
  for (int i = 0; i < 4; i++) { vec2 s = vec2(i == 1 || i == 2 ? 1.0 : -1.0, i < 2 ? 1.0 : -1.0); float on = (s.x > 0.0 ? edge.y : edge.w) * (s.y > 0.0 ? edge.x : edge.z);
    vec2 c = vec2(s.x > 0.0 ? lim.y : -lim.w, s.y > 0.0 ? lim.x : -lim.z) - s * 0.40; float r = length(p - c); float k = on * smoothstep(0.20 + soft, 0.20, r); screw = max(screw, k); h += 0.4 * on * sqrt(max(0.0, 1.0 - r * r / 0.0484)) * step(r, 0.22); }
  { vec2 q = abs(p); float bar = smoothstep(0.16 + soft, 0.16, abs(q.x - q.y) * 0.7071) * smoothstep(1.55, 1.35, max(q.x, q.y)) * step(out_, 8.0) * smoothstep(1.2, 1.6, out_); h += 0.03 * bar; }   // a shallow X in the middle
  return vec2(h, screw);
}`
/* Colour, roughness, metal, dust and light of its own, worked out once; the later chunks only read them. */
const PAINTED = /* glsl */`
{
  float kind = vState.x, seed = vState.w; bool falling = abs(kind - 1.0) < 0.5, lit = abs(kind - 2.0) < 0.5, sample_ = kind > 4.5; bDead = step(2.5, kind) * step(kind, 4.5); float rubble = step(3.5, kind) * bDead;
  bPower = falling ? 1.0 : 0.0; vec4 edge = falling ? vOpen : vec4(1.0), lim = falling ? mix(vec4(${HALF.toFixed(1)}), vec4(${(HALF - JOINT - BEVEL + 0.25).toFixed(2)}), vOpen) : vec4(${(HALF - JOINT - BEVEL).toFixed(2)});
  vec2 p = vAt.xy; float px = max(length(dFdx(vAt.xy)), length(dFdy(vAt.xy))), front = step(0.97, vFlat.z), side = step(vFlat.z, 0.15), bevel = 1.0 - front - side;
  float glass = uStuffB.w * (1.0 - bDead), frost = uStuffB.z * (1.0 - bDead), pits = max(uStuffC.x, bDead), ember = uStuffC.y * (1.0 - bDead);
  vec3 own = diffuseColor.rgb; if (bDead < 0.5 && !lit) own = min(vec3(1.0), pow(own, vec3(1.0 + uStuffC.z)) * (1.0 + 0.6 * uStuffC.z));   // a suit of greys only (Moon): its seven shades pulled apart, or dust makes them one
  float lum = dot(sqrt(own), vec3(0.299, 0.587, 0.114));
  // which side this is, and whether anything stands against it
  vec4 way = vec4(step(0.5, vFlat.y), step(0.5, vFlat.x), step(0.5, -vFlat.y), step(0.5, -vFlat.x)); float openHere = dot(way, vOpen), isEdge = dot(way, edge);
  vec4 d = vec4(lim.x - p.y, lim.y - p.x, lim.z + p.y, lim.w + p.x); float near = min(min(d.x, d.y), min(d.z, d.w));
  float shutNear = min(min(mix(d.x, 9.0, vOpen.x), mix(d.y, 9.0, vOpen.y)), min(mix(d.z, 9.0, vOpen.z), mix(d.w, 9.0, vOpen.w)));
  float inner = min(min(mix(d.x, 9.0, edge.x), mix(d.y, 9.0, edge.y)), min(mix(d.z, 9.0, edge.z), mix(d.w, 9.0, edge.w)));          // to a joint inside the falling piece
  // grain: big patches, fine speckle, one tone a brick
  vec2 uvw = p * 0.115 + vec2(seed * 7.31, seed * 3.17); vec4 micro = texture2D(uMicro, uvw), stone = texture2D(uRock, uvw * 1.3 + 0.37);
  float big = bn(p * 0.55 + seed * 91.0), fine = bn(p * 3.1 + seed * 37.0), tone = 0.90 + 0.20 * fract(seed * 13.7);
  vec2 face = bFace(p, lim, edge, px) * front;
  float fade = smoothstep(0.62, 0.22, px), relief = uStuffA.w * fade * front * (1.0 - 0.7 * bDead);
  bLean = -vec2(dFdx(face.x) / max(1e-4, abs(dFdx(p.x))), dFdy(face.x) / max(1e-4, abs(dFdy(p.y)))) * 0.55 * relief;   // the picture's own slopes: the face looks straight at the eye, which never turns bGroove = smoothstep(-0.08, -0.28, face.x) * front * fade;
  bLean += (mix(micro.xy, stone.xy, max(bDead, 0.0)) * 2.0 - 1.0) * (bDead > 0.5 ? 0.5 : uStuffB.x) * mix(1.0, 0.35, 1.0 - fade);
  // the base
  vec3 base = own * tone * (0.93 + 0.14 * big); bRough = uStuffA.x * (0.8 + 0.4 * fine); bMetal = uStuffA.y;
  if (!falling && !lit && !sample_ && bDead < 0.5) { base *= pow(1.0 - 0.30 * lum, 2.2); base = mix(base, vec3(dot(base, vec3(0.3, 0.5, 0.2))), 0.06); bRough = min(1.0, bRough + 0.16); }      // unpowered: light colours come down most
  if (pits > 0.0) { float pit = smoothstep(0.58, 0.74, bn(p * 2.3 + seed * 53.0)) * 0.7 + smoothstep(0.55, 0.8, stone.x) * 0.3; base *= 1.0 - 0.32 * pits * pit; bRough = mix(bRough, 1.0, pits); }
  // screws, and chips to bare metal along the bevel and the panel's edge
  float screw = face.y * uStuffA.w; base = mix(base, uScrew * (0.7 + 0.5 * fine), screw * (1.0 - bDead)); bMetal = mix(bMetal, 0.9, screw * (1.0 - bDead) * (1.0 - glass)); bRough = mix(bRough, 0.42, screw * (1.0 - bDead));
  float chip = uStuffA.z * (1.0 - bDead) * (1.0 - bPower * 0.5) * smoothstep(0.62, 0.70, 0.25 * fine + 0.25 * big + 0.30 * bevel + 0.42 * front * smoothstep(0.30, 0.0, near));
  base = mix(base, vec3(0.44, 0.43, 0.41) * (0.8 + 0.4 * fine), chip); bMetal = mix(bMetal, 1.0, chip); bRough = mix(bRough, 0.36, chip);
  // frost creeps in from the joints; black glass keeps only a breath of its colour
  if (frost > 0.0) { float ice = frost * smoothstep(0.45, 0.80, bn(p * 1.2 + seed * 17.0) * 0.45 + (1.0 - front) * 0.5 + smoothstep(1.1, 0.0, near) * 0.55); base = mix(base, vec3(0.80, 0.90, 0.96), 0.6 * ice); bRough = mix(bRough, 0.85, ice); bMetal *= 1.0 - ice; }
  if (glass > 0.0) { base = mix(base, own * 0.07 + 0.006, glass); bRough = mix(bRough, 0.07 + 0.1 * fine * side, glass); bMetal = 0.0; }
  // dead stone: no paint, no sheen
  if (bDead > 0.5) { base = own * (0.85 + 0.3 * big) * (0.9 + 0.2 * stone.z); bRough = 1.0; bMetal = 0.0; if (rubble > 0.5) base *= 0.75 * smoothstep(-0.2, 1.6, near + big); }
  // shade: the joint between two bricks is dark; an open side takes the sun
  bShut = 1.0; float joint = (1.0 - openHere);
  bShut *= 1.0 - side * mix(0.55, 0.97, joint) * smoothstep(0.0, 1.6, -vAt.z + 0.6 * joint);
  bShut *= 1.0 - bevel * joint * 0.55; bShut *= 1.0 - front * 0.30 * smoothstep(0.55, 0.0, shutNear) * (1.0 - bPower);
  bShut *= 1.0 - 0.45 * bGroove;
  if (falling) { float seam = front * smoothstep(0.16 + px, 0.06, inner); base *= 1.0 - 0.8 * seam; bShut *= 1.0 - 0.6 * seam; }
  // moon dust: in the lower joint, on what looks up, a little everywhere on what has stood long
  float settled_ = bDead > 0.5 ? 1.0 : 0.35;
  bDust = clamp((max(uStuffB.y, bDead) * settled_) * (0.9 * smoothstep(1.5, 0.0, d.z) * front * (0.5 + big) + 0.75 * way.z * bevel + 0.55 * way.x * (1.0 - front) + 0.5 * bGroove + 0.04 + 0.25 * bDead) * (0.6 + 0.8 * fine), 0.0, 0.9) * (1.0 - glass * 0.6) * (1.0 - 0.85 * rubble);   // no pale dust on the rubble that fills the gaps: it must stay darker than the stone
  base = mix(base, vec3(0.235, 0.228, 0.215) * (0.85 + 0.3 * fine), bDust); bRough = mix(bRough, 1.0, bDust); bMetal *= 1.0 - bDust;
  // light of its own. neon: the brick's colour at full strength, its weaker parts held back so that it stays a colour and not a pastel
  vec3 neon = pow(own / max(0.35, max(own.r, max(own.g, own.b))), vec3(1.4));
  neon = mix(neon, vec3(1.0), 0.16 * smoothstep(0.30, 0.10, dot(neon, vec3(0.2126, 0.7152, 0.0722))));      // blue is the darkest light there is: lifted, or it is lost on a dim screen
  bGlow = vec3(0.0); bRim = 0.0; vec3 hot = mix(own, vec3(1.0), 0.55);
  if (falling) {
    float whiter = max(way.x, way.w) * bevel + front * step(min(d.x, d.w), min(d.y, d.z));           // top and left are the whitest, as in the classic
    bRim = max(bevel * isEdge, front * smoothstep(0.10 + px, 0.02, min(min(mix(9.0, d.x, edge.x), mix(9.0, d.y, edge.y)), min(mix(9.0, d.z, edge.z), mix(9.0, d.w, edge.w)))));
    bGlow += mix(own, vec3(1.0), mix(0.30, 0.72, whiter)) * bRim * mix(0.75, 1.1, whiter);
    bGlow += (neon * 0.55 + own * 0.10) * front + mix(own, vec3(1.0), 0.35) * 0.9 * bGroove * (1.0 - screw);   // powered: the face is lit from inside, the pressed frame is a line of light
    base *= 1.0 - 0.5 * bRim;
  }
  // neon at rest: what has landed, and the small pieces, glow in their own colour so that the stack reads at a glance on a dim phone (the founder's call, 30 Dec 2026).
  // The falling piece stays apart: brighter, and the only one with a white rim round the whole of it
  if (!falling && !lit && bDead < 0.5) {
    float tube = max(bevel, front * smoothstep(0.42 + px, 0.16, near));
    base *= 0.6; bGlow += neon * (0.30 * front + 0.80 * tube) * (1.0 - 0.45 * bGroove) * (1.0 - 0.7 * screw);
  }
  if (glass > 0.0 && !lit) { float edgeLight = bevel + front * smoothstep(0.5, 0.0, near) * 0.6 + bGroove * 0.5; bGlow += own * glass * edgeLight * (falling ? 0.9 : sample_ ? 0.55 : 0.36) + own * glass * front * (falling ? 0.0 : 0.05); }
  if (ember > 0.0 && !lit) bGlow += vec3(1.0, 0.42, 0.10) * ember * (bGroove * 0.45 + bevel * 0.10 * (1.0 - bPower)) * (falling || sample_ ? 1.0 : 0.55);
  if (lit) { base = mix(base, vec3(1.0), 0.8); bGlow = mix(own, vec3(1.0), 0.25) * (side > 0.5 ? 0.6 : 1.05) * (1.0 - 0.35 * bGroove); bRough = 0.6; bMetal = 0.0; bShut = 1.0; }
  float dim = pow(vState.z, 1.4); base *= dim; bGlow *= dim;                                       // 45 % on the screen is about a third of the light
  // a held piece that has been used must still be told from its dark board, whatever the suit: a faint light of its own, most along its edges
  if (vState.z < 0.99) bGlow += (own * 0.5 + 0.05) * (0.030 * front + 0.10 * bevel);
  diffuseColor.rgb = base;
}`
const BUMPED = /* glsl */`normal = normalize(normal + vec3(bLean, 0.0));`
const SHADED = /* glsl */`
{ reflectedLight.indirectDiffuse *= bShut * 0.55; reflectedLight.indirectSpecular *= bShut * mix(1.0, 0.25, bDust) * vState.z; reflectedLight.directDiffuse *= mix(1.0, bShut, 0.85); reflectedLight.directSpecular *= bShut * (1.0 - bDust) * vState.z; }`

export interface Look { material: MeshStandardMaterial; dress(skin: string): void; dispose(): void }
/** The bricks' surface. One program whichever skin: dress() only changes numbers and which grain is read. */
export function brickLook(mats: Materials): Look {
  const plain = mats.surface({ color: '#ffffff', rough: 0.5 }), material = plain.clone()
  const grain = (d: 'metal' | 'rock' | 'foil') => mats.surface({ color: '#ffffff', rough: 1, detail: d }).normalMap as Texture
  const maps = { metal: grain('metal'), rock: grain('rock'), foil: grain('foil') }
  const u = { uStuffA: { value: new Vector4() }, uStuffB: { value: new Vector4() }, uStuffC: { value: new Vector4() }, uScrew: { value: new Color() }, uMicro: { value: maps.metal }, uRock: { value: maps.rock } }
  material.envMapIntensity = 0.8
  material.onBeforeCompile = s => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + VERT_DECL).replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + DECL).replace('#include <color_fragment>', '#include <color_fragment>' + PAINTED)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = bMetal;')
      .replace('#include <normal_fragment_maps>', BUMPED).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += bGlow;').replace('#include <aomap_fragment>', SHADED).replace('#include <lights_fragment_begin>', litBy())      // a brick keeps the sun it had before the night
  }
  material.customProgramCacheKey = () => 'brick3d block'
  let worn = ''
  const dress = (skin: string) => {
    const id = STUFF[skin] ? skin : 'classic'; if (id === worn) return
    worn = id; const k = STUFF[id]
    u.uStuffA.value.set(k.rough, k.metal, k.wear, k.relief); u.uStuffB.value.set(k.grain, k.dust, k.frost, k.glass); u.uStuffC.value.set(k.pits, k.ember, k.spread ?? 0, 0); u.uScrew.value.set(k.screws); u.uMicro.value = maps[k.micro]
  }
  dress('classic')
  return { material, dress, dispose() { material.dispose() } }
}
export const SKINS = Object.keys(STUFF)

/** `n` blocks drawn in one call. They cast no shadow (DESIGN-bb.md, section 6): a falling piece's shadow could be taken for a brick. */
export function blocks(n: number, fine: boolean, look: Look, scene: Scene) {
  const g = blockShape(fine), state = new InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage)
  g.setAttribute('aState', state)
  const mesh = subject(new InstancedMesh(g, look.material, n), false), m = new Matrix4(), white = new Color('#ffffff')
  mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.setColorAt(0, white); mesh.instanceColor!.setUsage(DynamicDrawUsage)   // the colours exist before the first picture: nothing is made later
  mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh)
  let used = 0
  return {
    mesh,
    start() { used = 0 },
    /** A block of side s whose cell's top left is at screen pixel (x, y), y down. `open`: TOP | RIGHT | BOTTOM | LEFT. */
    put(w: World, x: number, y: number, s: number, color: string, kind: number, open: number, dim = 1) {
      if (used >= n) return
      const k = s / 7
      m.makeScale(k, k, k).setPosition(x + s / 2, FLOOR - y - s / 2, 0)
      mesh.setMatrixAt(used, m); mesh.setColorAt(used, w.tone(color))
      const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
      state.setXYZW(used, kind, open, dim, h - Math.floor(h)); used++
    },
    /** One white block in the middle of the picture, for the hidden warm-up. */
    show() { m.makeScale(1, 1, 1).setPosition(96, 60, 0); mesh.setMatrixAt(0, m); mesh.setColorAt(0, white); state.setXYZW(0, KIND.falling, 15, 1, 0.5); used = 1; this.finish() },
    finish() { mesh.count = used; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; state.needsUpdate = true },
    dispose() { g.dispose() },
  }
}
