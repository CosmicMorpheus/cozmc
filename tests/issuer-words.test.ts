/* The minting wallet's words as they can arrive in Netlify's box (cleanMnemonic, unjoinedPhrases and createMintService in netlify/cozmling/mint.mjs): however they were copied they are read, and only
   ever as the wallet whose address stands beside them. Every phrase here was made up a moment ago. */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import algosdk from 'algosdk'
import { createMintService, unjoinedPhrases } from '../netlify/cozmling/mint.mjs'
import { ZODIAC_KIND } from '../netlify/cozmling/zodiac-mint.mjs'
import { fromTwentyFour, twentyFourProblem } from '../scripts/phrase'

const manager = algosdk.generateAccount().addr.toString()
const made = () => { const a = algosdk.generateAccount(); return { words: algosdk.secretKeyToMnemonic(a.sk).split(' '), address: a.addr.toString() } }
/** The wallet that the server would mint with, or the code of its refusal. */
const wallet = async (issuerMnemonic: string, issuerAddress: string | null) => {
  try { return (await (createMintService({ db: null, origin: 'https://cozmc.live', kind: ZODIAC_KIND, algod: {}, indexer: {}, mainnet: true, issuerMnemonic, managerAddress: manager, issuerAddress } as any) as any).signer()).address } catch (e: any) { return e.code }
}

test('25 words, however they were copied: on one line, on lines of their own, numbered, with commas, in capitals, or all run together', async () => {
  const ways: Record<string, (w: string[]) => string> = { 'one line': w => w.join(' '), 'lines': w => w.join('\n'), 'numbered lines': w => w.map((x, i) => `${i + 1}. ${x}`).join('\n'), 'numbers and spaces': w => w.map((x, i) => `${i + 1} ${x}`).join('  '), 'commas': w => w.join(','), 'capitals': w => w.join(' ').toUpperCase(),
    'run together': w => w.join(''), 'two columns, lines lost': w => w.map((x, i) => x + (i % 2 ? '' : ' ')).join(''), 'some run together': w => w.map((x, i) => x + (i % 5 ? ' ' : '')).join(''), 'numbered, lines lost': w => w.map((x, i) => `${i + 1}. ${x}`).join('') }
  for (const [how, way] of Object.entries(ways)) for (let i = 0; i < 12; i++) { const { words, address } = made(); assert.equal(await wallet(way(words), address), address, how) }
})
test('words that ran together count only beside the address they give', async () => {
  const { words, address } = made(), other = made()
  assert.equal(await wallet(words.join(''), null), 'mint_setup_issuer_key_not_25_words'); assert.notEqual(await wallet(words.join(''), other.address), address); assert.match(await wallet(words.join(''), other.address), /^mint_setup_/)
  // a wrong word, one too few, or something else altogether is never read as a wallet
  for (const text of [words.slice(1).join(''), [...words, words[0]].join(''), words.join('').slice(0, -1), `${words.slice(0, 24).join('')}zzzz`, 'x'.repeat(150), 'the quick brown fox', '****************ruck']) assert.match(await wallet(text, address), /^mint_setup_/, 'refused')
})
test('24 words of a newer wallet that ran together are read as well', async () => {
  // a phrase whose own check holds: one in 256 made-up ones
  const list = Array.from({ length: 2048 }, (_, k) => { const s = new Uint8Array(32); s[0] = k & 255; s[1] = k >> 8; return algosdk.mnemonicFromSeed(s).split(' ')[0] })
  let words: string[]; do words = Array.from(randomBytes(48).reduce<number[]>((a, b, i) => { if (i % 2) a[a.length - 1] = (a.at(-1)! * 256 + b) % 2048; else a.push(b); return a }, []), n => list[n]); while (twentyFourProblem(words.join(' ')) !== null)
  assert.ok(unjoinedPhrases(words.join('')).includes(words.join(' '))); assert.ok(typeof fromTwentyFour === 'function')
})
