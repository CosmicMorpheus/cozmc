/* Play Slingshot on your own computer, with pretend COZMC.

     docker compose -f contracts/slingshot/localnet/docker-compose.yml up --detach --wait
     npm run slingshot:local          (leave it running)
     npm run dev                      (in another terminal, then open http://localhost:5173/#/arcade/slingshot)

   It sets up a house exactly like the real one (25M bankroll, the same limits) on the throwaway local
   network, gives a test player 2M COZMC, tells the site where it all is (.env.development.local), and
   then stands in for the rest of Algorand: a new block every 2.8 seconds, a beacon value two blocks
   after every eighth block, and the keeper. Connect with "Local test wallet" on the site.

   Options:  --fresh       start over with a new house
             --rig=win     every launch escapes (or --rig=lose); the default is honest random values
             --block=1000  milliseconds per block (default 2800, like MainNet)
             --no-keeper   don't run the keeper (to see what an abandoned launch does)
   While it runs, a file contracts/slingshot/localnet/.rig containing win, lose or random changes the rigging. */
import algosdk from 'algosdk'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { BEACON_PERIOD, listOpenBets, readHouse, wins, type SlingshotNet } from '../../src/slingshot/core'
import { sweep } from '../../src/slingshot/keeper'
import { Chain, MockBeacon, WHOLE, deployHouse, localAlgod, localDispenser, valueWhere } from './lib'

const STATE = 'contracts/slingshot/localnet/.state.json', RIG = 'contracts/slingshot/localnet/.rig', ENV = '.env.development.local'
const arg = (name: string) => process.argv.find(a => a === `--${name}` || a.startsWith(`--${name}=`))?.split('=')[1] ?? (process.argv.includes(`--${name}`) ? '' : undefined)
const blockMs = Number(arg('block') ?? 2800)

interface State { net: SlingshotNet; mnemonics: Record<'mark' | 'player' | 'oracle' | 'keeper' | 'clock' | 'bonfire', string> }
const algod = localAlgod(), chain = new Chain(algod)

async function setUp(): Promise<State> {
  const names = ['mark', 'player', 'oracle', 'keeper', 'clock', 'bonfire'] as const
  const accounts = Object.fromEntries(names.map(n => [n, algosdk.generateAccount()])) as Record<(typeof names)[number], algosdk.Account>
  const A = (n: (typeof names)[number]) => accounts[n].addr.toString()
  const bank = await localDispenser()
  chain.know(bank, ...Object.values(accounts))
  for (const n of names) await chain.pay(bank.addr.toString(), accounts[n].addr, 500_000_000)
  const [made] = await chain.send(algosdk.makeAssetCreateTxnWithSuggestedParamsFromObject({
    sender: A('mark'), total: 1_000_000_000n * WHOLE, decimals: 6, defaultFrozen: false, unitName: 'COZMC', assetName: 'COZMC (local test)', suggestedParams: (await chain.fees())(),
  }))
  const assetId = Number(made.assetIndex)
  for (const n of ['player', 'bonfire'] as const) await chain.sendAsset(assetId, A(n), accounts[n].addr, 0)
  await chain.sendAsset(assetId, A('mark'), accounts.player.addr, 2_000_000n * WHOLE)
  const beacon = await MockBeacon.deploy(chain, A('oracle'))
  const net = await deployHouse(chain, { creator: A('mark'), assetId, beaconAppId: beacon.appId, burnTo: A('bonfire') })
  await chain.sendAsset(assetId, A('mark'), algosdk.getApplicationAddress(net.appId), 25_000_000n * WHOLE)
  return { net, mnemonics: Object.fromEntries(names.map(n => [n, algosdk.secretKeyToMnemonic(accounts[n].sk)])) as State['mnemonics'] }
}

