/* The hand-over of browser progress from cozmc.us to cozmc.live (netlify/move/transfer.mjs). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LIFETIME_MS, MAX_BYTES, transferHandler, validBundle } from '../netlify/move/transfer.mjs'
import { FORMER_SITE_URLS, SITE_URL } from '../src/config'

const OLD = 'https://cozmc.us', NEW = 'https://cozmc.live'
const bundle = { version: 1, local: { 'cozmc-profile-v1': '{"best":{"adrift":3}}' }, idb: { companions: [{ companionId: 'c1' }], sources: [], events: [], meta: [['k', 1]] } }

function setup(now = () => 1_800_000_000_000) {
  const map = new Map<string, string>()
  const store = { get: async (k: string) => map.get(k) ?? null, set: async (k: string, v: string) => void map.set(k, v), delete: async (k: string) => void map.delete(k), keys: async () => [...map.keys()] }
  let clock = now()
  const handle = transferHandler({ store, siteOrigin: NEW, formerOrigins: [OLD, 'https://www.cozmc.us'], now: () => clock })
  const call = (origin: string, body: unknown, from = origin) => handle(new Request(`${from}/api/save-transfer`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }))
  return { map, call, tick: (ms: number) => { clock += ms } }
}

test('a bundle goes from cozmc.us to cozmc.live once, and only a hash of the code is stored', async () => {
  const { map, call } = setup()
  const put = await call(OLD, { action: 'deposit', bundle })
  assert.equal(put.status, 200)
  const { token } = await put.json()
  assert.match(token, /^\d{13}\.[\w-]{32}$/)
  assert.equal(map.size, 1)
  assert.ok(![...map.keys()][0].includes(token.split('.')[1]), 'the secret is not the stored key')
  const take = await call(NEW, { action: 'collect', token })
  assert.equal(take.status, 200)
  assert.deepEqual((await take.json()).bundle, bundle)
  assert.equal(map.size, 0, 'deleted as it is handed out')
  assert.equal((await call(NEW, { action: 'collect', token })).status, 404, 'a code works once')
})

test('only a former address deposits, and only the new address collects', async () => {
  const { call } = setup()
  assert.equal((await call(NEW, { action: 'deposit', bundle })).status, 403)
  assert.equal((await call('https://evil.example', { action: 'deposit', bundle })).status, 403)
  assert.equal((await call(OLD, { action: 'deposit', bundle }, NEW)).status, 403, 'the Origin must be the address the request went to')
  assert.equal((await call('https://www.cozmc.us', { action: 'deposit', bundle })).status, 200)
  const { token } = await (await call(OLD, { action: 'deposit', bundle })).json()
  assert.equal((await call(OLD, { action: 'collect', token })).status, 403)
  assert.equal((await call('https://evil.example', { action: 'collect', token })).status, 403)
  assert.equal((await call(NEW, { action: 'collect', token })).status, 200)
})

test('codes expire, are tidied away, and bad input is refused', async () => {
  const { map, call, tick } = setup()
  const { token } = await (await call(OLD, { action: 'deposit', bundle })).json()
  tick(LIFETIME_MS + 1)
  assert.equal((await call(NEW, { action: 'collect', token })).status, 410)
  await call(OLD, { action: 'deposit', bundle })
  tick(LIFETIME_MS + 1)
  await call(OLD, { action: 'deposit', bundle })
  assert.equal(map.size, 1, 'an expired, uncollected bundle is removed by the next deposit')
  assert.equal((await call(NEW, { action: 'collect', token: 'nope' })).status, 404)
  assert.equal((await call(OLD, { action: 'deposit', bundle: { ...bundle, local: { 'other-site': 'x' } } })).status, 400, 'only the site\'s own keys')
  assert.equal((await call(OLD, { action: 'deposit', bundle: { version: 2 } })).status, 400)
  assert.equal((await call(OLD, '{')).status, 400)
  assert.equal((await call(OLD, { action: 'deposit', bundle: { ...bundle, local: { cozmc: 'x'.repeat(MAX_BYTES) } } })).status, 413)
})

test('bundle shape', () => {
  assert.ok(validBundle(bundle))
  assert.ok(validBundle({ version: 1, local: {}, idb: null }))
  assert.ok(!validBundle({ version: 1, local: { cozmc: 1 }, idb: null }))
  assert.ok(!validBundle({ version: 1, local: {}, idb: { companions: [1], sources: [], events: [], meta: [] } }))
})

test('until SITE_URL is cozmc.live there is no former address: nothing is handed over', () => {
  if (SITE_URL === 'https://cozmc.us') assert.deepEqual(FORMER_SITE_URLS, ['https://www.cozmc.us'])
  else assert.deepEqual(FORMER_SITE_URLS, ['https://cozmc.us', 'https://www.cozmc.us'])
})
