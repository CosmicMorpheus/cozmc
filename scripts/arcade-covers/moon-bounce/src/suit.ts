import { Bone, Color, type CubeTexture, FrontSide, Group, Matrix4, Mesh, MeshStandardMaterial, ObjectSpaceNormalMap, Quaternion, ShaderMaterial, Skeleton, SkinnedMesh, SphereGeometry, type Texture, Vector3 } from 'three'
import { AT, BONE, BONES, glassShape, REST, shellShape, suitShape } from '@game/games/moonshot3d/heroBody'
import { createMaps, type Paint } from '@game/games/moonshot3d/heroMaps'
import { gloveShape, HANDS, type Hand, type HandName } from './glove'
import { ring } from './neon'
import type { P3, Set } from './studio'

/* THE ASTRONAUT of the covers: the games' own suit (heroBody.ts, heroMaps.ts), all its shapes three times as finely cut and its maps four times as
   large, with fingers of its own (glove.ts) and a pose given as places: where the head is, where the chest looks, where each hand and foot is.
   Body axes: x to the astronaut's LEFT (our right when they face us), y to the head, z out of the chest. Lengths: the helmet's radius is 6. */
export interface Arm { /** the wrist, from the shoulder, in body axes (or in the world with `world`) */ to: P3; world?: boolean; /** which way the elbow goes, body axes */ elbow?: P3; /** which way the fingers (or the fist's knuckles) point, WORLD axes; left out: along the forearm */ point?: P3; /** which way the back of the hand looks, WORLD axes */ back?: P3
  hand?: HandName | Hand; /** 1.0 as in the game; 1.15 to 1.3 makes a hero's fist */ size?: number; /** the arm longer than in the game, for a reach: at most 1.6 */ long?: number }
export interface Leg { /** the ankle, from the hip, body axes of the pelvis */ to: P3; world?: boolean; knee?: P3; /** the foot, radians: + toes down (pointed), - toes up */ ankle?: number; /** instead of `ankle`: where the toes point and where the instep looks, WORLD axes (a boot flat on something) */ toes?: P3; instep?: P3; long?: number; size?: number }
export interface Pose { at: P3; /** where the top of the chest points, and where the chest looks, WORLD axes */ up: P3; front: P3; head: { look: P3; up?: P3 }; /** the waist, radians: bow + forward, side, twist */ bow?: number; side?: number; twist?: number; left: Arm; right: Arm; legLeft: Leg; legRight: Leg; size?: number }
/** The games' white suit after dark: a little cleaner than in play, its bands in the brand's green instead of blue (as its lamps). */
export const WHITE: Paint = { kind: 0, cloth: '#efede8', accent: '#2f9a2a', trim: '#5b5d62', metal: '#b9bcc2', shell: '#f0eee8', dust: 0.07, wear: 0.42 }
const GLOW = '#8dff6a'

