import type { Config } from '@netlify/functions'
import algosdk from 'algosdk'
import { ALGOD, ASA_ID, RANDOMNESS_BEACON_APP_ID, SLINGSHOT_APP_ID, TESTNET_ALGOD, TESTNET_RANDOMNESS_BEACON_APP_ID } from '../../src/config'
import { sweep } from '../../src/slingshot/keeper'

/* Every minute: settle any Slingshot launch nobody has settled yet, and send the Bonfire its share once
   1,000 COZMC has built up. A player's own page settles its launch within seconds; this is for the ones
   whose tab was closed mid-flight. Without it they would stay open, holding part of the bankroll, until
   their time to settle ran out (about 70 minutes) and only the admin could close them.

   It does nothing until both are set:
     SLINGSHOT_APP_ID in src/config.ts          the house app
     SLINGSHOT_KEEPER_MNEMONIC (Netlify secret)  the 25 words of an account holding a few ALGO, and nothing else

   That key cannot take or redirect COZMC: settling is open to anyone and always pays the launch's own
   player. The worst a leak could do is spend the keeper's ALGO on fees. Keep it out of logs all the same.
   When the account runs low (under 1 ALGO), or a launch has expired, it says so in the function logs and,
   if COZMC_ALERT_WEBHOOK_URL is set (the same one the Starprint watch uses), posts a line there once an hour.

   On the TestNet trial site (docs/slingshot-testnet-trial.md) it settles the test house instead, from the same
   Netlify settings the page is built with: VITE_SLINGSHOT_NETWORK=testnet, VITE_SLINGSHOT_APP_ID and
   VITE_SLINGSHOT_ASSET_ID. Never set those on c0zmc. */
export const config: Config = { schedule: '* * * * *' }

const WHOLE = 1_000_000n

export default async function slingshotKeeper() {
  const mnemonic = process.env.SLINGSHOT_KEEPER_MNEMONIC
  const testnet = process.env.VITE_SLINGSHOT_NETWORK === 'testnet'
  const net = testnet
    ? { appId: Number(process.env.VITE_SLINGSHOT_APP_ID) || 0, assetId: Number(process.env.VITE_SLINGSHOT_ASSET_ID) || 0, beaconAppId: TESTNET_RANDOMNESS_BEACON_APP_ID }
    : { appId: SLINGSHOT_APP_ID, assetId: ASA_ID, beaconAppId: RANDOMNESS_BEACON_APP_ID }
  const label = testnet ? 'COZMC Slingshot (TestNet)' : 'COZMC Slingshot'
  if (!net.appId || !net.assetId || !mnemonic) return
  let account: algosdk.Account
  try { account = algosdk.mnemonicToSecretKey(mnemonic.trim()) } catch { console.error('Slingshot keeper: SLINGSHOT_KEEPER_MNEMONIC is not a valid 25-word phrase.'); return }

  const algod = new algosdk.Algodv2('', testnet ? TESTNET_ALGOD : ALGOD, '')
  const done = await sweep(algod, net, { address: account.addr.toString(), sk: account.sk }, { flushAbove: 1_000n * WHOLE })
  if (done.settled.length || done.burned) {
    console.log(`${label} keeper: settled ${done.settled.length} (${done.settled.filter(s => s.won).length} won)${done.burned ? `, sent ${done.burned / WHOLE} COZMC to the Bonfire` : ''}.`)
  }

  const alerts: string[] = []
  if (done.spare < 1_000_000n) alerts.push(`the keeper account ${account.addr} has ${(Number(done.spare) / 1e6).toFixed(3)} ALGO spendable. Top it up or abandoned launches stop being settled.`)
  if (done.expired.length) alerts.push(`${done.expired.length} launch(es) expired undecided. The admin wallet can close them on the Slingshot page (House controls).`)
  if (!alerts.length) return
  for (const a of alerts) console.error(`${label}: ${a}`)
  const hook = process.env.COZMC_ALERT_WEBHOOK_URL
  if (hook && new Date().getUTCMinutes() === 0) {
    try {
      await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: alerts.map(a => `${label}: ${a}`).join('\n') }) })
    } catch {
      console.error('The Slingshot alert could not be posted to the alert webhook.')
    }
  }
}
