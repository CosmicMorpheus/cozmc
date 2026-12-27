import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ArcadeGame } from '../src/arcade/types'
import type { ScoreTx } from '../src/lib/chain'
import { gameBoard, projectRank } from '../src/lib/boards'

const game = { id: 'nightshift-salvage', maxScore: 1850, maxPerSecond: 50 } as ArcadeGame
const post = (player: string, score: number, time: number, day = 7): ScoreTx => ({
  game: game.id, player, score, time, day, txid: player + time, ms: 70_000, round: time, legacy: false,
})

test('a fourth equal score projects fourth on the Daily board, behind all earlier ties', () => {
  const board = gameBoard(game, [
    post('A', 1800, 1), post('B', 1800, 2), post('C', 1800, 3),
    post('B', 1800, 4), post('D', 1850, 5, 6), post('E', 1851, 6),
  ], 7)
  assert.deepEqual(projectRank(board, 1800, 'me'), { rank: 4 })
  assert.deepEqual(projectRank(board, 1800, null), { rank: 4 })
  assert.deepEqual(projectRank(board, 1801, 'me'), { rank: 1 })
  assert.deepEqual(projectRank([], 100, 'me'), { rank: 1 })
})

test('a repeat or lower score keeps the existing best and its original tie position', () => {
  const board = gameBoard(game, [post('A', 1800, 1), post('me', 1800, 2), post('C', 1800, 3)])
  for (const score of [1800, 1750]) {
    assert.deepEqual(projectRank(board, score, 'me'), { rank: 2, best: board[1] })
  }
})

test('a better run replaces the old wallet row and follows any ties at its new score', () => {
  const board = gameBoard(game, [post('A', 1801, 1), post('B', 1800, 2), post('me', 1700, 3)])
  assert.deepEqual(projectRank(board, 1800, 'me'), { rank: 3 })
  assert.deepEqual(projectRank(board, 1801, 'me'), { rank: 2 })
  assert.deepEqual(projectRank(board, 1802, 'me'), { rank: 1 })
})

test('refresh uses the indexed position, including posts that arrived after the preview', () => {
  const rows = [post('A', 1800, 1), post('me', 1700, 2)]
  assert.deepEqual(projectRank(gameBoard(game, rows), 1800, 'me'), { rank: 2 })
  rows.push(post('Z', 1800, 3), post('B', 1800, 3), post('me', 1800, 3))
  const refreshed = gameBoard(game, rows)
  const indexed = projectRank(refreshed, 1800, 'me')
  assert.deepEqual(refreshed.map(r => r.player), ['A', 'B', 'Z', 'me'])
  assert.equal(indexed.rank, 4)
  assert.equal(indexed.best?.txid, 'me3')
  assert.equal(indexed.best?.runs, 2)
})
