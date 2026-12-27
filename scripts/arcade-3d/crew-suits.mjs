#!/usr/bin/env node
/* node scripts/arcade-3d/crew-suits.mjs [size=256] [quality=0.75]

   Paints the six suits of Brick by Brick's builder once, here, with Moonshot's own painter (moonshot3d/heroMaps.ts), and
   writes them as six small pictures into src/arcade/games/brick3d/crewMapsData.ts. The game then only unpacks them: no
   painting and no painter's shader at start-up. Run again whenever LOOKS (brick3d/crewSuit.ts) or moonshot3d/heroMaps.ts
   change (docs/arcade-3d.md).
   One sheet per suit, 4 x size wide, 2.5 x size tall; everything that is a number and not a colour is stored as grey, which a lossy picture keeps best:
     row 0: suit colour | suit closed-in | suit slope x | suit slope y        row 1: suit roughness | suit metal | shell colour over shell closed-in | shell slope x over y
     row 2 (half height): shell roughness | shell metal                                                                    */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { browser, root } from './games.mjs'

const [size = '256', quality = '0.75'] = process.argv.slice(2)
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cozmc-crew-suits-')), 'suits.js'), entry = out + '.entry.ts'
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(entry, `import { DataUtils, WebGLRenderer } from ${JSON.stringify(fileURLToPath(import.meta.resolve('three')))}
import { createMaps } from '${root}/src/arcade/games/moonshot3d/heroMaps.ts'
import { LOOKS } from '${root}/src/arcade/games/brick3d/crewSuit.ts'
import { loadBrandArt } from '${root}/src/arcade/gfx/brand.ts'
import { TIERS } from '${root}/src/arcade/gfx/contract.ts'
;(window as any).SUITS = async (s: number, q: number) => {
  // the shoulder patch carries COZMC's pixel infinity, from the icon's own picture: it must be there before a suit is painted
  const brand = loadBrandArt(TIERS.medium, ['icon']); await brand.ready
  if (!brand.has('icon')) throw new Error('the icon did not load: the patches would be plain black')
  const gl = new WebGLRenderer({ canvas: document.createElement('canvas') }), maps = createMaps(gl, s, undefined, 'classic', brand), raw: Record<string, Float32Array[]> = {}
  let most = 0
  for (const [name, look] of Object.entries(LOOKS)) {
    maps.paint(name, look); raw[name] = []
    for (const [t, h, half] of [[maps.suit[0], s, 0], [maps.suit[1], s, 0], [maps.shell[0], s / 2, 0], [maps.shell[1], s / 2, 1]] as const) {
      const f = new Float32Array(s * h * 4)
      if (half) { const b = new Uint16Array(s * h * 4); gl.readRenderTargetPixels(t, 0, 0, s, h, b); for (let i = 0; i < b.length; i++) f[i] = DataUtils.fromHalfFloat(b[i]); for (let i = 0; i < b.length; i += 4) most = Math.max(most, Math.abs(f[i]), Math.abs(f[i + 1])) }
      else { const b = new Uint8Array(s * h * 4); gl.readRenderTargetPixels(t, 0, 0, s, h, b); for (let i = 0; i < b.length; i++) f[i] = b[i] / 255 }
      raw[name].push(f)
    }
  }
  const scale = Math.ceil(most * 100) / 100, sheets: Record<string, string> = {}
  for (const [name, [a, b, c, d]] of Object.entries(raw)) {
    const cv = document.createElement('canvas'); cv.width = 4 * s; cv.height = 2.5 * s
    const x = cv.getContext('2d')!, im = x.createImageData(cv.width, cv.height), px = im.data; px.fill(255)
    const put = (f: Float32Array, h: number, ch: number[], ox: number, oy: number, k = 1, bias = 0) => { for (let y = 0; y < h; y++) for (let u = 0; u < s; u++) { const i = (y * s + u) * 4, o = ((oy + y) * cv.width + ox + u) * 4
      for (let n = 0; n < 3; n++) px[o + n] = Math.round(255 * Math.min(1, Math.max(0, f[i + ch[n]] * k + bias))) } }
    put(a, s, [0, 1, 2], 0, 0); put(a, s, [3, 3, 3], s, 0); put(b, s, [0, 0, 0], 2 * s, 0); put(b, s, [1, 1, 1], 3 * s, 0)
    put(b, s, [2, 2, 2], 0, s); put(b, s, [3, 3, 3], s, s); put(c, s / 2, [0, 1, 2], 2 * s, s); put(c, s / 2, [3, 3, 3], 2 * s, 1.5 * s)
    put(d, s / 2, [0, 0, 0], 3 * s, s, 0.5 / scale, 0.5); put(d, s / 2, [1, 1, 1], 3 * s, 1.5 * s, 0.5 / scale, 0.5); put(d, s / 2, [2, 2, 2], 0, 2 * s); put(d, s / 2, [3, 3, 3], s, 2 * s)
    x.putImageData(im, 0, 0); sheets[name] = cv.toDataURL('image/webp', q).split(',')[1]
  }
  return { scale, sheets }
}
`)
try { await build({ configFile: false, root, logLevel: 'error', publicDir: false, build: { outDir: path.dirname(out), emptyOutDir: false, minify: false, target: 'es2022', lib: { entry, formats: ['iife'], name: 'GEN', fileName: () => path.basename(out) } } }) } finally { fs.rmSync(entry) }
const b = await browser(), p = await b.newPage()
p.on('pageerror', e => console.log('PAGE ERROR', e.message))
await p.goto('about:blank'); await p.addScriptTag({ path: out })
const r = await p.evaluate(([s, q]) => window.SUITS(s, q), [+size, +quality]); await b.close(); fs.rmSync(path.dirname(out), { recursive: true })
const names = Object.keys(r.sheets), bytes = names.map(n => Math.round(r.sheets[n].length * 0.75 / 1024))
fs.writeFileSync(root + '/src/arcade/games/brick3d/crewMapsData.ts', `/* MADE BY A TOOL (scripts/arcade-3d/crew-suits.mjs ${size} ${quality}): do not edit. The builder's six suits, painted once by Moonshot's own painter
   (moonshot3d/heroMaps.ts) with the colours in crewSuit.ts, so that nothing has to be painted when the game starts. Layout: crewMaps.ts. */
export const SUIT_SIZE = ${size}
/** The helmet shell's slopes are stored as 0.5 + slope / (2 * SHELL_SLOPE). */
export const SHELL_SLOPE = ${r.scale}
export const SUIT_SHEETS: Record<string, string> = {
${names.map(n => `  ${n}: '${r.sheets[n]}',`).join('\n')}
}
`)
console.log('wrote crewMapsData.ts: size', size, 'shell slope scale', r.scale, 'KB per suit', bytes.join(' '), 'total', bytes.reduce((a, c) => a + c, 0))
