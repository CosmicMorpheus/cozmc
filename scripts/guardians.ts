/* ============================================================
   THE SIX PATHS GUARDIAN NFTS: metadata, checks and minting (SIX-PATHS.md, "Guardian NFT release")

   Six Algorand assets, one per Guardian: 100 copies each, 0 decimals, ARC-3 metadata served by cozmc.live from
   public/nft/six-paths/. The creator wallet is the manager; freeze, clawback and reserve are empty, so nobody can
   ever freeze or take back a holder's copy. Units stay in the creator wallet until the team sends them by hand.

     npx tsx scripts/guardians.ts metadata
         Rewrite public/nft/six-paths/00N.json from src/six-paths (names, stories, art). Commit the result.
     npx tsx scripts/guardians.ts check [--live]
         Check the metadata files and the six original PNGs in public/nft/six-paths/ against the approved
         integrity values. --live checks the copies served at https://cozmc.live instead.
     npx tsx scripts/guardians.ts mint --network testnet|mainnet --creator <address> [--send] [--yes-mainnet]
         Without --send: a dry run. It reads the creator's balance and the assets it already made, and prints
         the six assets it would create and what that costs. Nothing is signed.
         With --send: reads GUARDIAN_CREATOR_MNEMONIC (25 words, or 24 from newer wallets; scripts/phrase.ts),
         which must give exactly --creator, and creates every Guardian the creator hasn't made yet, in one atomic
         group: all of them or none. Running it again creates nothing twice.
         MainNet also needs --yes-mainnet, and refuses unless https://cozmc.live already serves every metadata
         file byte for byte and every PNG matching its integrity value (the asset's URL and hash are fixed
         forever).
     After a MainNet mint, paste the printed IDs into guardianAssets in src/six-paths/release.ts.

   The creator must be an ordinary (Ed25519) account with a recovery phrase. Each asset locks 0.1 ALGO in the
   creator's minimum balance for as long as it exists, plus a 0.001 ALGO fee: about 0.606 ALGO for all six.
   ============================================================ */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import algosdk from 'algosdk'
import { paths } from '../src/six-paths/paths'
import { assetParams, COPIES, LIMITS, metadataFile, metadataText, NFT_BASE, NFT_PATH, original } from '../src/six-paths/release'
import { SITE_URL } from '../src/config'
import { readPhrase } from './phrase'

const DIR = 'public' + NFT_PATH
const NETWORKS = {
  testnet: { algod: 'https://testnet-api.algonode.cloud', explorer: (id: number) => `https://testnet.explorer.perawallet.app/asset/${id}/` },
  mainnet: { algod: 'https://mainnet-api.algonode.cloud', explorer: (id: number) => `https://allo.info/asset/${id}` },
} as const
const MBR_MICRO = 100_000

const args = process.argv.slice(2)
const flag = (name: string) => args.includes('--' + name)
const option = (name: string) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined }
const say = (s = '') => console.log(s)
function fail(s: string): never { console.error('\n' + s + '\n'); process.exit(1) }

const bytes = (s: string) => Buffer.byteLength(s, 'utf8')
const sha256 = (b: Uint8Array | string) => createHash('sha256').update(b).digest()
const integrity = (b: Uint8Array) => 'sha256-' + sha256(b).toString('base64')

/** The checks every Guardian must pass before anything is minted. Returns the problems found. */
function checkParams() {
  const problems: string[] = []
  const units = new Set<string>()
  for (const p of paths) {
    const a = assetParams(p)
    if (bytes(a.unitName) > LIMITS.unitName) problems.push(`${p.title}: unit name "${a.unitName}" is over ${LIMITS.unitName} bytes`)
    if (bytes(a.assetName) > LIMITS.assetName) problems.push(`${p.title}: name "${a.assetName}" is over ${LIMITS.assetName} bytes`)
    if (bytes(a.assetURL) > LIMITS.url) problems.push(`${p.title}: URL is over ${LIMITS.url} bytes`)
    if (!a.assetURL.startsWith(SITE_URL + '/')) problems.push(`${p.title}: URL is not on ${SITE_URL}`)
    if (units.has(a.unitName)) problems.push(`${p.title}: unit name "${a.unitName}" is used twice`)
    units.add(a.unitName)
  }
  return problems
}