export interface Suit { group: Group; pose(p: Pose): void; /** where things are after pose(), WORLD axes */ where: { helmet: Vector3; hips: Vector3; feet: [Vector3, Vector3]; hands: [Vector3, Vector3]; back: Vector3 }; visor(cube: Texture): void; lamps: { value: number } }
export function createSuit(set: Set, paint: Paint = WHITE, size = 4096): Suit {
  const { gl, mats } = set, maps = createMaps(gl, size, undefined, 'classic'); maps.paint('classic', paint)
  const lamps = { value: 1 }, light = { value: new Color(GLOW) }, weave = { value: mats.surface({ color: '#ffffff', rough: 1, detail: 'fabric' }).normalMap }, plain = mats.surface({ color: '#ffffff', rough: 1, metal: 1 })
  const own = () => { const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 1 }); m.envMap = plain.envMap; m.envMapIntensity = 0.55; m.side = FrontSide; return m }
  const cloth = own(); cloth.map = maps.suit[0].texture; cloth.normalMap = maps.suit[1].texture
  const COLOUR = 'vec4 paint = texture2D(map, vMapUv, -0.7), slope = texture2D(normalMap, vNormalMapUv, -0.7); diffuseColor.rgb = paint.rgb * paint.rgb; float closed = paint.a;'
  const SHUT = 'reflectedLight.indirectDiffuse *= closed * 0.45; reflectedLight.indirectSpecular *= closed; reflectedLight.directDiffuse *= mix(1.0, closed, 0.55); reflectedLight.directSpecular *= closed;'
  cloth.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uLight: light, uLamps: lamps, uWeave: weave })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 more; varying float vLamp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp = more.y;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLamp; uniform vec3 uLight; uniform float uLamps; uniform sampler2D uWeave;').replace('#include <map_fragment>', COLOUR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(slope.b, 0.12);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = slope.a;')
      .replace('#include <normal_fragment_maps>', 'vec2 lean = slope.xy * 2.0 - 1.0; if (slope.a < 0.5 && vNormalMapUv.y > 0.17) lean = lean * 1.25 + (texture2D(uWeave, vNormalMapUv * 15.0).xy * 2.0 - 1.0) * 0.22; normal = normalize(tbn * vec3(lean, sqrt(max(0.05, 1.0 - dot(lean, lean)))));')
      .replace('#include <emissivemap_fragment>', '{ float t_ = (vMapUv.y - 0.02) / 0.16, line_ = vLamp > 1.7 ? 2.2 : 0.04 + 4.0 * smoothstep(0.055, 0.03, abs(t_ - (vLamp > 1.0 ? 0.5 : 0.45))); totalEmissiveRadiance += uLight * min(1.0, vLamp * 3.0) * line_ * uLamps; }').replace('#include <aomap_fragment>', SHUT)
  }
  cloth.customProgramCacheKey = () => 'cover suit'
  const shell = own(); shell.map = maps.shell[0].texture; shell.normalMap = maps.shell[1].texture; shell.normalMapType = ObjectSpaceNormalMap; shell.envMapIntensity = 0.8
  shell.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBall = position;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBall;').replace('#include <map_fragment>', COLOUR).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(0.16, slope.z * 0.85);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = slope.w;')
      .replace('#include <normal_fragment_maps>', '{ vec3 d_ = normalize(vBall), u_ = normalize(vec3(d_.z, 0.0, -d_.x)), v_ = cross(d_, u_); normal = normalize(normalMatrix * (d_ - u_ * slope.x - v_ * slope.y)); }').replace('#include <aomap_fragment>', SHUT)
  }
  shell.customProgramCacheKey = () => 'cover shell'
  /* The visor: dark amber glass. It mirrors what really stands round it (Set.mirror), through a film of gold, with the studio's own lamps as clean shapes. */
  const none = { value: null as Texture | null }, has = { value: 0 }
  const glass = new ShaderMaterial({ uniforms: { uCube: none, uHas: has }, vertexShader: 'varying vec2 vAt; varying vec3 vN, vP; void main() { vAt = uv; vN = normalize(mat3(modelMatrix) * position); vec4 w = modelMatrix * vec4(position, 1.0); vP = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `precision highp float; varying vec2 vAt; varying vec3 vN, vP; uniform samplerCube uCube; uniform float uHas;
      float lamp(vec3 r, vec3 at, vec2 half_, float soft_) { vec3 z = normalize(at), x = normalize(cross(vec3(0.0, 1.0, 0.0), z)), y = cross(z, x); float d = dot(r, z); if (d < 0.05) return 0.0; vec2 p = vec2(dot(r, x), dot(r, y)) / d; vec2 q = abs(p) - half_; return smoothstep(soft_, -soft_, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.04); }
      void main() {
        vec3 n = normalize(vN), v = normalize(vP), r = reflect(-v, n); float f = clamp(dot(n, v), 0.0, 1.0), fres = pow(1.0 - f, 4.0);
        vec3 film = mix(vec3(1.0, 0.60, 0.20), vec3(0.95, 0.30, 0.06), smoothstep(0.95, 0.35, f)); film = mix(film, vec3(1.0, 0.92, 0.85), fres * 0.8);
        vec3 c = vec3(0.030, 0.009, 0.0015) * (0.6 + 1.4 * smoothstep(0.6, -0.7, vAt.y));
        c += textureCube(uCube, vec3(-r.x, r.yz)).rgb * film * (0.85 + 1.2 * fres) * uHas;
        c += film * (vec3(1.0, 0.97, 0.92) * 3.4 * lamp(r, vec3(-0.62, 0.72, 0.62), vec2(0.34, 0.16), 0.035) + vec3(0.75, 0.6, 1.0) * 0.8 * lamp(r, vec3(0.95, 0.35, 0.25), vec2(0.07, 0.55), 0.05));
        float e = pow(pow(abs(vAt.x), 2.5) + pow(abs(vAt.y), 2.5), 0.4); c *= mix(1.0, 0.25, smoothstep(0.90, 1.0, e)); c += film * 0.10 * smoothstep(0.86, 0.91, e) * smoothstep(0.96, 0.92, e);
        gl_FragColor = vec4(c, 1.0); }` })

  /* ---- the body, without its own mittens and what only other suits wear ---- */
  const shape = suitShape(2), more = shape.getAttribute('more'), bi = shape.getAttribute('skinIndex'), bw = shape.getAttribute('skinWeight'), ix = shape.index!.array, kept: number[] = [], hand = new globalThis.Set([BONE.hand, BONE.fingers, BONE.hand + 5, BONE.fingers + 5])
  for (let i = 0; i < ix.length; i += 3) { const v = ix[i], b = bw.getX(v) > 0.5 ? bi.getX(v) : bi.getY(v); if (more.getZ(v) < 0.5 && !hand.has(b as never)) kept.push(ix[i], ix[i + 1], ix[i + 2]) }
  shape.setIndex(kept)
  const bones = Array.from({ length: BONES }, () => new Bone()), skeleton = new Skeleton(bones, REST.map(p => new Matrix4().makeTranslation(-p[0], -p[1], -p[2]))), body = new SkinnedMesh(shape, cloth), helmet = new Group(), group = new Group()
  body.bindMode = 'detached'; body.bind(skeleton, new Matrix4()); body.frustumCulled = false
  const visor = new Mesh(glassShape(160, 24), glass); helmet.add(new Mesh(shellShape(180, 70), shell), visor); group.add(body, helmet)
  const gloveCloth = own(); gloveCloth.metalness = 0; gloveCloth.roughness = 0.78; gloveCloth.vertexColors = true; gloveCloth.envMapIntensity = 0.5
  gloveCloth.onBeforeCompile = s => {                                      // the weave, laid on from three sides
    s.uniforms.uWeave = weave; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt3, vNo3;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt3 = position; vNo3 = normal;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt3, vNo3; uniform sampler2D uWeave; uniform mat3 normalMatrix;')
      .replace('#include <normal_fragment_maps>', '{ vec3 w = pow(abs(normalize(vNo3)), vec3(4.0)); w /= w.x + w.y + w.z; vec3 q = vAt3 * 0.8; vec2 a = texture2D(uWeave, q.zy).xy * 2.0 - 1.0, b = texture2D(uWeave, q.xz).xy * 2.0 - 1.0, c = texture2D(uWeave, q.xy).xy * 2.0 - 1.0; vec3 l = vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z; normal = normalize(normal + normalMatrix * l * 0.55); }')
  }
  gloveCloth.customProgramCacheKey = () => 'cover glove'
  const cuffs = [0, 1].map(() => { const g = new Group(), glow = ring(1.92, 0.17, GLOW, 2.6); glow.position.y = 0.75; g.add(glow); group.add(g); return g }), gloves: (Mesh | null)[] = [null, null]
  const cast = (o: { traverse(f: (m: never) => void): void }) => o.traverse(((m: Mesh) => { m.castShadow = !(m.material && (m.material as { type?: string }).type === 'MeshBasicMaterial'); m.receiveShadow = true }) as never)
  set.stage.add(group)

  const v = (p: P3) => new Vector3(...p), basis = (y: Vector3, z: Vector3) => { const Y = y.clone().normalize(), Z = z.clone().addScaledVector(Y, -z.dot(Y)); if (Z.lengthSq() < 1e-6) Z.set(Y.y, Y.z, Y.x).addScaledVector(Y, -(Y.y * Y.x + Y.z * Y.y + Y.x * Y.z)); Z.normalize(); return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(Y.clone().cross(Z), Y, Z)) }
  const one = new Vector3(1, 1, 1), put = (i: number, at: Vector3, q: Quaternion, s = one) => bones[i].matrixWorld.compose(at, q, s)
  const reach = (at: Vector3, to: Vector3, l1: number, l2: number, pole: Vector3) => { const d = to.clone().sub(at); let l = d.length(); d.normalize(); l = Math.min((l1 + l2) * 0.995, Math.max(Math.abs(l1 - l2) + 0.6, l)); const end = at.clone().addScaledVector(d, l), along = (l1 * l1 - l2 * l2 + l * l) / (2 * l), out = Math.sqrt(Math.max(0, l1 * l1 - along * along)), a = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(); return { mid: at.clone().addScaledVector(d, along).addScaledVector(a, out), end, a } }
  const where: Suit['where'] = { helmet: new Vector3(), hips: new Vector3(), feet: [new Vector3(), new Vector3()], hands: [new Vector3(), new Vector3()], back: new Vector3() }
  return {
    group, where, lamps, visor(c) { none.value = c; has.value = 1 },
    pose(p) {
      group.position.set(...p.at); group.scale.setScalar(p.size ?? 1); group.updateMatrixWorld()
      const inner = (q: P3) => v(q).sub(group.position).divideScalar(p.size ?? 1), U = v(p.up).normalize(), chest = basis(U, v(p.front)), look = v(p.head.look).normalize(), H = p.head.up ? v(p.head.up) : U.clone(); H.addScaledVector(look, -H.dot(look)).normalize()
      const head = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(H.clone().cross(look), H, look)); helmet.quaternion.copy(head)
      const neck = U.clone().multiplyScalar(-0.72).addScaledVector(H, -0.28).normalize().multiplyScalar(4.75), from = (a: P3, b: P3, q: Quaternion, at: Vector3) => new Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]).applyQuaternion(q).add(at)
      const waist = from(AT.waist, AT.neck, chest, neck), hipQ = chest.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), p.bow ?? 0)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), p.side ?? 0)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.twist ?? 0))
      put(BONE.head, new Vector3(), head); put(BONE.chest, neck, chest); put(BONE.pelvis, waist, hipQ); put(BONE.whip, from(REST[BONE.whip], AT.neck, chest, neck), chest)
      for (let i = 0; i < 2; i++) {
        const side = i ? -1 : 1, k = i * 5, arm = i ? p.right : p.left, leg = i ? p.legRight : p.legLeft, mirror = (q: P3): P3 => [side * q[0], q[1], q[2]]
        const S = from(mirror(AT.shoulder), AT.neck, chest, neck), long = Math.min(1.6, arm.long ?? 1), to = arm.world ? inner(arm.to) : v(mirror(arm.to)).applyQuaternion(chest).add(S), r = reach(S, to, 5 * long, 4.6 * long, v(mirror(arm.elbow ?? [0.7, -0.3, -0.7])).applyQuaternion(chest))
        const d1 = S.clone().sub(r.mid).normalize(), d2 = r.mid.clone().sub(r.end).normalize(), back = r.a.clone().negate(), q1 = basis(d1, back), q2 = basis(d2, back), st = new Vector3(1, long, 1)
        put(BONE.upper + k, S, q1, st); put(BONE.elbow + k, r.mid, q1.clone().slerp(q2, 0.5), new Vector3(1, (1 + long) / 2, 1)); put(BONE.fore + k, r.mid, q2, st)
        /* the hand: fingers along `point`, its back towards `back` */
        const P = arm.point ? v(arm.point).normalize() : d2.clone().negate(), B = arm.back ? v(arm.back) : v(mirror([1, 0, 0])).applyQuaternion(q2), X = B.addScaledVector(P, -B.dot(P)).normalize().multiplyScalar(side), Y = P.clone().negate(), hq = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, Y, X.clone().cross(Y)))
        if (!gloves[i]) { const h = arm.hand ?? 'loose', g = gloveShape(typeof h === 'string' ? HANDS[h] : h, set.num('glove', 0.075)); if (i) { g.scale(-1, 1, 1); const a = g.index!.array as Uint32Array; for (let j = 0; j < a.length; j += 3) { const t = a[j]; a[j] = a[j + 1]; a[j + 1] = t } } gloves[i] = new Mesh(g, gloveCloth); cuffs[i].add(gloves[i]!) }
        cuffs[i].position.copy(r.end); cuffs[i].quaternion.copy(hq); cuffs[i].scale.setScalar(arm.size ?? 1.08); put(BONE.hand + k, r.end, hq); put(BONE.fingers + k, r.end, hq); where.hands[i].copy(P).multiplyScalar(2.4 * (arm.size ?? 1.08)).add(r.end)
        const h0 = from(mirror(AT.hip), AT.waist, hipQ, waist), ll = Math.min(1.4, leg.long ?? 1), foot = leg.world ? inner(leg.to) : v(mirror(leg.to)).applyQuaternion(hipQ).add(h0), t = reach(h0, foot, 5.6 * ll, 5.4 * ll, v(mirror(leg.knee ?? [0.2, 0, 1])).applyQuaternion(hipQ)), e1 = h0.clone().sub(t.mid).normalize(), e2 = t.mid.clone().sub(t.end).normalize(), w1 = basis(e1, t.a), w2 = basis(e2, t.a), ls = new Vector3(1, ll, 1)
        put(BONE.thigh + k, h0, w1, ls); put(BONE.hip + k, h0, hipQ.clone().slerp(w1, 0.5)); put(BONE.knee + k, t.mid, w1.clone().slerp(w2, 0.5)); put(BONE.shin + k, t.mid, w2, ls); put(BONE.foot + k, t.end, leg.toes ? basis(v(leg.instep ?? [0, 1, 0]), v(leg.toes)) : w2.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), leg.ankle ?? 0)), new Vector3().setScalar(leg.size ?? 1)); where.feet[i].copy(t.end)
      }
      where.helmet.set(0, 0, 0); where.hips.set(0, -3.2, 0).applyQuaternion(hipQ).add(waist); where.back.set(0, -8.4 - AT.neck[1], -6.45 - AT.neck[2]).applyQuaternion(chest).add(neck)
      for (const w of [where.helmet, where.hips, where.back, ...where.feet, ...where.hands]) w.multiplyScalar(p.size ?? 1).add(group.position)
      cast(group); visor.castShadow = false; void (0 as unknown as CubeTexture); void SphereGeometry
    },
  }
}
