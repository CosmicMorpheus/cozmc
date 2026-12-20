import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NEW_GAME } from '../src/components/NewGameBanner'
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

test('the Home banner names a real cabinet, with its own title and cover', () => {
  const game = GAMES.find(g => g.id === NEW_GAME.id)
  assert.ok(game, `${NEW_GAME.id} is in the arcade`)
  assert.equal(NEW_GAME.title, game.title)
  assert.equal(NEW_GAME.subtitle, game.subtitle)
  assert.equal(NEW_GAME.art, game.coverArt)
})

test('the banner declares its cover at the file’s real size, so the page keeps its space before the picture loads', () => {
  const size = webpSize(readFileSync(join(root, 'public', NEW_GAME.art)))
  assert.deepEqual({ width: NEW_GAME.artWidth, height: NEW_GAME.artHeight }, size)
  assert.equal(size.width * 3, size.height * 4, 'a 4:3 cover, which a phone shows whole')
})

test('the banner runs past the game’s first prize day and then takes itself down', () => {
  const update = DAILY_PRIZES.rotationUpdates.find(u => u.rotation.includes(NEW_GAME.id))
  assert.ok(update, 'the game is in a dated prize rotation')
  const until = Date.parse(NEW_GAME.until)
  assert.ok(Number.isFinite(until), 'until is a date')
  const days = until / 86_400_000 - dayOf(update.start)
  assert.ok(days >= 1 && days <= 30, `the banner ends ${days} days after the first prize day`)
})