/** The metadata files in public/ match what src/six-paths says, byte for byte. */
function checkLocalMetadata() {
  return paths.flatMap(p => {
    const file = DIR + metadataFile(p)
    if (!existsSync(file)) return [`${file} is missing: run "npx tsx scripts/guardians.ts metadata"`]
    return readFileSync(file, 'utf8') === metadataText(p) ? [] : [`${file} is out of date: run "npx tsx scripts/guardians.ts metadata"`]
  })
}

/** The original PNGs, here or on the live site, match the approved integrity values. */
async function checkArt(live: boolean) {
  const problems: string[] = []
  for (const p of paths) {
    const art = original(p)
    let data: Uint8Array
    if (live) {
      const res = await fetch(NFT_BASE + art.image).catch(() => null)
      if (!res?.ok) { problems.push(`${NFT_BASE + art.image} is not served (${res?.status ?? 'no answer'})`); continue }
      data = new Uint8Array(await res.arrayBuffer())
    } else {
      const file = DIR + art.image
      if (!existsSync(file)) { problems.push(`${file} is missing: add the approved original PNG`); continue }
      data = readFileSync(file)
    }
    if (integrity(data) !== art.image_integrity) problems.push(`${art.image} does not match its approved integrity value. Use the approved original, unchanged.`)
  }
  return problems
}

/** The live site serves every metadata file exactly as committed. */
async function checkLiveMetadata() {
  const problems: string[] = []
  for (const p of paths) {
    const url = NFT_BASE + metadataFile(p)
    const res = await fetch(url).catch(() => null)
    if (!res?.ok) { problems.push(`${url} is not served (${res?.status ?? 'no answer'})`); continue }
    if (await res.text() !== metadataText(p)) problems.push(`${url} differs from the committed file: deploy the latest main first`)
    if (res.headers.get('access-control-allow-origin') !== '*') problems.push(`${url} has no "Access-Control-Allow-Origin: *": wallets and explorers can't read it`)
  }
  return problems
}

function report(title: string, problems: string[]) {
  if (!problems.length) { say(`✓ ${title}`); return true }
  say(`✗ ${title}`)
  for (const x of problems) say('    ' + x)
  return false
}

async function metadata() {
  mkdirSync(DIR, { recursive: true })
  for (const p of paths) writeFileSync(DIR + metadataFile(p), metadataText(p))
  say(`Wrote ${paths.length} metadata files to ${DIR}.`)
}

async function check() {
  const live = flag('live')
  let ok = report('Asset names, unit names and URLs fit Algorand\'s limits', checkParams())
  ok = report('Metadata files match src/six-paths', checkLocalMetadata()) && ok
  ok = report(live ? `Original PNGs served at ${NFT_BASE}` : `Original PNGs in ${DIR}`, await checkArt(live)) && ok
  if (live) ok = report(`Metadata served at ${NFT_BASE}`, await checkLiveMetadata()) && ok
  say()
  for (const p of paths) {
    const a = assetParams(p)
    say(`${p.number} ${p.title.padEnd(14)} ${a.unitName}  "${a.assetName}"  ${a.assetURL}`)
    say(`    metadata hash ${sha256(metadataText(p)).toString('hex')}`)
  }
  if (!ok) process.exit(1)
}

/** The Guardians this creator already made, by unit name, so a second run never makes one twice. */
async function alreadyMade(algod: algosdk.Algodv2, creator: string) {
  const account = await algod.accountInformation(creator).do()
  const made = new Map<string, number>()
  for (const a of account.createdAssets ?? []) {
    const match = paths.find(p => a.params.unitName === assetParams(p).unitName && a.params.url === assetParams(p).assetURL)
    if (match) made.set(match.id, Number(a.index))
  }
  return { made, spendable: Math.max(0, Number(account.amount) - Number(account.minBalance ?? 0)) }
}

