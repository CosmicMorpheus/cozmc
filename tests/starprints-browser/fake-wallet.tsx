// A stand-in for @txnlab/use-wallet-react in the Starprints page's browser test (tests/starprints.browser.mjs): one
// wallet that can sign in (its session is already verified by the test's server) and whose transaction signing is
// recorded and then declined, or done as in tests/starprint-browser/fake-wallet.tsx. With window.__wallet null no wallet is connected; the
// test connects one while the page is open by setting it and sending a 'fake-wallet' event.
// Everything else (the wallet manager the site menu warms up) is the real package, which this page never starts.
import { useEffect, useState } from 'react'
import { signTransactions } from '../starprint-browser/fake-wallet'
export * from '../../node_modules/@txnlab/use-wallet-react/dist/index.js'
export const ScopeType = { AUTH: 1 }
export const getSignDataScheme = () => 'ed25519'
export function useWallet() {
  const [, changed] = useState(0)
  useEffect(() => {
    const on = () => changed(n => n + 1)
    addEventListener('fake-wallet', on)
    return () => removeEventListener('fake-wallet', on)
  }, [])
  return {
    isReady: true,
    activeAddress: window.__wallet,
    activeWallet: { walletKey: 'pera', canSignData: true },
    activeAccount: window.__wallet ? { address: window.__wallet } : null,
    wallets: [],
    algodClient: window.__algod ?? null,
    signData: async () => { throw new Error('User rejected the request') },
    signTransactions,
  }
}
