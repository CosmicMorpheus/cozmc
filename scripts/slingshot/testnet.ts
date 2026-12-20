/* Helpers for the Slingshot TestNet trial (docs/slingshot-testnet-trial.md). TestNet only: nothing here
   has value, and every command checks the node it talks to is TestNet before sending anything.

     npm run slingshot:testnet -- account
         Make a new account (for the deployer or the keeper). Prints its address and its 25 words.
         Keep the words out of git and chat logs; fund the address from https://bank.testnet.algorand.network/

     SLINGSHOT_DEPLOYER_MNEMONIC="25 words" npm run slingshot:testnet -- token [--yes]
         Make the test token: "COZMC test" (tCOZMC), 1 billion, 6 decimals, no clawback, no freeze, no manager,
         held by the deploying account. Prints its asset id.

     SLINGSHOT_DEPLOYER_MNEMONIC="25 words" npm run slingshot:testnet -- send --asset ID --to ADDRESS --amount 25000000 [--yes]
         Send whole test tokens: to the house (its bankroll) or to a tester, who must have opted in first.

   Like the deploy script, it prints what it would do and stops; add --yes to send. */
import algosdk from 'algosdk'
import { TESTNET_ALGOD } from '../../src/config'
import { Chain, WHOLE } from './lib'

const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1] ?? '' }
const fail = (why: string): never => { console.error(why); process.exit(1) }
const yes = process.argv.includes('--yes')
const command = process.argv.slice(2).find(a => !a.startsWith('--'))

if (command === 'account') {
  const a = algosdk.generateAccount()
  console.log(`address  ${a.addr}`)
  console.log(`words    ${algosdk.secretKeyToMnemonic(a.sk)}`)
  console.log('\nFund it with TestNet ALGO from https://bank.testnet.algorand.network/')
  process.exit(0)
}
if (command !== 'token' && command !== 'send') fail('Say what to do: account, token or send (see the top of scripts/slingshot/testnet.ts).')

const algod = new algosdk.Algodv2('', TESTNET_ALGOD, '')
const params = await algod.getTransactionParams().do()
if (params.genesisID !== 'testnet-v1.0') fail(`That node is ${params.genesisID}, not TestNet.`)
const mnemonic = process.env.SLINGSHOT_DEPLOYER_MNEMONIC ?? fail('Set SLINGSHOT_DEPLOYER_MNEMONIC to the deploying account’s 25 words.')
const deployer = algosdk.mnemonicToSecretKey(mnemonic.trim()), me = deployer.addr.toString()
const chain = new Chain(algod).know(deployer)
const account = await algod.accountInformation(me).do()
const spare = (Number(account.amount) - Number(account.minBalance)) / 1e6
console.log(`deploying account  ${me}  (${spare.toFixed(3)} TestNet ALGO spendable)`)

if (command === 'token') {
  const total = 1_000_000_000n * WHOLE
  console.log('make               COZMC test (tCOZMC), 1,000,000,000, 6 decimals; no manager, reserve, freeze or clawback')
  if (spare < 0.2) fail('The deploying account needs at least 0.2 TestNet ALGO.')
  if (!yes) { console.log('\nNothing sent. Add --yes to make it.'); process.exit(0) }
  const [r] = await chain.send(algosdk.makeAssetCreateTxnWithSuggestedParamsFromObject({
    sender: me, total, decimals: 6, defaultFrozen: false, unitName: 'tCOZMC', assetName: 'COZMC test',
    assetURL: 'https://cozmc.live', suggestedParams: (await chain.fees())(),
  }))
  console.log(`\nMade. Asset ${r.assetIndex}, all of it held by ${me}.`)
  console.log(`Next: npm run slingshot:deploy -- --network testnet --asset ${r.assetIndex} --admin <the admin's address>`)
} else {
  const assetId = Number(arg('asset')) || fail('Say which token: --asset ID')
  const to = arg('to') ?? fail('Say who to send to: --to ADDRESS')
  if (!algosdk.isValidAddress(to)) fail('--to needs an Algorand address.')
  const whole = arg('amount') ?? fail('Say how many whole tokens: --amount N')
  if (!/^\d+$/.test(whole) || BigInt(whole) === 0n) fail('--amount is a whole number of tokens, more than 0.')
  const asset = await algod.getAssetByID(assetId).do()
  if (asset.params.creator.toString() !== me) fail(`Asset ${assetId} (${asset.params.unitName}) was not made by the deploying account. This only sends the trial's own test token.`)
  const held = await chain.balance(me, assetId)
  const optedIn = await algod.accountAssetInformation(to, assetId).do().then(() => true, () => false)
  console.log(`send               ${Number(whole).toLocaleString()} ${asset.params.unitName} (asset ${assetId}) to ${to}`)
  if (!optedIn) fail(`${to} has not opted into asset ${assetId}. In the wallet, add the asset by its id first (the house opts in when it is deployed).`)
  if (BigInt(whole) * WHOLE > held) fail(`The deploying account holds only ${held / WHOLE} of it.`)
  if (!yes) { console.log('\nNothing sent. Add --yes to send.'); process.exit(0) }
  await chain.sendAsset(assetId, me, to, BigInt(whole) * WHOLE)
  console.log('\nSent.')
}
