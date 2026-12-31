/* How the site's functions ask the public node (netlify/cozmling/public-node.mjs): with patience when it says "too much at once", and under a name of their own. */
import assert from 'node:assert/strict'
import test from 'node:test'
import algosdk from 'algosdk'
import { TESTNET } from '../netlify/cozmling/mint.mjs'
import { askPatiently, publicNode } from '../netlify/cozmling/public-node.mjs'

type Asked = { method: string; path: string; name: string | null; key: string | null; type: string | null; body: string }
/** The answers that come, one after the other (the last one again and again), and what was asked. */
async function answers(all: (Response | Error)[], run: (asked: Asked[]) => Promise<void>) {
  const real = globalThis.fetch, asked: Asked[] = []; let n = 0
  globalThis.fetch = (async (input: any, init: any = {}) => {
    const url = new URL(String(input)), headers = new Headers(init.headers); asked.push({ method: init.method ?? 'GET', path: url.host + url.pathname + url.search, name: headers.get('user-agent'), key: headers.get('x-api-key'), type: headers.get('content-type'), body: init.body ? Buffer.from(init.body).toString('hex') : '' })
    const answer = all[Math.min(n++, all.length - 1)]; if (answer instanceof Error) throw answer
    return answer.clone()
  }) as any
  try { await run(asked) } finally { globalThis.fetch = real }
}
const json = (body: object, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers }), busy = () => json({ message: 'too many requests' }, 429)
const PARAMS = json({ 'consensus-version': 'v42', fee: 0, 'genesis-hash': 'SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=', 'genesis-id': 'testnet-v1.0', 'last-round': 77, 'min-fee': 1000 })

test('“too much at once” is asked again after a moment, and the answer is the usual one', async () => {
  const { algod, indexer } = publicNode(TESTNET)
  await answers([busy(), busy(), PARAMS], async asked => {
    const began = Date.now(), params = await algod.getTransactionParams().do(), took = Date.now() - began
    assert.equal(Number(params.firstValid), 77); assert.deepEqual(asked.map(a => `${a.method} ${a.path}`), Array(3).fill('GET testnet-api.algonode.cloud/v2/transactions/params')); assert.ok(took >= 550 && took < 1600, `${took} ms`)
    assert.ok(asked.every(a => a.name && !/node\b|cozmc/i.test(a.name)), 'under a name that isn’t everybody’s, and names nobody')
  })
  // the questions are put as the library puts them
  await answers([json({ 'current-round': 5, transactions: [] })], async asked => { await indexer.searchForTransactions().txid('A'.repeat(52)).do(); assert.equal(asked[0].path, `testnet-idx.algonode.cloud/v2/transactions?txid=${'A'.repeat(52)}`) })
  await answers([json({ address: 'x', amount: 1 })], async asked => { await algod.accountInformation(algosdk.generateAccount().addr).exclude('all').do().catch(() => {}); assert.match(asked[0].path, /^testnet-api\.algonode\.cloud\/v2\/accounts\/[A-Z2-7]{58}\?exclude=all$/) })
})

test('what is refused for ever is said after four tries; the day’s quota and everything else at once, with the node’s own words', async () => {
  const { algod } = publicNode(TESTNET), fails = async (all: (Response | Error)[], tries: number, status: number | undefined, words: RegExp) => answers(all, async asked => {
    const error: any = await algod.status().do().then(() => null, e => e); assert.ok(error); assert.equal(error.status, status); assert.equal(error.response?.status, status); assert.match(error.message, words); assert.equal(asked.length, tries)
  })
  await fails([busy()], 4, 429, /too many requests/); await fails([json({ message: 'Daily free API quota exceeded' }, 403)], 1, 403, /Daily free API quota exceeded/)
  await fails([json({ message: 'not there' }, 404)], 1, 404, /not there/); await fails([new Response('<html>', { status: 502 })], 1, 502, /502/); await fails([new TypeError('fetch failed')], 1, undefined, /fetch failed/)
})

test('a transaction is sent again only if it wasn’t looked at, and it is the very same one', async () => {
  const { algod } = publicNode(TESTNET), signed = new Uint8Array([1, 2, 3, 250])
  await answers([busy(), json({ txId: 'T' })], async asked => { await algod.sendRawTransaction(signed).do(); assert.deepEqual(asked.map(a => [a.method, a.path, a.type, a.body]), Array(2).fill(['POST', 'testnet-api.algonode.cloud/v2/transactions', 'application/x-binary', '010203fa'])) })
  await answers([json({ message: 'TransactionPool.Remember: overspend' }, 400)], async asked => { await assert.rejects(algod.sendRawTransaction(signed).do(), /overspend/); assert.equal(asked.length, 1) })
})

test('a limit of time holds for all tries together', async () => {
  await answers([busy()], async asked => { await assert.rejects(askPatiently('https://node.test/', { signal: AbortSignal.timeout(250) }), /timeout|aborted/i); assert.ok(asked.length < 4) })
})

test('the key of a plan of one’s own goes to the service only, and only if there is one', async () => {
  const { algod } = publicNode(TESTNET), was = process.env.COZMC_NODELY_TOKEN, ask = async (url?: string) => { let got: Asked[] = []; await answers([PARAMS], async asked => { if (url) await askPatiently(url); else await algod.getTransactionParams().do(); got = asked }); return got[0].key }
  try {
    delete process.env.COZMC_NODELY_TOKEN; assert.equal(await ask(), null); process.env.COZMC_NODELY_TOKEN = ' '; assert.equal(await ask(), null)
    process.env.COZMC_NODELY_TOKEN = ' the-key\n'; assert.equal(await ask(), 'the-key'); assert.equal(await ask('https://mainnet-api.4160.nodely.dev/v2/status'), 'the-key')
    for (const other of ['https://hook.test/x', 'https://algonode.cloud.evil.test/', 'https://notnodely.dev/']) assert.equal(await ask(other), null, other)
  } finally { if (was === undefined) delete process.env.COZMC_NODELY_TOKEN; else process.env.COZMC_NODELY_TOKEN = was }
})
