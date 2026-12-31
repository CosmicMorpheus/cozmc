// Made-up chain data in the shapes of the real answers (Algorand's node and indexer, the name service, Pact's farms), for browser tests of whole pages.
// makeData() makes it, chain() answers every outside address of a browser context with it (and lets a test change or fail any part), withWallet()
// connects a wallet as a returning visitor has it saved. Nothing goes outside.
import { createHash } from 'node:crypto'
import algosdk from 'algosdk'
export const ASA = 3739851986, LP = 3744648328, BONFIRE = 'BNFIREKGRXEHCFOEQLTX3PU5SUCMRKDU7WHNBGZA4SXPW42OAHZBP7BPHY'
export const PAYER = 'KVKJDMESHWEVEVG2YWIL3DGP7KRKFR2FML4RFRSHYDJ5CE62PV4KOEFZYY'
const addrOf = n => algosdk.encodeAddress(new Uint8Array(createHash('sha256').update('player' + n).digest()))
export const VAULT = algosdk.getApplicationAddress(3656084807).toString()
export const people = (n) => Array.from({ length: n }, (_, i) => addrOf(i))
const b64 = s => Buffer.from(s).toString('base64')
const u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b }
const gs = (key, v) => ({ key: b64(key), value: typeof v === 'number' ? { type: 2, uint: v, bytes: '' } : { type: 1, bytes: b64(v), uint: 0 } })
export function makeData({ holders = 120, scores = 400, now = Date.now(), games = ['moon-bounce', 'brick-by-brick', 'moonshot', 'stardust-run', 'reapers-relics', 'nightshift-salvage', 'cosmic-pool'] } = {}) {
  const who = people(holders), last = 69_000_000, t0 = Math.floor(now / 1000)
  const at = i => t0 - 60 * (i + 1) * 47
  const roundAt = t => last - Math.floor((t0 - t) / 2.8)
  const scoreTxns = [], burnTxns = []
  for (let i = 0; i < scores; i++) {
    const t = at(i), game = games[i % games.length], player = who[(i * 7) % Math.min(40, who.length)], group = b64('group' + i)
    const daily = i % 2 === 0 ? { day: Math.floor(t / 86400) } : {}
    scoreTxns.push({ id: 'SCORE' + String(i).padStart(47, 'A'), sender: player, group, note: b64('cozmc:arcade:v1:' + JSON.stringify({ g: game, s: 500 + (i * 37) % 4000, d: 180000, ...daily })), 'confirmed-round': roundAt(t), 'round-time': t, 'tx-type': 'pay', 'payment-transaction': { receiver: VAULT, amount: 100000, 'close-amount': 0 } })
    burnTxns.push({ id: 'BURN' + String(i).padStart(48, 'A'), sender: player, group, note: b64('cozmc:burn:v1:'), 'confirmed-round': roundAt(t), 'round-time': t, 'tx-type': 'axfer', 'asset-transfer-transaction': { receiver: BONFIRE, amount: 4_321_000_000 + i, 'asset-id': ASA, 'close-amount': 0 } })
  }
  for (let i = 0; i < 25; i++) { const t = at(i * 5) + 5; burnTxns.push({ id: 'WISH' + String(i).padStart(48, 'A'), sender: who[i % who.length], note: b64('cozmc:burn:v1:' + (i % 3 ? 'May the arcade never go dark ✨ ' + i : '')), 'confirmed-round': roundAt(t), 'round-time': t, 'tx-type': 'axfer', 'asset-transfer-transaction': { receiver: BONFIRE, amount: (i + 1) * 1_000_000_000, 'asset-id': ASA, 'close-amount': 0 } }) }
  const tickets = who.slice(0, 5).map((a, i) => ({ id: 'TICKET' + String(i).padStart(46, 'A'), sender: a, note: b64('cozmc:ticket:v1:{"w":2}'), 'confirmed-round': 66_300_000 + i, 'round-time': Date.UTC(2026, 9, 28) / 1000, 'tx-type': 'pay', 'payment-transaction': { receiver: a, amount: 0 } }))
  const payouts = Array.from({ length: 20 }, (_, i) => { const day = Math.floor(now / 864e5) - 2 - Math.floor(i / 3); return { id: 'PAYOUT' + String(i).padStart(46, 'A'), sender: PAYER, note: b64('cozmc:daily-prize:v1:' + JSON.stringify({ d: day, r: (i % 3) + 1, g: 'moonshot' })), 'confirmed-round': last - i, 'round-time': t0 - i * 9000, 'tx-type': 'axfer', 'asset-transfer-transaction': { receiver: who[i % 9], amount: [5e9, 3e9, 1e9][i % 3], 'asset-id': ASA } } })
  const balances = who.map((a, i) => ({ address: a, amount: Math.round(9e13 / (i + 2) ** 1.4), deleted: false, 'is-frozen': false, 'opted-in-at-round': last - i * 40_000 }))
  balances.push({ address: BONFIRE, amount: 13_450_000_123_456, deleted: false, 'is-frozen': false, 'opted-in-at-round': 66_100_000 }, { address: VAULT, amount: 60_000_000_000_000, deleted: false, 'is-frozen': false, 'opted-in-at-round': 66_050_000 })
  const farm = id => who.slice(0, 12).map((a, i) => ({ address: a, amount: 1e6, 'apps-local-state': [{ id, 'key-value': [{ key: b64('user_input_balances'), value: { type: 1, uint: 0, bytes: Buffer.concat([Buffer.from([0, 1]), u64((i + 1) * 1e9)]).toString('base64') } }] }] }))
  return {
    status: { 'last-round': last, 'last-version': 'v42' },
    params: { 'consensus-version': 'v42', fee: 0, 'genesis-hash': 'wGHE2Pwdvd7S12BL5FaOP20EGYesN73ktiC1qzkkit8=', 'genesis-id': 'mainnet-v1.0', 'last-round': last, 'min-fee': 1000 },
    asset: { index: ASA, params: { clawback: undefined, creator: 'JM2AUDGBHZYIIN5MFP4VPKKAGJH27PWI3XXITX4UAHSQQ5ZL7BAGD72YOQ', decimals: 6, manager: 'JM2AUDGBHZYIIN5MFP4VPKKAGJH27PWI3XXITX4UAHSQQ5ZL7BAGD72YOQ', name: 'COZMC: Community & Philosophy', 'unit-name': 'COZMC', total: 1_000_000_000_000_000 } },
    holding: a => { const b = balances.find(x => x.address === a); return b ? { 'asset-holding': { amount: b.amount, 'asset-id': ASA, 'is-frozen': false }, round: last } : null },
    account: a => ({ address: a, amount: 5_000_000, 'min-balance': 300_000 }),
    app: id => ({ id, params: { 'global-state': id === 3744648325 ? [gs('reserve_a', 5e11), gs('reserve_b', 6e13), gs('issued_lp', 4e12)] : [gs('decay_index', 1e12)] } }),
    balances: { 'current-round': last, balances }, lp: { 'current-round': last, balances: who.slice(0, 9).map((a, i) => ({ address: a, amount: (i + 1) * 1e10, deleted: false, 'is-frozen': false })) },
    farmAccounts: id => ({ 'current-round': last, accounts: farm(id) }),
    scores: { 'current-round': last, transactions: scoreTxns }, burns: { 'current-round': last, transactions: burnTxns.sort((a, b) => b['confirmed-round'] - a['confirmed-round']) },
    tickets: { 'current-round': last, transactions: tickets }, prizes: { 'current-round': last, transactions: [] }, pets: { 'current-round': last, transactions: [] }, payouts: { 'current-round': last, transactions: payouts },
    farms: { data: [
      { farmId: '3805846339', name: 'COZMC', status: 'live', aprFraction: 0.42, tvlUsd: 1234.5, state: { inputAssets: [ASA] }, outputs: [{ symbol: 'POW', assetId: 1 }] },
      { farmId: '3745441549', name: 'ALGO / COZMC', status: 'ended', aprFraction: 0, tvlUsd: 0, state: { inputAssets: [LP] }, outputs: [{ symbol: 'COZMC', assetId: ASA }] }] },
    nfd: list => Object.fromEntries(list.filter((_, i) => i % 3 === 0).map((a, i) => [a, { name: `player${i}.algo`, state: 'owned' }])),
    block: r => ({ block: { rnd: r, ts: t0 - Math.floor((last - r) * 2.8), seed: b64('seed' + r) } }),
  }
}
/** Which part of the data an address asks for. */
export function partOf(url) {
  const p = url.pathname, q = url.searchParams
  if (url.host === 'mainnet-api.algonode.cloud') {
    if (p === '/v2/status') return ['status']
    if (p === '/v2/transactions/params') return ['params']
    if (/^\/v2\/assets\/\d+$/.test(p)) return ['asset']
    if (/^\/v2\/accounts\/[A-Z2-7]{58}\/assets\/\d+$/.test(p)) return ['holding', p.split('/')[3]]
    if (/^\/v2\/accounts\/[A-Z2-7]{58}$/.test(p)) return ['account', p.split('/')[3]]
    if (/^\/v2\/applications\/\d+$/.test(p)) return ['app', +p.split('/')[3]]
    if (/^\/v2\/blocks\/\d+$/.test(p)) return ['block', +p.split('/')[3]]
  }
  if (url.host === 'mainnet-idx.algonode.cloud') {
    if (p === `/v2/assets/${ASA}/balances`) return ['balances']
    if (p === `/v2/assets/${LP}/balances`) return ['lp']
    if (p === '/v2/accounts') return ['farmAccounts', +q.get('application-id')]
    if (/^\/v2\/accounts\/[A-Z2-7]{58}\/transactions$/.test(p)) return ['payouts']
    if (p === '/v2/transactions') {
      if (q.get('address') === BONFIRE) return ['burns']
      const note = Buffer.from(q.get('note-prefix') ?? '', 'base64').toString()
      return [{ 'cozmc:arcade:v1:': 'scores', 'cozmc:ticket:v1:': 'tickets', 'cozmc:prize:v1:': 'prizes', 'cozmc:pet:v1:': 'pets' }[note] ?? 'unknown:' + note]
    }
  }
  if (url.host === 'pact.fi') return ['farms']
  if (url.host === 'api.nf.domains') return ['nfd', q.getAll('address')]
  return null
}
const HEAD = { 'access-control-allow-origin': '*' }
/** Answers every outside request from `data`; `change(part, body, arg)` may return another body, or {raw,status,type}, or 'abort'. */
export async function chain(ctx, site, data, change = () => undefined, seen = {}) {
  await ctx.route(u => u.origin !== site, async route => {
    const url = new URL(route.request().url()), hit = partOf(url)
    if (!hit) return route.abort()
    const [part, arg] = hit; seen[part] = (seen[part] ?? 0) + 1
    let body = typeof data[part] === 'function' ? data[part](arg) : data[part]
    const other = await change(part, body, arg, url)
    if (other === 'abort') return route.abort()
    if (other && other.raw !== undefined) return route.fulfill({ status: other.status ?? 200, contentType: other.type ?? 'text/html', body: other.raw, headers: HEAD })
    if (other !== undefined) body = other
    if (body === null || body === undefined) return route.fulfill({ status: 404, json: { message: 'not found' }, headers: HEAD })
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body), headers: HEAD })
  })
  return seen
}
/** A connected (Lute) wallet, as a returning visitor has it saved. */
export const wallet = address => ({ wallets: { lute: { accounts: [{ name: 'Lute Account 1', address }], activeAccount: { name: 'Lute Account 1', address } } }, activeWallet: 'lute', activeNetwork: 'mainnet', customNetworkConfigs: {} })
export const withWallet = (ctx, address) => ctx.addInitScript(s => { try { if (!localStorage.getItem('@txnlab/use-wallet:v5')) localStorage.setItem('@txnlab/use-wallet:v5', s) } catch { /* */ } }, JSON.stringify(wallet(address)))
