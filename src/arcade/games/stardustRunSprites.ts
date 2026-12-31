/** Infinity Maze's pixel sprites. The reaper is the COZMC Little Reaper artwork, lifted pixel for pixel;
 * the voidlings, bonus items and orb are drawn here, pixel by pixel, in the same style: a dark outline,
 * light from the top left, and a few tones per colour. Every sprite is painted once into a small canvas
 * and cached, so drawing a frame is only drawImage calls. Browser only (it makes canvases). */
import type { Direction } from './stardustRunEngine'

/** The Little Reaper, lifted pixel for pixel from the COZMC artwork's chomp preview. Letters index this palette. */
export const REAPER_PALETTE = [
  '#0b0519', // a outline
  '#62e722', // b rim
  '#baff29', // c rim bright
  '#f4ff95', // d rim light
  '#eea3ff', // e hood light
  '#b451f8', // f hood
  '#7532b9', // g hood shade
  '#411679', // h hood dark
  '#143519', // i sigil
  '#ffa52b', // j trim
  '#ffe777', // k trim light
  '#eaac83', // l bone shade
  '#ffe4b7', // m bone
  '#a96264', // n bone dark
  '#072940', // o eye dark
  '#4391ff', // p eye
  '#0bf2ff', // q eye bright
  '#c7ffff', // r eye light
  '#b84c24', // s trim dark
  '#0062ac', // t eye deep
  '#fff9dc', // u bone light
  '#220d40', // v hood deep
  '#955735', // w crumb
  '#720d64', // x mouth dark
  '#d02e89', // y mouth
  '#645336', // z crumb dark
]
/** Four chomp frames facing right, 37 x 29: closed (with crumbs), opening, wide, closing. */
export const REAPER_FRAMES: readonly (readonly string[])[] = [
  [
    '..............aaaaaaaaa..............',
    '............aabbcccddccaa............',
    '..........aabccaaaaccddcca...........',
    '.........abcaeffggghhacccbaa.........',
    '........acafffgghiiccciiiccca........',
    '....aaaacaffgghjkicdiiciciidba.......',
    '..aaeffbaffgghjkjiciiiiciiiica.......',
    '.afeffgaffgghjkjaicdiiciciidbja......',
    '.afhhhaffgghjkjaaiiccciiicccaja......',
    '.ahaahefgghjkjalmllnnaaaaaaanma......',
    '..a.aafgghjkanlaaaaalmmmlaaamla......',
    '...aafgghjkanlnaopqqpaaammmlama......',
    '..arqfghsjkanllatqqrrqaammuaamma.....',
    '.aqpqgghsjanlulatqqqrqaouuuuumua.....',
    'aqpaaghhsjanlmmlatqqqpamummuullak....',
    '.aa.aghhsjanlmumlaaaaamuulammaa......',
    '....ahhhsjkanluuuuuumumlaamualaa.....',
    '...aahhvhjkanlmmmaaaaaaaaalmaalak....',
    '..aqpghvhjkhanlmmallmmauuamuuama.....',
    '.appggghvhjkanlmmamuuuuuuuuuuma......',
    'apaaaghhvhjkjanlmnlmuuuuuummla..k....',
    '.a...aahhvhjkjanlanlmmmmmmlaa........',
    '.......ahhvhjkjanhanlllllaba.........',
    '.......avhhvhjkjsjaaaabbcca..........',
    '........avhhvvhjhjjbbcccaa...........',
    '.........aavhhvvhhvbbaaa.............',
    '...........aavvhvvvvaaa..............',
    '.............aaaaaaaaa...............',
    '.....................................',
  ],
  [
    '..............aaaaaaaaa..............',
    '............aabbcccddccaa............',
    '..........aabccaaaaccddcca...........',
    '.........abcaeffggghhacccbaa.........',
    '........acafffgghiiccciiiccca........',
    '....aaaacaffgghjkicdiiciciidba.......',
    '..aaeffbaffgghjkjiciiiiciiiica.......',
    '.afeffgaffgghjkjaicdiiciciidbja......',
    '.afhhhaffgghjkjaaiiccciiicccaja......',
    '.ahaahefgghjkjalmllnnaaaaaaanma......',
    '..a.aafgghjkanlaaaaalmmmlaaamla......',
    '...aafgghjkanlnaopqqpaaammmlama......',
    '..arqfghsjkanllatqqrrqaammuaamma.....',
    '.aqpqgghsjanlulatqqqrqaouuuuumua.....',
    'aqpaaghhsjanlmmlatqqqpamummuulla.....',
    '.aa.aghhsjanlmumlaaaaamuulammaa......',
    '....ahhhsjkanluuuuuuuummaaalmaa......',
    '...aahhvhjkanlmmmaaaaaaaaaaaaaw......',
    '..aqpghvhjkhanlmmavvvvaaaaa..aa......',
    '.appggghvhjkanlmmavxxxxaammaauma.....',
    'apaaaghhvhjkjanlmaxxyyyaamuaauma.....',
    '.a...aahhvhjkjanllmaaxxmmuuuumma.....',
    '.......ahhvhjkjannlmuuuuuummmla......',
    '.......avhhvhjkjaanllmmmmlllaa.......',
    '........avhhvvhjjjaannlllaaba........',
    '.........aavhhvvvhvvaabbccba.........',
    '...........aavvhhvvvbbccaaa..........',
    '.............aaaaaaaaaaa.............',
    '.....................................',
  ],
  [
    '..............aaaaaaaaa..............',
    '............aabbcccddccaa............',
    '..........aabccaaaaccddcca...........',
    '.........abcaeffggghhacccbaa.........',
    '........acafffgghiiccciiiccca........',
    '.......acaffgghjkicdiiciciidba.......',
    '.....aabaffgghjkjiciiiiciiiica.......',
    '...aaefaffgghjkjaicdiiciciidbja......',
    '..aefgaffgghjkjaaiiccciiicccaja......',
    '.afghhefgghjkjalmllnnaaaaaaanma......',
    'ahhaaafgghjkanlaaaaalmmmlaaamla......',
    '.aa.afgghjkanlnaopqqpaaammmlama......',
    '...aafghsjkanllatqqrrqaammuaamma.....',
    '..arqgghsjanlulatqqqrqaouuuuumua.....',
    '.aqppghhsjanlmmlatqqqpamummuulla.....',
    'aqpagghhsjanlmumlaaaaamuulammaa......',
    '.aa.ahhhsjkanluuuuuuuummaaalmaa......',
    '....ahhvhjkanlmmmmmlnnaaaaaaaa.......',
    '...aqghvhjkhanlmmaaaaaa..............',
    '..aqppghvhjkanlmmavvaaa..............',
    '.appgghhvhjkjanlmavxxaaa.aa..aa......',
    'apaaaahhhvhjkjanlavxyyxaamuaauma.....',
    '.a....aahhvhjkjanlmaxxxaamuaauma.....',
    '.......avhhvhjkjanlmuuuuuuummma......',
    '........avhhvvhjjanllmmmmmmmlka......',
    '.........aavhhvvvjaannlllllbca.......',
    '...........aavvhhvvaaabbbccca........',
    '.............aaaaabbbccccaaa.........',
    '..................aaaaaaa............',
  ],
  [
    '..............aaaaaaaaa..............',
    '............aabbcccddccaa............',
    '..........aabccaaaaccddcca...........',
    '.........abcaeffggghhacccbaa.........',
    '........acafffgghiiccciiiccca........',
    '.......acaffgghjkicdiiciciidba.......',
    '.....aabaffgghjkjiciiiiciiiica.......',
    '...aaefaffgghjkjaicdiiciciidbja......',
    '..aefgaffgghjkjaaiiccciiicccaja......',
    '.afghhefgghjkjalmllnnaaaaaaanma......',
    'ahhaaafgghjkanlaaaaalmmmlaaamla......',
    '.aa.afgghjkanlnaopqqpaaammmlama......',
    '...aafghsjkanllatqqrrqaammuaamma.....',
    '..arqgghsjanlulatqqqrqaouuuuumua.....',
    '.aqppghhsjanlmmlatqqqpamummuulla.....',
    'aqpagghhsjanlmumlaaaaamuulammaa......',
    '.aa.ahhhsjkanluuuuuuuummaaalmaa......',
    '....ahhvhjkanlmmmaaaaaaaaaaaaa.......',
    '...aqghvhjkhanlmmavvvvaaaaa..aa......',
    '..aqppghvhjkanlmmavxxxxaammaauma.....',
    '.appgghhvhjkjanlmaxxyyyaamuaauma.....',
    'apaaaahhhvhjkjanllmaaxxmmuuuumma.....',
    '.a....aahhvhjkjannlmuuuuuummmla......',
    '.......avhhvhjkjaanllmmmmlllaa.......',
    '........avhhvvhjjjaannlllaaba........',
    '.........aavhhvvvhvvaabbccba.........',
    '...........aavvhhvvvbbccaaa..........',
    '.............aaaaaaaaaaa.............',
    '.....................................',
  ],
]

