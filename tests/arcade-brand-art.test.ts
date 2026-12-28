/* The COZMC marks the 3D arcade shows (src/arcade/gfx/brand.ts) must be the site's own pictures, byte for byte: the brand guide allows no
   redrawn, recoloured or re-encoded mark. scripts/arcade-3d/brand-art.mjs makes the copies; this fails when one differs. `npm test`. */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
// @ts-expect-error a plain script, without types
import { BRAND_ART } from '../scripts/arcade-3d/brand-art.mjs'

const at = (p: string) => new URL('../' + p, import.meta.url)

test('every mark in src/arcade/gfx/brand is a byte-for-byte copy of its original in public/', () => {
  const list = BRAND_ART as Record<string, string>
  assert.deepEqual(readdirSync(at('src/arcade/gfx/brand')).sort(), Object.keys(list).sort(), 'no picture there that the tool does not make')
  for (const [copy, from] of Object.entries(list)) assert.ok(readFileSync(at('src/arcade/gfx/brand/' + copy)).equals(readFileSync(at(from))), `${copy} differs from ${from}: run node scripts/arcade-3d/brand-art.mjs`)
})

test('the brand colours in the 3D code are the brand guide’s', () => {
  const code = readFileSync(at('src/arcade/gfx/brand.ts'), 'utf8'), guide = readFileSync(at('brand/brand-kit.html'), 'utf8').toLowerCase()
  const colours = { phosphor: '#8dff6a', phosphorDeep: '#2c6b1f', fire: '#ff5a1f', ember: '#ffb020', gold: '#f2c45c', cyan: '#59e6ff', violet: '#b06bff', blood: '#ff2d2d', black: '#000000', bone: '#f1efe6' }
  for (const [name, hex] of Object.entries(colours)) { assert.ok(code.includes(`${name}: '${hex}'`), `${name} is ${hex}`); assert.ok(guide.includes(hex), `${hex} is in the guide`) }
  for (const hex of ['#ff8ad8', '#ffd88a', '#8dffb7', '#7fd8ff', '#b79bff', '#ffd13a', '#ff8a1f', '#ff3d1f']) { assert.ok(code.includes(`'${hex}'`), hex); assert.ok(guide.includes(hex), `${hex} is in the guide`) }
})