let state: State | null = null
if (arg('fresh') === undefined && existsSync(STATE)) {
  const saved = JSON.parse(readFileSync(STATE, 'utf8')) as State
  // only reuse it if that house is still on this network (docker compose down wipes it)
  if (await readHouse(algod, saved.net).then(() => true, () => false)) state = saved
}
if (!state) {
  console.log('Setting up a house on the local network…')
  state = await setUp()
  writeFileSync(STATE, JSON.stringify(state, null, 1))
}
const { net, mnemonics } = state
const key = (n: keyof State['mnemonics']) => algosdk.mnemonicToSecretKey(mnemonics[n])
chain.know(...(Object.keys(mnemonics) as (keyof State['mnemonics'])[]).map(key))
writeFileSync(ENV, [
  '# Written by `npm run slingshot:local`: points the dev site’s Slingshot at the local test network. Delete to go back to MainNet.',
  'VITE_SLINGSHOT_LOCALNET=1',
  `VITE_SLINGSHOT_APP_ID=${net.appId}`, `VITE_SLINGSHOT_ASSET_ID=${net.assetId}`, `VITE_SLINGSHOT_BEACON_ID=${net.beaconAppId}`,
  `VITE_SLINGSHOT_PLAYER_MNEMONIC="${mnemonics.player}"`, `VITE_SLINGSHOT_ADMIN_MNEMONIC="${mnemonics.mark}"`, '',
].join('\n'))

const house = await readHouse(algod, net)
console.log(`House app ${net.appId}, test COZMC ${net.assetId}, stand-in beacon ${net.beaconAppId}. Bankroll ${Number(house.balance / WHOLE).toLocaleString()} COZMC.`)
console.log(`Test player ${key('player').addr} · house admin ${key('mark').addr}`)
console.log(`Wrote ${ENV}. Run "npm run dev" and open http://localhost:5173/#/arcade/slingshot`)
console.log(`A block every ${blockMs} ms. Ctrl+C to stop.\n`)

const beacon = new MockBeacon(chain, key('oracle').addr.toString(), net.beaconAppId)
const clock = key('clock'), keeper = { address: key('keeper').addr.toString(), sk: key('keeper').sk }
const rigging = () => (existsSync(RIG) ? readFileSync(RIG, 'utf8').trim() : arg('rig') ?? 'random')
let beats = 0

async function beat() {
  // a block
  const fees = await chain.fees()
  await algod.sendRawTransaction(algosdk.makePaymentTxnWithSuggestedParamsFromObject({
    sender: clock.addr, receiver: clock.addr, amount: 0, note: randomBytes(8), suggestedParams: fees(),
  }).signTxn(clock.sk)).do()
  // the beacon: every eighth block, two blocks late, never skipping one
  const round = await chain.round()
  const start = beacon.last ? beacon.last + BEACON_PERIOD : Math.floor((round - 2) / BEACON_PERIOD) * BEACON_PERIOD
  for (let due = start; due > 0 && due <= round - 2; due += BEACON_PERIOD) {
    const rig = rigging()
    let value: Uint8Array | undefined
    if (rig === 'win' || rig === 'lose') {
      const open = (await listOpenBets(algod, net)).filter(b => b.round === due)
      if (open.length) value = valueWhere(...open.map(b => [b, (roll: number) => wins(roll, b.multiplier, b.rtpBps) === (rig === 'win')] as [typeof b, (roll: number) => boolean]))
    }
    await beacon.post(due, value)
  }
  // the keeper, every few blocks
  if (arg('no-keeper') === undefined && ++beats % 6 === 0) {
    const done = await sweep(algod, net, keeper, { flushAbove: 1_000n * WHOLE })
    for (const s of done.settled) console.log(`  keeper settled ${Number(s.stake / WHOLE).toLocaleString()} at ${s.multiplier}×: ${s.won ? `won ${Number(s.payout / WHOLE).toLocaleString()}` : 'lost'}`)
    if (done.burned) console.log(`  keeper sent ${Number(done.burned / WHOLE).toLocaleString()} COZMC to the Bonfire`)
  }
}

// catch the stand-in beacon up before the first block, so launches aren't refused as "beacon behind"
{
  const meta = (await algod.getApplicationByID(net.beaconAppId).do()).params?.globalState?.find(kv => kv.key.length === 0)?.value.bytes
  const last = meta ? Number(new DataView(meta.buffer, meta.byteOffset).getBigUint64(0)) : 0
  const now = await chain.round()
  // a long pause is an outage: start again from the current block, as the real beacon would
  beacon.last = now - last > 1000 ? 0 : last
}
for (;;) {
  const started = Date.now()
  try { await beat() } catch (e) { console.error('  ', String((e as Error)?.message ?? e).slice(0, 200)) }
  await new Promise(r => setTimeout(r, Math.max(50, blockMs - (Date.now() - started))))
}