export const REAPER_W = 37, REAPER_H = 29
/** The pixel the reaper's position sits on (the middle of its round head). */
export const REAPER_ANCHOR = { x: 18, y: 14 }

/** Palette swaps for the holder-tier skins: letter → colour. */
const SKIN_SWAPS: Record<string, Record<string, string>> = {
  classic: {},
  comet: { e: '#ffc9ae', f: '#ff7f55', g: '#c4443b', h: '#7a1f2e', v: '#3a0d1a', b: '#ff9a3d', c: '#ffc35c', d: '#fff0a0', i: '#3a1a08' },
  moon: { e: '#e6edff', f: '#a7b9e8', g: '#6a7dba', h: '#3b4682', v: '#1b2142', b: '#8fc4ff', c: '#c9e6ff', d: '#ffffff', i: '#1a2a40' },
  planet: { e: '#c2fff2', f: '#45d9c1', g: '#1f8b8a', h: '#145151', v: '#0a2a2a', b: '#4fffcf', c: '#9dffe5', d: '#e8fff8',
    o: '#4a3208', p: '#ffcf4d', q: '#ffe58a', r: '#fff6c8', t: '#b07a1a' },
  star: { e: '#ffd9f1', f: '#d27bd2', g: '#8b3f9b', h: '#552060', v: '#2a0d30', b: '#ffbf2e', c: '#ffe27a', d: '#fff6c8', i: '#3a2400' },
  blackhole: { e: '#cdb0ff', f: '#7d4dda', g: '#4b2b9b', h: '#2a1660', v: '#120830', b: '#c08aff', c: '#e2c2ff', d: '#ffffff', i: '#1c0a33',
    p: '#3fe8c8', q: '#7fffe4', r: '#d8fff6', t: '#13867a' },
}
export const SKIN_IDS = Object.keys(SKIN_SWAPS)

