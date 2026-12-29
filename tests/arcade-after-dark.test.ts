import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

/* The after-dark look's colour rules (docs/arcade-3d.md): the 3D games' light and tubes come from one place, a fire tube never reads as danger red,
   and blood red is only for what ends a run. The files are read as text: they need the bundler and three to run. */
const at = (path: string) => new URL(`../src/arcade/${path}`, import.meta.url)
const night = readFileSync(at('gfx/night.ts'), 'utf8'), brand = readFileSync(at('gfx/brand.ts'), 'utf8')
const GAMES = ['moonshot3d', 'moonbounce3d', 'brick3d']
const files = ['gfx', ...GAMES.map(g => `games/${g}`)].flatMap(d => readdirSync(at(d)).filter(f => f.endsWith('.ts') && !f.endsWith('Data.ts')).map(f => ({ name: `${d}/${f}`, text: readFileSync(at(`${d}/${f}`), 'utf8') })))
const hue = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), d = hi - Math.min(r, g, b)
  return (60 * (hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 360) % 360
}
const tube = (name: string) => new RegExp(`TUBE = .*\\b${name}: '(#[0-9a-f]{6})'`).exec(night)![1]
const blood = /blood: '(#[0-9a-f]{6})'/.exec(brand)![1]

test('a fire tube keeps its hue between 18 and 35 degrees, well away from the red of what ends a run', () => {
  assert.equal(blood, '#ff2d2d')
  const fire = hue(tube('fire')), core = hue(tube('fireCore'))
  assert.ok(fire >= 18 && fire <= 35, `fire tube ${fire}`)
  assert.ok(core > fire, 'its middle is more yellow, not more red')
  assert.ok(fire - hue(blood) >= 14)      // blood's hue is 0
})

test('the other tubes wear the brand\'s own colours', () => {
  for (const [name, own] of [['green', 'phosphor'], ['violet', 'violet'], ['cyan', 'cyan'], ['gold', 'gold']]) assert.match(night, new RegExp(`TUBE = .*\\b${name}: BRAND\\.${own}\\b`))
})

test('no neon tube is blood red', () => {
  assert.ok(!/TUBE = .*(blood|#ff2d2d)/i.test(night))
  for (const f of files) for (const line of f.text.split('\n')) if (/createNeon\(|neonFrame\(|NeonLine/.test(line)) assert.ok(!/blood|#ff2d2d/i.test(line), `${f.name}: ${line.trim().slice(0, 120)}`)
})

test('Moonshot takes its two lights from night.ts, and only the pit\'s lip wears blood on the ground', () => {
  const read = (n: string) => files.find(f => f.name === `games/moonshot3d/${n}`)!.text
  assert.match(read('index.ts'), /new DirectionalLight\(NIGHT\.key, NIGHT\.keyLight\).*new DirectionalLight\(NIGHT\.back, NIGHT\.backLight\)/)
  assert.deepEqual(files.filter(f => f.name.startsWith('games/moonshot3d/') && /BLOOD_LIGHT|BRAND\.blood/.test(f.text)).map(f => f.name), ['games/moonshot3d/terrain.ts'])
  assert.match(read('terrain.ts'), /#else\s+\/\/ a pit ends the run[^\n]*\n[^\n]*BLOOD_LIGHT/)
})

test('what the course tests for a hit keeps the light it had before the night', () => {
  for (const n of ['hazards-rock.ts', 'hazards-sat.ts', 'hazards-octo.ts', 'helpers.ts', 'hero.ts']) assert.match(files.find(f => f.name === `games/moonshot3d/${n}`)!.text, /litBy\(/, n)
})

test('Moon Bounce and Brick by Brick stand in the same night, and what is in play there keeps its light too', () => {
  const read = (n: string) => files.find(f => f.name === `games/${n}`)!.text
  for (const g of ['moonbounce3d', 'brick3d']) assert.match(read(`${g}/index.ts`), /new DirectionalLight\(NIGHT\.key, NIGHT\.keyLight\).*new DirectionalLight\(NIGHT\.back, NIGHT\.backLight\)/, g)
  for (const n of ['moonbounce3d/foes-bake.ts', 'moonbounce3d/hero.ts', 'brick3d/brickShape.ts', 'brick3d/crewSuit.ts']) assert.match(read(n), /litBy\(/, n)
})

test('the three games are one family: the same fire round the COZMC sign, the same quiet tube round a standing billboard', () => {
  const read = (n: string) => files.find(f => f.name === `games/${n}`)!.text
  for (const n of ['moonshot3d/sign.ts', 'moonbounce3d/sign.ts', 'brick3d/tubes.ts']) {
    assert.match(read(n), /color: TUBE\.fire, core: TUBE\.fireCore, wide: 0\.6\b/, n)
    assert.match(read(n), /glow: 1\.5\b/, n)
  }
  for (const n of ['moonshot3d/billboards.ts', 'moonbounce3d/billboard.ts']) assert.match(read(n), /color: TUBE\.green, wide: 0\.42, halo: 2\.2, glow: 0\.9 \}/, n)
})

test('no fire-coloured tube stands near Brick by Brick\'s well: only the COZMC sign has one', () => {
  const lines = files.filter(f => f.name.startsWith('games/brick3d/')).flatMap(f => f.text.split('\n')).filter(l => /TUBE\.fire\b/.test(l))
  assert.equal(lines.length, 1)
  assert.match(lines[0], /SIGN_FRAME/)
})
