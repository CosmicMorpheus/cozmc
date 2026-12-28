/** What the package says about kit/ against what kit/ is. Plain Node: it hashes the three renderer scripts
 *  (code, not artwork), takes kit/RETRY-PATCH.patch back out of a copy held in memory, and reads the two places
 *  that describe the kit (docs/SPEC.md and the sentence the browser suite writes into its RESULTS.md).
 *  It writes nothing.
 */
import nodeTest from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { CARD_ORIGINAL_SHA256, KIT_SHA256, KIT_STATEMENT, kitMatches } from '../browser/kit-statement.mjs'

// The renderer kit (kit/) is not in every checkout: the website repository leaves it out on purpose.
const HAS_KIT = fs.existsSync(new URL('../../kit/cozmc-card.js', import.meta.url))
const skipped = (name, ..._rest) => nodeTest(name, { skip: 'the renderer kit (kit/) is not in this checkout' }, () => {})
const test = HAS_KIT ? nodeTest : Object.assign(skipped, { before() {}, after() {}, beforeEach() {}, afterEach() {} })

const read = name => fs.readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8')
const sha256 = text => createHash('sha256').update(text).digest('hex')
const SHIPPED = '987e85b6bf07b7e04992ec3966579e29ed266be3fe48c1964515acd9f10df8a1'
const ORIGINAL = 'f8e3e8b883f623ca11795370c24a94d79bb58789a6a5293167e46bbea870f91a'

/** The hunks of a unified diff as { before, after } line lists (context lines in both). */
function hunks(patch) {
  const out = []
  for (const line of patch.split('\n')) {
    if (line.startsWith('@@')) out.push({ before: [], after: [] })
    else if (!out.length || line.startsWith('---') || line.startsWith('+++')) continue
    else if (line.startsWith('-')) out.at(-1).before.push(line.slice(1))
    else if (line.startsWith('+')) out.at(-1).after.push(line.slice(1))
    else if (line.startsWith(' ')) { out.at(-1).before.push(line.slice(1)); out.at(-1).after.push(line.slice(1)) }
  }
  return out
}

test('kit/cozmc-card.js is the supplied renderer plus one local repair: the patch taken back out gives the reviewed original', () => {
  const shipped = read('kit/cozmc-card.js')
  assert.equal(sha256(shipped), SHIPPED)
  let original = shipped
  const parts = hunks(read('kit/RETRY-PATCH.patch'))
  assert.equal(parts.length, 1)
  for (const { before, after } of parts) {
    const now = after.join('\n')
    assert.equal(original.split(now).length, 2, 'the patched lines occur exactly once')
    original = original.replace(now, () => before.join('\n'))
  }
  assert.equal(sha256(original), ORIGINAL)
  assert.notEqual(SHIPPED, ORIGINAL)
})

test('the repair is four .catch handlers and nothing else', () => {
  const [{ before, after }] = hunks(read('kit/RETRY-PATCH.patch'))
  assert.equal(before.length, after.length)
  const changed = after.map((line, index) => [before[index], line]).filter(([was, is]) => was !== is)
  assert.equal(changed.length, 4)
  const handler = /\.catch\(error=>\{(frame|logo|sample|sky)=null;throw error\}\)/g
  assert.deepEqual(changed.map(([, is]) => is.match(handler)?.length), [1, 1, 1, 1])
  for (const [was, is] of changed) assert.equal(is.replace(handler, ''), was)
  assert.equal(read('kit/cozmc-card.js').match(handler).length, 4)
})

test('the three kit scripts are the files the statement names', () => {
  const measured = Object.fromEntries(Object.keys(KIT_SHA256).map(name => [name, sha256(fs.readFileSync(new URL(`../../kit/${name}`, import.meta.url)))]))
  assert.deepEqual(measured, { ...KIT_SHA256 })
  assert.equal(kitMatches(measured), true)
  assert.equal(kitMatches({ ...measured, 'galaxy.js': ORIGINAL }), false)
  assert.equal(KIT_SHA256['cozmc-card.js'], SHIPPED)
  assert.equal(CARD_ORIGINAL_SHA256, ORIGINAL)
})

/** What every description of the kit has to say, and the two claims it must not make. */
function saysExactlyThat(text, where) {
  for (const needed of ['supplied renderer plus one local repair', 'four', '.catch', SHIPPED, ORIGINAL, 'RETRY-PATCH.patch', 'reverses it',
    'galaxy.js', 'nebula.js', 'byte-identical to the supplied ones']) assert.ok(text.includes(needed), `${where}: ${needed}`)
  assert.doesNotMatch(text, /byte-for-byte/, where)
  assert.doesNotMatch(text, /the supplied kit renderer/, where)
}

test('docs/SPEC.md and the browser suite\'s results text describe the kit as it is', () => {
  const spec = read('docs/SPEC.md')
  const start = spec.split('\n').findIndex(line => line.startsWith('kit/ '))
  assert.ok(start > 0, 'the layout block has a kit/ entry')
  // The entry and its continuation lines (indented), up to the next entry of the layout block.
  const lines = spec.split('\n')
  let end = start + 1
  while (/^\s{10,}\S/.test(lines[end])) end++
  saysExactlyThat(lines.slice(start, end).join(' ').replace(/\s+/g, ' '), 'docs/SPEC.md')

  saysExactlyThat(KIT_STATEMENT, 'kit-statement.mjs')
  const runAll = read('tests/browser/run-all.mjs')
  assert.match(runAll, /\$\{KIT_STATEMENT\}/, 'RESULTS.md carries the statement')
  assert.doesNotMatch(runAll, /the supplied kit renderer|no file of the prepared output or the kit is edited/)
})
