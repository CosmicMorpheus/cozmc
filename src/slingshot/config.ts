/* Where the site's Slingshot lives. On the live site that is MainNet, with the app id from src/config.ts.
   `npm run slingshot:local` points it at a throwaway local network instead (see SLINGSHOT.md), by writing
   the VITE_SLINGSHOT_* values into .env.development.local.
   (Plain `import.meta.env.X`, never `?.`: the build replaces these exactly, so the live build has no local code.) */
import algosdk from 'algosdk'
import { ALGOD, ASA_ID, EXPLORER_ACCOUNT, EXPLORER_TX, RANDOMNESS_BEACON_APP_ID, SLINGSHOT_APP_ID } from '../config'
import type { SlingshotNet } from './core'

export const SLINGSHOT_LOCAL: boolean = import.meta.env.DEV && import.meta.env.VITE_SLINGSHOT_LOCALNET === '1'

export const NET: SlingshotNet = SLINGSHOT_LOCAL
  ? { appId: Number(import.meta.env.VITE_SLINGSHOT_APP_ID), assetId: Number(import.meta.env.VITE_SLINGSHOT_ASSET_ID), beaconAppId: Number(import.meta.env.VITE_SLINGSHOT_BEACON_ID) }
  : { appId: SLINGSHOT_APP_ID, assetId: ASA_ID, beaconAppId: RANDOMNESS_BEACON_APP_ID }

/** Has the house been opened? Until then the page explains itself and offers nothing to sign. */
export const SLINGSHOT_LIVE = NET.appId > 0

/** Slingshot's own connection to the chain (the wallet library's client always points at MainNet). */
export const algod = SLINGSHOT_LOCAL ? new algosdk.Algodv2('a'.repeat(64), 'http://localhost', 4011) : new algosdk.Algodv2('', ALGOD, '')

export const APP_ADDRESS = SLINGSHOT_LIVE ? algosdk.getApplicationAddress(NET.appId).toString() : ''
/** Explorer links (the local network has no explorer). */
export const txLink = (id: string) => (SLINGSHOT_LOCAL ? undefined : EXPLORER_TX(id))
export const accountLink = (a: string) => (SLINGSHOT_LOCAL ? undefined : EXPLORER_ACCOUNT(a))
/** The local test wallet's key, when playing on the local network. */
export const LOCAL_MNEMONIC: string = SLINGSHOT_LOCAL ? String(import.meta.env.VITE_SLINGSHOT_PLAYER_MNEMONIC ?? '') : ''
/** And the local house's admin key, as a second account in that wallet (to try the house controls). */
export const LOCAL_ADMIN_MNEMONIC: string = SLINGSHOT_LOCAL ? String(import.meta.env.VITE_SLINGSHOT_ADMIN_MNEMONIC ?? '') : ''
