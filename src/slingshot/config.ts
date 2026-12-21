/* Where the site's Slingshot lives. On the live site that is MainNet, with the app id from src/config.ts.
   Two other builds point it elsewhere, by VITE_SLINGSHOT_* values set when the site is built:
   - `npm run slingshot:local` points it at a throwaway local network (see SLINGSHOT.md), by writing them
     into .env.development.local. Only `npm run dev` reads that.
   - The TestNet trial site (docs/slingshot-testnet-trial.md) is built with VITE_SLINGSHOT_NETWORK=testnet
     and the test house's app and token ids, set in its own Netlify project. Never set them on c0zmc.
   (Plain `import.meta.env.X`, never `?.`: the build replaces these exactly, so the live build has none of this.) */
import algosdk from 'algosdk'
import { ALGOD, ASA_ID, INDEXER, EXPLORER_ACCOUNT, EXPLORER_TX, RANDOMNESS_BEACON_APP_ID, SLINGSHOT_APP_ID, TESTNET_ALGOD, TESTNET_RANDOMNESS_BEACON_APP_ID } from '../config'
import type { SlingshotNet } from './core'

export const SLINGSHOT_LOCAL: boolean = import.meta.env.DEV && import.meta.env.VITE_SLINGSHOT_LOCALNET === '1'
/** The TestNet trial build: a test house, a test token, wallets on TestNet. */
export const SLINGSHOT_TESTNET: boolean = !SLINGSHOT_LOCAL && import.meta.env.VITE_SLINGSHOT_NETWORK === 'testnet'

export const NET: SlingshotNet = SLINGSHOT_LOCAL
  ? { appId: Number(import.meta.env.VITE_SLINGSHOT_APP_ID), assetId: Number(import.meta.env.VITE_SLINGSHOT_ASSET_ID), beaconAppId: Number(import.meta.env.VITE_SLINGSHOT_BEACON_ID) }
  : SLINGSHOT_TESTNET
    ? { appId: Number(import.meta.env.VITE_SLINGSHOT_APP_ID) || 0, assetId: Number(import.meta.env.VITE_SLINGSHOT_ASSET_ID) || 0, beaconAppId: TESTNET_RANDOMNESS_BEACON_APP_ID }
    : { appId: SLINGSHOT_APP_ID, assetId: ASA_ID, beaconAppId: RANDOMNESS_BEACON_APP_ID }

/** Has the house been opened? Until then the page explains itself and offers nothing to sign. */
export const SLINGSHOT_LIVE = NET.appId > 0 && NET.assetId > 0

/** Slingshot's own connection to the chain. */
export const algod = SLINGSHOT_LOCAL ? new algosdk.Algodv2('a'.repeat(64), 'http://localhost', 4011)
  : new algosdk.Algodv2('', SLINGSHOT_TESTNET ? TESTNET_ALGOD : ALGOD, '')

/** Where the page reads the house's past transactions for its live history; none on a local network. */
export const INDEXER_URL = SLINGSHOT_LOCAL ? '' : SLINGSHOT_TESTNET ? 'https://testnet-idx.algonode.cloud' : INDEXER

export const APP_ADDRESS = SLINGSHOT_LIVE ? algosdk.getApplicationAddress(NET.appId).toString() : ''
/** Explorer links (the local network has no explorer; TestNet's are on Lora). */
const LORA_TESTNET = 'https://lora.algokit.io/testnet'
export const txLink = (id: string) => (SLINGSHOT_LOCAL ? undefined : SLINGSHOT_TESTNET ? `${LORA_TESTNET}/transaction/${id}` : EXPLORER_TX(id))
export const accountLink = (a: string) => (SLINGSHOT_LOCAL ? undefined : SLINGSHOT_TESTNET ? `${LORA_TESTNET}/account/${a}` : EXPLORER_ACCOUNT(a))
/** The local test wallet's key, when playing on the local network. */
export const LOCAL_MNEMONIC: string = SLINGSHOT_LOCAL ? String(import.meta.env.VITE_SLINGSHOT_PLAYER_MNEMONIC ?? '') : ''
/** And the local house's admin key, as a second account in that wallet (to try the house controls). */
export const LOCAL_ADMIN_MNEMONIC: string = SLINGSHOT_LOCAL ? String(import.meta.env.VITE_SLINGSHOT_ADMIN_MNEMONIC ?? '') : ''