const cache = new Map<string, HTMLCanvasElement>()
function sprite(key: string, w: number, h: number, paint: (put: (x: number, y: number, color: string) => void) => void): HTMLCanvasElement {
  let c = cache.get(key)
  if (c) return c
  c = document.createElement('canvas'); c.width = w; c.height = h
  const ctx = c.getContext('2d')!
  paint((x, y, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, 1, 1) })
  cache.set(key, c)
  return c
}

/** One chomp frame (0-3) of the reaper, facing right, in a skin. */
export function reaperSprite(skin: string, frame: number): HTMLCanvasElement {
  const swap = SKIN_SWAPS[skin] ?? {}
  return sprite(`reaper:${skin}:${frame}`, REAPER_W, REAPER_H, put => {
    REAPER_FRAMES[frame & 3].forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const k = row[x]
        if (k !== '.') put(x, y, swap[k] ?? REAPER_PALETTE[k.charCodeAt(0) - 97])
      }
    })
  })
}

/* ---------- voidlings ---------- */

const OUTLINE = '#0b0519'
export const FOE_W = 28, FOE_H = 28
export const FOE_ANCHOR = { x: 14, y: 14 }
/** Light to deep, for each voidling: Nova ember, Wisp rose, Flux cyan, Umbra violet. */
export const FOE_TONES = [
  ['#ffc09a', '#ff6d3f', '#c53a2b', '#6e1a24'],
  ['#ffc8f2', '#ff6fd6', '#c23aa6', '#64185e'],
  ['#c2fbff', '#45d8ff', '#1f86c8', '#173a72'],
  ['#e2c6ff', '#a56dff', '#6a36c8', '#341a6e'],
]
/** The bright colour of each voidling, for the legend and effects. */
export const FOE_COLORS = FOE_TONES.map(t => t[1])
const SCARED = ['#7d84ff', '#4146de', '#262a94', '#15175c']
const FLASH = ['#ffffff', '#ebe6ff', '#c8bcf2', '#9c8dd3']
export type FoeLook = 'normal' | 'scared' | 'flash' | 'eyes'

