/* Every game's cover artwork has its 640px copy beside it (GameThumb.tsx picks it for small screens and the shelves), and the
   Holo Studio showcase's twelve signs each open an artwork the Studio has (src/components/HoloShowcase.tsx). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')

test('each cover.webp has a cover-640.webp beside it', () => {
  const dir = join(root, 'src/arcade/games')
  const games = readdirSync(dir).filter(f => f.endsWith('.ts')).map(f => readFileSync(join(dir, f), 'utf8')).join('\n')
  const covers = [...games.matchAll(/coverArt(?:Clean)?:\s*'([^']+)'/g)].map(m => m[1])
  assert.ok(covers.length >= 7, `found ${covers.length} covers`)
  for (const cover of covers) {
    assert.ok(existsSync(join(root, 'public', cover)), `${cover} is there`)
    if (/\/cover(-clean)?\.webp$/.test(cover)) assert.ok(existsSync(join(root, 'public', cover.replace(/\.webp$/, '-640.webp'))), `${cover} has its 640px copy`)
  }
})

test('Reaper Relics and Infinity Maze keep their own covers (the founder’s call, 31 Dec 2026)', () => {
  for (const f of ['reapersRelics', 'stardustRun']) {
    const src = readFileSync(join(root, `src/arcade/games/${f}.ts`), 'utf8')
    assert.doesNotMatch(src, /coverArtClean/, `${f} has no text-free replacement cover`)
  }
})

test('the twelve signs of the Holo Studio showcase open BEX’s Zodiac artworks, in zodiac order', async () => {
  const { ZODIAC_SIGNS } = await import('../src/components/HoloShowcase.tsx')
  const listed = JSON.parse(readFileSync(join(root, 'src/holo/artworks.json'), 'utf8')) as { id: string; title: string; sign?: string; artist: string }[]
  assert.deepEqual(ZODIAC_SIGNS.map(([sign]) => sign), ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'])
  for (const [sign, , title] of ZODIAC_SIGNS) {
    const art = listed.find(a => a.id === `bex-v31-${sign}`)
    assert.ok(art, `the Studio has bex-v31-${sign}`)
    assert.equal(art.sign, sign); assert.equal(art.title, title); assert.equal(art.artist, 'BEX')
  }
  for (const id of ['cozmc-og', 'bex-v31-leo', 'nebula-warden']) assert.ok(listed.some(a => a.id === id), `the showcase's ${id} is in the Studio`)
  for (const f of ['leo-560', 'leo-320', 'cozmc-og-420', 'cozmc-og-240', 'nebula-warden-420', 'nebula-warden-240']) assert.ok(existsSync(join(root, `public/assets/holo-showcase/${f}.webp`)), f)
})
