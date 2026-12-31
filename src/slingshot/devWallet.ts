/* A wallet for the local test network only: it signs with a throwaway key that `npm run slingshot:local`
   creates and funds, so Slingshot can be played start to finish without a real wallet or real COZMC.
   It is never part of the live site (see SLINGSHOT_LOCAL in ./config). */
import algosdk from 'algosdk'
import { custom } from '@txnlab/use-wallet-react'
import { LOCAL_ADMIN_MNEMONIC, LOCAL_MNEMONIC } from './config'

const ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#000"/><circle cx="16" cy="16" r="9" fill="none" stroke="#8dff6a" stroke-width="3"/><circle cx="16" cy="16" r="3" fill="#b06bff"/></svg>')

export function localTestWallet() {
  const keys = () => [['Local test player', LOCAL_MNEMONIC], ['Local house admin', LOCAL_ADMIN_MNEMONIC]].filter(([, m]) => m).map(([name, m]) => ({ name, ...algosdk.mnemonicToSecretKey(m) }))
  const accounts = () => keys().map(k => ({ name: k.name, address: k.addr.toString() }))
  return custom({
    metadata: { name: 'Local test wallet', icon: ICON },
    provider: {
      connect: async () => accounts(),
      disconnect: async () => {},
      resumeSession: async () => accounts(),
      async signTransactions(txnGroup, indexesToSign) {
        const mine = new Map(keys().map(k => [k.addr.toString(), k.sk]))
        const flat = (txnGroup as unknown[]).flat() as (algosdk.Transaction | Uint8Array)[]
        return flat.map((item, i) => {
          const txn = item instanceof Uint8Array ? algosdk.decodeUnsignedTransaction(item) : item
          const sk = mine.get(txn.sender.toString())
          return sk && (!indexesToSign || indexesToSign.includes(i)) ? txn.signTxn(sk) : null
        })
      },
    },
  })
}