function horn(x: number, y: number) {
  // a short curled horn on each side of the crown
  const left = [[8, 5], [7, 5], [7, 4], [6, 4], [6, 3], [5, 2], [5, 1]]
  return left.some(([hx, hy]) => (hx === x || 27 - hx === x) && hy === y)
}

/** A voidling: a fluffy, horned void-cat. `frame` (0/1) ripples its fur; eyes look the way it moves. */
export function foeSprite(id: number, look: FoeLook, dir: Direction | null, frame: number): HTMLCanvasElement {
  const f = frame & 1
  return sprite(`foe:${id}:${look}:${dir}:${f}`, FOE_W, FOE_H, put => {
    const tones = look === 'scared' ? SCARED : look === 'flash' ? FLASH : FOE_TONES[id]
    const inside = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= FOE_W || y >= FOE_H) return false
      const dx = x + .5 - 14, dy = y + .5 - 13.5
      if (dy <= 0) {
        const a = Math.atan2(dy, dx), r = 10.6 + .85 * Math.sin(a * 7 + f * 1.4)
        return dx * dx + dy * dy <= r * r
      }
      const bottom = 8.6 + 2.3 * (.5 + .5 * Math.cos(dx / 10.6 * Math.PI * 3.5 + f * Math.PI))
      return dy <= bottom && Math.abs(dx) <= 10.6 + .5 * Math.sin(dy * 1.4 + f * 2)
    }
    const body = (x: number, y: number) => look !== 'eyes' && (inside(x, y) || horn(x, y))
    const eye = (x: number, y: number, ex: number) => ((x + .5 - ex) / 3) ** 2 + ((y + .5 - 12.5) / 3.6) ** 2 <= 1
    const anyEye = (x: number, y: number) => eye(x, y, 10.5) || eye(x, y, 17.5)
    const solid = (x: number, y: number) => body(x, y) || (look === 'eyes' || look === 'normal') && anyEye(x, y)
    for (let y = 0; y < FOE_H; y++) for (let x = 0; x < FOE_W; x++) {
      if (!solid(x, y)) {
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) put(x, y, OUTLINE)
        continue
      }
      if (horn(x, y) && !inside(x, y) && look !== 'eyes') { put(x, y, look === 'normal' ? (y <= 2 ? '#fff1ca' : '#d9ae66') : tones[2]); continue }
      if (body(x, y)) {
        const dx = x + .5 - 14, dy = y + .5 - 13.5, light = (-dx * .62 - dy * .78) / 10.6
        const dither = (x + y) & 1
        let tone = light > .5 ? 0 : light > -.05 ? 1 : light > -.55 ? 2 : 3
        if (Math.abs(light - .5) < .08 || Math.abs(light + .05) < .08 || Math.abs(light + .55) < .08) tone = Math.min(3, tone + dither)
        if (!inside(x, y + 2)) tone = Math.max(tone, 2)
        put(x, y, tones[tone])
      }
    }
    if (look === 'normal' || look === 'eyes') {
      const v = dir === 'left' ? [-1, 0] : dir === 'right' ? [1, 0] : dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : [0, 0]
      for (const ex of [10.5, 17.5]) {
        for (let y = 8; y < 17; y++) for (let x = 6; x < 22; x++) if (eye(x, y, ex)) put(x, y, y >= 15 ? '#c9c1ea' : '#f6f2ff')
        const px = Math.round(ex - 1 + v[0] * 1.5), py = Math.round(11.5 + v[1] * 1.5)
        for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(px + ox, py + oy, '#14112e')
        put(px, py, look === 'eyes' ? '#7fdcff' : FOE_TONES[id][1])
      }
      if (look === 'normal') { put(14, 5, '#fff1ca'); put(13, 5, '#f6ce76'); put(15, 5, '#f6ce76'); put(14, 4, '#f6ce76'); put(14, 6, '#f6ce76') }
    } else {
      const ink = look === 'scared' ? '#ffd9a8' : '#ff3b5c'
      for (const ex of [10, 17]) for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(ex + ox, 11 + oy, ink)
      for (let x = 7; x <= 20; x++) put(x, 17 + ((x >> 1) & 1), ink)
    }
  })
}

