/* The addresses of the Zodiac editions' pictures on IPFS (scripts/zodiac-cids.mjs): the one that is minted into an NFT must be that of its own picture, for good. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import pins from '../netlify/cozmling/zodiac-ipfs.json' with { type: 'json' }
import { cidOf, cidsOf, picture, wrongPins } from '../scripts/zodiac-cids.mjs'
import { SIGNS } from '../src/zodiac/purchase.mjs'

test('an address is worked out as IPFS itself does (compared with its own code, ipfs-unixfs-importer, for all twelve pictures in all eight ways, 31 Dec 2026)', () => {
  assert.equal(cidOf(Buffer.from('hello world'), { piece: 262144, raw: true, old: false }), 'bafkreifzjut3te2nhyekklss27nh3k72ysco7y32koao5eei66wof36n5e')
  assert.deepEqual(cidsOf(picture('aries')).slice(0, 3), ['bafybeig2s2u2haa7fcmmozo5uagwepdpg6b2jg74izkgxhvkiv3s4fgdly', 'bafybeibs255d5fz63jqh7wwmctdztrgqvsmilzmrci7f5d33uimwxz3eny', 'QmW8c317cD2WThi7M4sAGUrfhhKbnkFBACXELdzGijxwDc'])
  assert.equal(new Set(SIGNS.flatMap(sign => cidsOf(picture(sign)))).size, 12 * 7, 'no two pictures share one')
})
test('each address in zodiac-ipfs.json belongs to its picture, and a mix-up is noticed', () => {
  assert.deepEqual(Object.keys(pins), [...SIGNS]); assert.deepEqual(wrongPins(pins), {})
  const right = Object.fromEntries(SIGNS.map(sign => [sign, cidsOf(picture(sign))[0]]))
  assert.deepEqual(wrongPins(right), {}); assert.deepEqual(Object.keys(wrongPins({ ...right, leo: right.virgo, virgo: right.leo })), ['leo', 'virgo'])
  assert.deepEqual(Object.keys(wrongPins({ ...right, aries: `${right.aries.slice(0, -1)}a` })), ['aries']); assert.deepEqual(wrongPins({ ...right, aries: null }), {})
})
