/* Open a Slingshot house on TestNet or MainNet.

   It prints what it is about to do and stops. Add --yes to actually send the transactions.

     SLINGSHOT_DEPLOYER_MNEMONIC="25 words" npx tsx scripts/slingshot/deploy.ts --network testnet --asset 123456
     SLINGSHOT_DEPLOYER_MNEMONIC="25 words" npx tsx scripts/slingshot/deploy.ts --network mainnet --admin MARKS_ADDRESS --yes

   What it does, in order:
     1. creates the app (the compiled contract in contracts/slingshot/artifacts)
     2. sends it 1 ALGO: its minimum balance and a margin (open launches bring their own storage deposit)
     3. opts it into the token and sets the opening limits (250K at 2×, 100K at 5×, 50K at 10×, 5K at 100×)
     4. with --admin, hands every control to that address. After that the deploying account has no say at all.

   The deploying account needs about 3 ALGO: 1 for the app, about 0.85 locked for good as the app's
   storage deposit (the app can never be deleted), and fees. It never holds the bankroll: fund the house
   afterwards by sending COZMC to the app address this prints.

   The token must have no clawback and no freeze address (COZMC has neither): with a clawback its manager
   could take the bankroll, and a frozen winner could not be paid.

   Options:  --network testnet|mainnet     (required)
             --asset ID                    the token (default on MainNet: COZMC; required on TestNet)
             --burn-to ADDRESS             where the burn share goes (default on MainNet: the Bonfire; on TestNet: the deployer)
             --admin ADDRESS               hand the house to this wallet once it is set up
             --yes                         really do it */
import algosdk from 'algosdk'
import { ALGOD, ASA_ID, BONFIRE_ADDRESS, RANDOMNESS_BEACON_APP_ID, TESTNET_ALGOD, TESTNET_RANDOMNESS_BEACON_APP_ID } from '../../src/config'
import { admin, readHouse } from '../../src/slingshot/core'
import { Chain, OPENING_TIERS, WHOLE, compiled, deployHouse } from './lib'

const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]?.startsWith('--') ? '' : process.argv[i + 1] ?? '' }
const fail = (why: string): never => { console.error(why); process.exit(1) }

const NETWORKS = {
  mainnet: { algod: ALGOD, beacon: RANDOMNESS_BEACON_APP_ID, asset: ASA_ID as number | undefined, burnTo: BONFIRE_ADDRESS as string | undefined, genesis: 'mainnet-v1.0' },
  testnet: { algod: TESTNET_ALGOD, beacon: TESTNET_RANDOMNESS_BEACON_APP_ID, asset: undefined, burnTo: undefined, genesis: 'testnet-v1.0' },
}
const network = arg('network') as keyof typeof NETWORKS | undefined
if (!network || !NETWORKS[network]) fail('Say which network: --network testnet or --network mainnet')
const target = NETWORKS[network!]
const mnemonic = process.env.SLINGSHOT_DEPLOYER_MNEMONIC ?? fail('Set SLINGSHOT_DEPLOYER_MNEMONIC to the deploying account’s 25 words.')
const deployer = algosdk.mnemonicToSecretKey(mnemonic.trim()), me = deployer.addr.toString()
const assetId = Number(arg('asset') ?? target.asset ?? fail('Say which token: --asset ID'))
const burnTo = arg('burn-to') ?? target.burnTo ?? me
const newAdmin = arg('admin')
if (newAdmin !== undefined && !algosdk.isValidAddress(newAdmin)) fail('--admin needs an Algorand address.')
if (!algosdk.isValidAddress(burnTo)) fail('--burn-to needs an Algorand address.')

const algod = new algosdk.Algodv2('', target.algod, '')
const chain = new Chain(algod).know(deployer)
const [params, account, asset, beacon] = await Promise.all([
  algod.getTransactionParams().do(), algod.accountInformation(me).do(), algod.getAssetByID(assetId).do(), algod.getApplicationByID(target.beacon).do(),
])
if (params.genesisID !== target.genesis) fail(`That node is ${params.genesisID}, not ${target.genesis}.`)
const burnHolds = await algod.accountAssetInformation(burnTo, assetId).do().then(() => true, () => false)
const spare = (Number(account.amount) - Number(account.minBalance)) / 1e6
const spec = compiled('Slingshot')

console.log(`Slingshot on ${network}`)
console.log(`  deploying account   ${me}  (${spare.toFixed(3)} ALGO spendable)`)
console.log(`  token               ${asset.params.unitName} (${asset.params.name}), asset ${assetId}, ${asset.params.decimals} decimals`)
console.log(`  randomness beacon   app ${target.beacon} (created by ${beacon.params?.creator})`)
console.log(`  burn share goes to  ${burnTo}${burnHolds ? '' : '   <-- NOT opted into the token: burns would fail'}`)
console.log(`  admin afterwards    ${newAdmin || `${me} (the deploying account; pass --admin to hand it over)`}`)
console.log(`  limits              ${OPENING_TIERS.map(t => `${Number(t.maxStake / WHOLE).toLocaleString()} at ${t.multiplier}×`).join(', ')}`)
console.log(`  contract            ${spec.approval.length} bytes, ${spec.schema.globalInts} numbers and ${spec.schema.globalBytes} byte values of storage`)
if (asset.params.decimals !== 6) fail('The limits assume a token with 6 decimals.')
const set = (a?: string) => !!a && a !== algosdk.ALGORAND_ZERO_ADDRESS_STRING
if (set(asset.params.clawback) || set(asset.params.freeze)) {
  const what = `This token has a ${[set(asset.params.clawback) && 'clawback', set(asset.params.freeze) && 'freeze'].filter(Boolean).join(' and a ')} address: whoever holds it could take the bankroll or block a payout.`
  if (network === 'mainnet') fail(`${what} Slingshot only opens for a token with neither.`)
  console.log(`  WARNING             ${what} Fine for a test token, never for the real one.`)
}
if (!burnHolds) fail('Opt the burn address into the token first.')
if (spare < 3) fail('The deploying account needs about 3 ALGO spendable.')
if (process.argv.indexOf('--yes') < 0) { console.log('\nNothing sent. Add --yes to open the house.'); process.exit(0) }

const net = await deployHouse(chain, { creator: me, assetId, beaconAppId: target.beacon, burnTo, algo: 1_000_000 })
if (newAdmin && newAdmin !== me) await chain.send(admin.setAdmin(net, me, newAdmin, await chain.fees()))
const house = await readHouse(algod, net)
console.log(`\nOpen. App ${net.appId}, address ${algosdk.getApplicationAddress(net.appId)}`)
console.log(`  admin: ${house.admin}`)
console.log('Next:')
console.log(`  1. ${network === 'mainnet' ? `Set SLINGSHOT_APP_ID = ${net.appId} in src/config.ts.` : `Set VITE_SLINGSHOT_APP_ID=${net.appId} and VITE_SLINGSHOT_ASSET_ID=${assetId} on the TestNet trial site (docs/slingshot-testnet-trial.md).`}`)
console.log('  2. Check the admin above is the wallet you meant: nobody else can ever withdraw. Only then fund the house:')
console.log(`     send the bankroll (${asset.params.unitName}) to the app address above. The admin can withdraw it again.`)
console.log('  3. Give the keeper an account: see SLINGSHOT.md.')