/* ---------- bonus items, the orb, the life icon ---------- */

export const ITEM_SIZE = 18
type Paint = (x: number, y: number) => string | null
function shape(key: string, size: number, paint: Paint): HTMLCanvasElement {
  return sprite(key, size, size, put => {
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size ? paint(x, y) : null
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const c = at(x, y)
      if (c) put(x, y, c)
      else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) put(x, y, OUTLINE)
    }
  })
}
const ramp = (light: number, tones: string[]) => tones[light > .45 ? 0 : light > -.1 ? 1 : light > -.55 ? 2 : 3]
const lit = (dx: number, dy: number, r: number) => (-dx * .62 - dy * .78) / r

/** The eight bonus items, 18 x 18: shard, comet, moon, planet, star, nebula, black hole, COZMC coin. */
export function itemSprite(kind: number): HTMLCanvasElement {
  const c = 8.5
  const painters: Paint[] = [
    (x, y) => { // stardust shard: a four-point star
      const dx = Math.abs(x - c), dy = Math.abs(y - c)
      if (dx * dy > 3.2 || dx + dy > 8.2) return null
      return dx + dy < 2 ? '#ffffff' : ramp(lit(x - c, y - c, 6), ['#fff1ca', '#f6ce76', '#d39a3a', '#8a5a1a'])
    },
    (x, y) => { // comet: a bright head and a fading tail
      const hx = 12, hy = 5.5, d = Math.hypot(x - hx, y - hy)
      if (d < 3.6) return d < 1.6 ? '#ffffff' : ramp(lit(x - hx, y - hy, 3.6), ['#e6fdff', '#8ff0ff', '#3fb8e8', '#2a6ab0'])
      const t = ((hx - x) + (y - hy)) / 2, off = Math.abs((hx - x) - (y - hy)) / 1.4
      if (t > 0 && t < 11 && off < 3.2 - t * .26) return t < 4 ? '#8ff0ff' : t < 7 ? ((x + y) & 1 ? '#5f8cff' : '#8ff0ff') : ((x + y) & 1 ? '#7a4ad8' : '#5f8cff')
      return null
    },
    (x, y) => { // moon: a crescent
      const d = Math.hypot(x - c, y - c), cut = Math.hypot(x - c - 3.4, y - c + 2.4)
      if (d > 7 || cut < 6) return null
      return ramp(lit(x - c, y - c, 7) + .3, ['#fffbe0', '#fff1b8', '#e7c35f', '#a47a26'])
    },
    (x, y) => { // planet with a ring
      const dx = x - c, dy = y - c, d = Math.hypot(dx, dy)
      const rx = (dx * .94 + dy * .34) / 8.6, ry = (-dx * .34 + dy * .94) / 2.6, ring = rx * rx + ry * ry
      if (ring > .62 && ring < 1.05 && (ry > 0 || d > 5.2)) return ring < .8 ? '#ffe27a' : '#d39a3a'
      if (d < 5.4) return ((y + (x >> 2)) % 4 < 2) ? ramp(lit(dx, dy, 5.4), ['#b8fff0', '#45d9c1', '#1f8b8a', '#145151']) : ramp(lit(dx, dy, 5.4), ['#d8fff6', '#6fe8d2', '#2a9f9a', '#1a5a5a'])
      return null
    },
    (x, y) => { // star: big, with a white core
      const dx = x - c, dy = y - c, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy)
      const r = 3.4 + 4.6 * Math.abs(Math.cos(a * 2.5)) ** 3
      if (d > r) return null
      return d < 2.2 ? '#ffffff' : ramp(lit(dx, dy, 7), ['#fff6c8', '#ffd24a', '#f0a030', '#a8601a'])
    },
    (x, y) => { // nebula: a swirl of green and violet
      const dx = x - c, dy = y - c, d = Math.hypot(dx, dy)
      if (d > 7.6 + Math.sin(Math.atan2(dy, dx) * 3) * .8) return null
      const swirl = (Math.atan2(dy, dx) + d * .55) % (Math.PI * 2)
      const k = Math.floor(((swirl + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 2))
      if (d < 1.8) return '#fff6c8'
      return [['#b8ff7a', '#6fe03a'], ['#e7a0ff', '#a24bf0'], ['#8ff0ff', '#3fb8e8'], ['#ffd0f4', '#e05ac8']][k][d < 4.5 ? 0 : 1]
    },
    (x, y) => { // black hole: a dark core inside a bright accretion ring
      const dx = x - c, dy = y - c, d = Math.hypot(dx, dy)
      const rx = dx / 8.2, ry = dy / 3.4, ring = rx * rx + ry * ry
      if (d < 3.6) return d < 3 ? '#05030c' : '#2a1660'
      if (ring > .45 && ring < 1.02) return ring < .62 ? '#fff1ca' : ring < .82 ? '#ffb347' : '#e0602a'
      if (d < 5.2) return '#7a4ad8'
      return null
    },
    (x, y) => { // COZMC coin: gold, with an infinity sign
      const dx = x - c, dy = y - c, d = Math.hypot(dx, dy)
      if (d > 7.6) return null
      const loop = (ox: number) => Math.abs(Math.hypot(dx - ox, dy * 1.15) - 2.1) < .75
      if (d < 6 && (loop(-2.3) || loop(2.3))) return '#5a3608'
      if (d > 6.4) return '#c08420'
      return ramp(lit(dx, dy, 7.6), ['#fff3b0', '#ffd24a', '#e8a628', '#b07a1a'])
    },
  ]
  return shape(`item:${kind}`, ITEM_SIZE, painters[kind] ?? painters[0])
}

/** The gold infinity orb that sets off Supernova, 16 x 16. */
export function orbSprite(): HTMLCanvasElement {
  return shape('orb', 16, (x, y) => {
    const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy)
    if (d > 6.9) return null
    const loop = (ox: number) => Math.abs(Math.hypot(dx - ox, dy * 1.2) - 1.9) < .7
    if (d < 5.2 && (loop(-2.1) || loop(2.1))) return '#ffe9a6'
    if (d > 5.4) return d > 6.2 ? '#c08420' : '#ffd24a'
    return d < 2.5 ? '#4a2f5c' : '#2c1d42'
  })
}
