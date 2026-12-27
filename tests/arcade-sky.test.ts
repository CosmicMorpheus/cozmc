/* The zodiac figures of the 3D arcade's sky (src/arcade/gfx/zodiac.ts, drawn by cosmos.ts): all twelve, every line between two of the figure's own stars, each laid
   flat inside a square of side 1, and a few well-known shapes where they should be. `npm test`. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ZODIAC, ZODIAC_ORDER } from '../src/arcade/gfx/zodiac'

test('twelve figures, in the zodiac’s order, each whole', () => {
  assert.deepEqual(ZODIAC_ORDER, ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'])
  let stars = 0, lines = 0
  for (const sign of ZODIAC_ORDER) {
    const z = ZODIAC[sign]
    assert.ok(z.stars.length >= 4 && z.stars.length <= 15, `${sign}: ${z.stars.length} stars`)
    const xs = z.stars.map(s => s[0]), ys = z.stars.map(s => s[1]), wide = Math.max(...xs) - Math.min(...xs), tall = Math.max(...ys) - Math.min(...ys)
    assert.ok(Math.abs(Math.max(wide, tall) - 1) < 1e-9 && Math.min(wide, tall) > 0.15, `${sign} fills a square of side 1`)
    for (const [x, y, bright] of z.stars) assert.ok(Math.abs(x) <= 0.5 + 1e-9 && Math.abs(y) <= 0.5 + 1e-9 && bright >= 0.2 && bright <= 1, sign)
    const joined = new Set<number>()
    for (const [a, b] of z.lines) { assert.ok(a !== b && a >= 0 && b >= 0 && a < z.stars.length && b < z.stars.length, `${sign}: a line between two of its stars`); joined.add(a); joined.add(b) }
    assert.equal(joined.size, z.stars.length, `${sign}: every star is on a line`)
    stars += z.stars.length; lines += z.lines.length
  }
  assert.ok(2 * (stars + lines) <= 430, `${2 * (stars + lines)} triangles for all twelve`)
})

test('shapes anyone would know: the sky seen from the ground, north up, east to the left', () => {
  const at = (sign: keyof typeof ZODIAC, i: number) => ZODIAC[sign].stars[i]
  // Leo: Regulus (first) is the foot of the sickle, south of Algieba (third); Denebola (eighth), the tail, lies east: to the left
  assert.ok(at('leo', 0)[1] < at('leo', 2)[1] && at('leo', 7)[0] < at('leo', 0)[0] - 0.5)
  // Scorpius: Antares (fifth) is north of the sting (Shaula, last), and the sting is east of it
  assert.ok(at('scorpio', 4)[1] > at('scorpio', 13)[1] + 0.3 && at('scorpio', 13)[0] < at('scorpio', 4)[0])
  // Gemini: Castor and Pollux, the two heads, are a short way apart at the northern, eastern end
  const [castor, pollux, alhena] = [at('gemini', 0), at('gemini', 1), at('gemini', 2)]
  assert.ok(Math.hypot(castor[0] - pollux[0], castor[1] - pollux[1]) < 0.3 && castor[1] > alhena[1] && castor[0] < alhena[0])
  // the brightest stars are the bright ones
  assert.equal(at('taurus', 0)[2], 1); assert.equal(at('virgo', 0)[2], 1); assert.ok(at('pisces', 4)[2] < 0.3)
})
