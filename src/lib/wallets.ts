import { NetworkConfigBuilder, NetworkId, WalletManager, decodeEmptySignature, getSignatureType, type State } from '@txnlab/use-wallet-react'
import { pera } from '@perawallet/use-wallet-pera'   // Pera's own adapter: knows its quantum (Falcon) accounts
import { defly } from '@txnlab/use-wallet-defly'
import { exodus } from '@txnlab/use-wallet-exodus'
import { lute } from '@galaxypay/use-wallet-lute'
import { ALGOD, TESTNET_ALGOD } from '../config'
import { isLoadFailure } from './crash'
import { envelopeOf, setQuantum } from './pq'
import { SLINGSHOT_LOCAL, SLINGSHOT_TESTNET } from '../slingshot/config'
import { localTestWallet } from '../slingshot/devWallet'

export const manager = new WalletManager(SLINGSHOT_TESTNET
  // The Slingshot TestNet trial build only (docs/slingshot-testnet-trial.md): every wallet on TestNet.
  ? {
      wallets: [pera({ chainId: 416002 }), defly({ chainId: 416002 }), lute({ siteName: 'COZMC' }), exodus()],
      networks: new NetworkConfigBuilder().testnet({ algod: { baseServer: TESTNET_ALGOD, port: '', token: '' } }).build(),
      defaultNetwork: NetworkId.TESTNET,
    }
  : {
      // chainId 416001 pins Pera to MainNet, the only network the site uses (Pera's recommendation for sign-in)
      // (SLINGSHOT_LOCAL is only ever set by `npm run slingshot:local`, for playing Slingshot on a local test network)
      wallets: [pera({ chainId: 416001 }), defly(), lute({ siteName: 'COZMC' }), exodus(), ...(SLINGSHOT_LOCAL ? [localTestWallet()] : [])],
      networks: new NetworkConfigBuilder().mainnet({ algod: { baseServer: ALGOD, port: '', token: '' } }).build(),
      defaultNetwork: NetworkId.MAINNET,
    })

/* Pera's adapter asks Pera for each account's empty signature right after connecting. Its shape says whether
   the account signs with ed25519 or, for Pera's Quantum Accounts, Falcon-1024. Algorand charges a Falcon-signed
   transaction 2 extra minimum fees (0.003 ALGO in all), so note which is which (see pq.ts). */
function noteAccountTypes(state: State) {
  for (const wallet of Object.values(state.wallets)) {
    for (const account of wallet?.accounts ?? []) {
      const type = getSignatureType(account.emptySignature)
      if (type === 'pqsig') {
        // keep the Falcon key too, so fees can be checked against the network before signing
        let fields: ReturnType<typeof decodeEmptySignature> | undefined
        try { fields = decodeEmptySignature(account.emptySignature!) } catch { /* the type alone still sets the fee */ }
        setQuantum(account.address, true, fields?.pqsig ? envelopeOf(fields.pqsig, fields.sgnr) : undefined)
      } else if (type === 'sig' || type === 'msig') setQuantum(account.address, false)
    }
  }
}
manager.subscribe(noteAccountTypes)
noteAccountTypes(manager.store.state)

/* A returning visitor's wallet is picked up by its own code, which is downloaded only then. When that download fails (a bad line, or offline), the
   adapters take it for a wallet that is gone, and forget the connection for good. So what was saved is put back, and tried again: after a moment, and
   as soon as the browser is online. Whatever else goes wrong there is still the adapter's to say. */
const AGAIN_AFTER = [3_000, 15_000, 60_000]
for (const wallet of manager.wallets) {
  const resume = wallet.resumeSession, key = wallet.walletKey
  wallet.resumeSession = async () => {
    const { wallets: { [key]: saved }, activeWallet: active } = manager.store.state
    const attempt = async (tries: number): Promise<void> => {
      try { await resume() } catch (error) {
        if (!saved || !isLoadFailure(error)) throw error
        // (unless another wallet was connected, or this one signed out, meanwhile)
        manager.store.setState(s => ({ ...s, wallets: { ...s.wallets, [key]: saved }, activeWallet: s.activeWallet ?? active }))
        if (tries >= AGAIN_AFTER.length) return
        const next = () => { clearTimeout(timer); removeEventListener('online', next); if (manager.store.state.wallets[key]) void attempt(tries + 1).catch(() => {}) }
        const timer = setTimeout(next, AGAIN_AFTER[tries]); addEventListener('online', next)
      }
    }
    await attempt(0)
  }
}

/* Pera's first connect is slow: after the click it downloads its SDK, then fetches its bridge
   config (uncached, 1–2 s from Pera's server), and only then shows the QR. Both start here as
   soon as the wallet list opens, so the QR is ready almost as soon as Pera is picked. */
const PERA_CONFIG = 'https://wc.perawallet.app/config.json'
const FRESH_MS = 60_000
let early: { at: number; res: Promise<Response> } | null = null
let shimmed = false

export function prewarmWallets() {
  // build the WalletConnect clients now (loads their SDKs); connect() reuses them
  for (const key of ['pera', 'defly']) {
    const w = manager.getWallet(key) as unknown as { client: unknown; initializeClient?: () => Promise<unknown> } | undefined
    if (w && !w.client) w.initializeClient?.().catch(() => { /* connect() will retry */ })
  }
  if (early && Date.now() - early.at < FRESH_MS) return
  early = { at: Date.now(), res: fetch(PERA_CONFIG, { cache: 'no-store' }) }
  early.res.catch(() => { /* Pera falls back to fetching it itself */ })
  if (shimmed) return
  shimmed = true
  // hand Pera the response we already have the first time it asks (once, and only while fresh)
  const real = window.fetch
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url === PERA_CONFIG && early && Date.now() - early.at < FRESH_MS) {
      const { res } = early
      early = null
      return res.catch(() => real.call(window, input, init))
    }
    return real.call(window, input, init)
  }
}
