import { ShaderChunk } from 'three'
import { BRAND, glsl } from './brand'

/* ============================================================
   ARCADE AFTER DARK: the light, the tubes' colours and the few lines
   of shader that the 3D games share, so that all three are the same
   night. The sky and the ground are the black canvas; neon does the
   work.

   What each colour is for:
     phosphor  machine edges, the ground's grid, calm lamps, "good"
     fire      the COZMC sign's frame, a gun's mouth, the bonfire, the
               horizon. A tube is TUBE.fire with TUBE.fireCore in its
               middle: plain BRAND.fire reads as danger red once it glows
     violet    ridge lines, back light, quiet frames
     cyan      the pad, the bounce deck, a monitor
     gold      coins, rewards (with foil)
     blood     ONLY what ends a run. Never decoration, in any game
   Shared by the 3D games: nothing in this file knows which one.
   ============================================================ */

/** The two lights every game sets in its own index.ts: a cool moonlight from the front and a violet one from behind, on the right. */
export const NIGHT = { key: '#dbe3ff', keyLight: 3.2, back: '#a45cff', backLight: 1.6 } as const
/** What the neon tubes wear. The two fire colours lie on the brand's flame gradient; keep a fire tube's hue between 18 and 35 degrees. */
export const TUBE = { fire: '#ff7a1f', fireCore: '#ffc040', green: BRAND.phosphor, violet: BRAND.violet, cyan: BRAND.cyan, gold: BRAND.gold } as const

/** GLSL: the sun there was before the night (#fff4e6 at 4.0) over the one there is now. Whatever the game tests for a hit keeps its light: multiply its
    direct light, or better only the sun's (litBy), by this. */
export const KEPT_SUN = 'vec3(1.76, 1.47, 0.99)'
/** three's light loop with the sun's colour (the first directional light) multiplied by `k`, a GLSL expression; the violet back light and the lamp stay
    as they are. Put it in place of '#include <lights_fragment_begin>'. */
export const litBy = (k: string = KEPT_SUN) => ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
  `getDirectionalLightInfo( directionalLight, directLight );\n#if UNROLLED_LOOP_INDEX == 0\ndirectLight.color *= ${k};\n#endif`)

/** vec3 ridgeLine(map, at, edge, line): the neon line along a mountain crest, light to ADD. Found from the hills' own picture (its green says how much of
    a pixel the hills fill), so it needs no map. `at`: the pixel's own place in it, `edge`: the line's thickness as a share of the picture's height,
    `line`: its colour times its light. Two reads. */
export const RIDGE_GLSL = /* glsl */`
vec3 ridgeLine(sampler2D map, vec2 at, float edge, vec3 line) {
  float up1 = texture2D(map, at + vec2(0.0, edge), -1.0).g, up2 = texture2D(map, at + vec2(0.0, edge * 4.5), 3.0).g;
  return line * (smoothstep(0.9, 0.2, up1) + 0.18 * smoothstep(1.0, 0.0, up2));
}`
/** float neonGrid(vec2 cell): 1 on the line between two cells (one line a whole number, a pixel and a half thick at any distance), a soft fall-off of a fifth beside it. */
export const GRID_GLSL = /* glsl */`
float neonGrid(vec2 cell) {
  vec2 d = abs(fract(cell + 0.5) - 0.5) / max(fwidth(cell), vec2(1e-5));
  return max(smoothstep(1.3, 0.3, d.x), smoothstep(1.3, 0.3, d.y)) + 0.2 * max(exp(-d.x * 0.35), exp(-d.y * 0.35));
}`
/** vec3 nebula(off, green, violet, gold, lane): the site's own cloud, for a sky map: emerald above, a gold heart, violet below. Light to ADD in the sky maps'
    own scale (the `c` that is stored as sqrt(c / 0.05)). `off`: where the pixel is in the band (0 its middle, 1 a band's half height above it), `green`,
    `violet`, `gold`: how thick each colour's cloud is there (about 0 to 2: the caller's own noise), `lane`: 0 to 1, dust in front of it. */
export const NEBULA_GLSL = /* glsl */`
vec3 nebula(float off, float green, float violet, float gold, float lane) {
  float a = (off - 0.55) / 0.95, b = (off + 0.95) / 0.85, c = off / 0.42;
  return max(green, 0.0) * exp(-a * a) * (1.0 - 0.55 * lane) * vec3(0.0008, 0.0165, 0.0065) + max(violet, 0.0) * exp(-b * b) * (1.0 - 0.50 * lane) * vec3(0.0066, 0.0016, 0.0170)
    + max(gold, 0.0) * exp(-c * c) * (1.0 - 0.55 * lane) * vec3(0.0330, 0.0180, 0.0030);
}`
/** GLSL colours for lines of light: phosphor and violet as the shaders want them, and blood for what ends a run. */
export const PHOSPHOR_LIGHT = glsl(BRAND.phosphor), VIOLET_LIGHT = glsl(BRAND.violet), BLOOD_LIGHT = glsl(BRAND.blood)