async function mint() {
  const network = option('network')
  if (network !== 'testnet' && network !== 'mainnet') fail('Choose --network testnet or --network mainnet.')
  const creator = option('creator') ?? ''
  if (!algosdk.isValidAddress(creator)) fail('Give the creator wallet\'s address with --creator <address>.')
  const send = flag('send')
  const net = NETWORKS[network]
  const mainnet = network === 'mainnet'
  if (mainnet && send && !flag('yes-mainnet')) fail('A MainNet mint also needs --yes-mainnet. The assets can never be changed or deleted once sent out.')

  say(`Guardian NFTs on ${network}${send ? '' : ' (dry run: nothing is signed or sent)'}`)
  let ok = report('Asset names, unit names and URLs fit Algorand\'s limits', checkParams())
  ok = report('Metadata files match src/six-paths', checkLocalMetadata()) && ok
  if (mainnet) {
    ok = report(`Original PNGs served at ${NFT_BASE}`, await checkArt(true)) && ok
    ok = report(`Metadata served at ${NFT_BASE}`, await checkLiveMetadata()) && ok
  } else {
    // a TestNet rehearsal may run before the art is live; it says so instead of stopping
    const art = await checkArt(true), meta = await checkLiveMetadata()
    if (art.length || meta.length) say(`! Not live yet at ${NFT_BASE} (fine for a TestNet rehearsal, not for MainNet).`)
  }
  if (!ok) fail('Nothing was minted. Fix the problems above first.')

  const algod = new algosdk.Algodv2('', net.algod, '')
  const { made, spendable } = await alreadyMade(algod, creator)
  const todo = paths.filter(p => !made.has(p.id))
  for (const p of paths) if (made.has(p.id)) say(`  already made: ${p.title} = ${made.get(p.id)}`)
  const need = todo.length * (MBR_MICRO + 1000)
  say()
  say(`Creator ${creator}: ${(spendable / 1e6).toFixed(6)} ALGO spendable.`)
  say(`To create: ${todo.length} of ${paths.length}, ${COPIES} copies each. Cost: ${(need / 1e6).toFixed(3)} ALGO (${(todo.length * MBR_MICRO / 1e6).toFixed(1)} of it stays locked while the assets exist).`)
  for (const p of todo) {
    const a = assetParams(p)
    say(`  ${a.unitName}  "${a.assetName}"  total ${a.total}, decimals ${a.decimals}  ${a.assetURL}`)
  }
  if (!todo.length) return printIds(made, net)
  if (spendable < need) fail(`The creator needs ${(need / 1e6).toFixed(3)} ALGO spendable. Nothing was minted.`)
  if (!send) { say('\nDry run done. Add --send to mint.'); return }

  const phrase = process.env.GUARDIAN_CREATOR_MNEMONIC
  if (!phrase) fail('Set GUARDIAN_CREATOR_MNEMONIC to the creator wallet\'s recovery phrase. Nothing was minted.')
  const signer = await readPhrase(phrase, creator).catch((e: any) => fail(String(e?.message ?? e)))
  if (signer.addr !== creator) fail(`The recovery phrase is for a different account, not ${creator}. Nothing was minted.`)

  const sp = await algod.getTransactionParams().do()
  const txns = todo.map(p => algosdk.makeAssetCreateTxnWithSuggestedParamsFromObject({
    sender: creator, ...assetParams(p),
    assetMetadataHash: new Uint8Array(sha256(metadataText(p))),
    manager: creator, reserve: undefined, freeze: undefined, clawback: undefined,
    note: new TextEncoder().encode(`cozmc:six-paths:v1:${assetParams(p).unitName}`),
    suggestedParams: sp,
  }))
  if (txns.length > 1) algosdk.assignGroupID(txns)
  const signed = await Promise.all(txns.map(t => signer.sign(t)))
  await algod.sendRawTransaction(signed).do()
  say(`\nSent. Waiting for confirmation…`)
  for (const [i, t] of txns.entries()) {
    const c = await algosdk.waitForConfirmation(algod, t.txID(), 20)
    made.set(todo[i].id, Number(c.assetIndex))
  }
  printIds(made, net)
}

function printIds(made: Map<string, number>, net: typeof NETWORKS[keyof typeof NETWORKS]) {
  say('\nGuardian assets:')
  for (const p of paths) {
    const id = made.get(p.id)
    say(`  ${p.title.padEnd(14)} ${id ?? '(not made)'}${id ? '  ' + net.explorer(id) : ''}`)
  }
  if (option('network') === 'mainnet' && made.size === paths.length) {
    say('\nPaste into guardianAssets in src/six-paths/release.ts:')
    for (const p of paths) say(`  ${p.id.includes('-') ? `'${p.id}'` : p.id}: ${made.get(p.id)},`)
  }
}

const commands: Record<string, () => Promise<void>> = { metadata, check, mint }
const run = commands[args[0]]
if (!run) fail('Use: metadata | check [--live] | mint --network testnet|mainnet --creator <address> [--send] [--yes-mainnet]')
await run()
