import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NEW_GAMES } from '../src/components/NewGameBanner'
import { GAMES } from '../src/arcade/games'
import { DAILY_PRIZES } from '../src/config'

const root = join(import.meta.dirname, '..')
const dayOf = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000)

/** A WebP file's width and height, from its header. */
function webpSize(file: Buffer) {
  const kind = file.toString('ascii', 12, 16)
  if (kind === 'VP8X') return { width: 1 + file.readUIntLE(24, 3), height: 1 + file.readUIntLE(27, 3) }
  if (kind === 'VP8L') { const bits = file.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 } }
  return { width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff }
}

const prizeGames = NEW_GAMES.filter(g => g.prize)

test('each banner is a different game, and a prize game names a real cabinet, with its own title and cover', () => {
  assert.equal(new Set(NEW_GAMES.map(g => g.id)).size, NEW_GAMES.length)
  for (const g of prizeGames) {
    const game = GAMES.find(x => x.id === g.id)
    assert.ok(game, `${g.id} is in the arcade`)
    assert.equal(g.title, game.title)
    assert.equal(g.subtitle, game.subtitle)
    assert.equal(g.art, game.coverArt)
    assert.equal(g.href, `#/arcade/${g.id}`)
  }
})

test('a banner outside the prizes says so instead, and links to its own page', () => {
  for (const g of NEW_GAMES.filter(x => !x.prize)) {
    assert.ok(g.note, `${g.id} has a note in place of the prize line`)
    assert.ok(g.href.startsWith(`#/arcade/${g.id}`))
    assert.ok(!DAILY_PRIZES.rotationUpdates.some(u => u.rotation.includes(g.id)) && !DAILY_PRIZES.rotation.includes(g.id), `${g.id} is not a prize game`)
  }
})

test('each banner declares its cover at the file’s real size, so the page keeps its space before the picture loads', () => {
  for (const g of NEW_GAMES) {
    const size = webpSize(readFileSync(join(root, 'public', g.art)))
    assert.deepEqual({ width: g.artWidth, height: g.artHeight }, size, g.id)
    assert.equal(size.width * 3, size.height * 4, `${g.id}: a 4:3 cover, which a phone shows whole`)
  }
})

test('a prize game’s banner runs past its first prize day and then takes itself down', () => {
  for (const g of prizeGames) {
    const update = DAILY_PRIZES.rotationUpdates.find(u => u.rotation.includes(g.id))
    assert.ok(update, `${g.id} is in a dated prize rotation`)
    const until = Date.parse(g.until)
    assert.ok(Number.isFinite(until), 'until is a date')
    const days = until / 86_400_000 - dayOf(update.start)
    assert.ok(days >= 1 && days <= 30, `${g.id}: the banner ends ${days} days after the first prize day`)
  }
})

test('every banner takes itself down within a few weeks', () => {
  for (const g of NEW_GAMES) {
    const until = Date.parse(g.until)
    assert.ok(Number.isFinite(until) && until <= Date.parse('2027-02-01T00:00:00Z'), `${g.id} ends by February 2027`)
  }
})
