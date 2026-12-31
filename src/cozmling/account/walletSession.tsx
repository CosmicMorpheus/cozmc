import { useEffect, useRef, useState } from 'react'
import { ScopeType, getSignDataScheme, useWallet } from '@txnlab/use-wallet-react'
import { StartAgain } from '../../components/StartAgain'
import { useMe } from '../../components/Wallet'
import { AccountRequestError, verifyWalletChallenge, walletChallenge, walletLogout, walletSession, type WalletScheme } from './accountClient'

type SignData = ReturnType<typeof useWallet>['signData']

const logoutKey = (address: string) => `cozmc:cozmling-signout:${address}`

function pendingLogout(address: string | null) {
  try { return !!address && localStorage.getItem(logoutKey(address)) === 'pending' }
  catch { return false }
}

function rememberLogout(address: string, pending: boolean) {
  try {
    if (pending) localStorage.setItem(logoutKey(address), 'pending')
    else localStorage.removeItem(logoutKey(address))
  } catch { /* retry remains available during this visit */ }
}

function base64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
}

/** How the account signs: Falcon-1024 for a quantum account, else ed25519. An account whose
    kind isn't known yet (the wallet is still reporting it) signs as ed25519, as it always has. */
export function signingScheme(emptySignature: string | undefined): WalletScheme {
  return getSignDataScheme(emptySignature) === 'falcon-1024-det' ? 'falcon-1024-det' : 'ed25519'
}

/** Why signing in didn't work, for the visitor. The wallet is named only when it was the wallet: it didn't sign (askingWallet),
    or the server found that its signature doesn't fit (401). Anything else is the site's own trouble. */
function signInProblem(error: unknown, scheme: WalletScheme, askingWallet: boolean) {
  const answer = error instanceof AccountRequestError ? error : null
  if (answer?.status === 401 && (answer.payload as { error?: string } | null)?.error === 'invalid_challenge') return 'That message is no longer valid (it lasts five minutes). Try again and sign the new one.'
  if (!askingWallet && answer?.status !== 401) return 'The site could not check your wallet just now. Nothing is wrong with your wallet. Try again in a few minutes.'
  // (Pera's own words, @perawallet/connect: its web wallet can't sign such a message at all)
  if (error instanceof Error && /ARC-60 signing is (currently )?only supported/i.test(error.message)) return 'Pera Web cannot sign in here. Connect with the Pera app on your phone, the Pera extension or Lute instead.'
  return scheme === 'falcon-1024-det'
    ? 'Your quantum account did not sign the message. Update your wallet app (older versions cannot sign in with quantum accounts) and try again.'
    : 'The message was not verified. Check the account in your wallet and try again.'
}

export function useWalletVerification(address: string | null, signData?: SignData, scheme: WalletScheme = 'ed25519') {
  const [verified, setVerified] = useState(false)
  const [busy, setBusy] = useState(!!address)
  const [problem, setProblem] = useState('')
  const [revocationPending, setRevocationPending] = useState(() => pendingLogout(address))
  const pending = useRef<AbortController | null>(null)
  const asked = useRef(false)                      // the wallet has been asked to sign and hasn't answered yet
  const [asking, setAsking] = useState(false)      // the same, for the page
  const authority = useRef<AbortController | null>(null)
  const [sessionSignal, setSessionSignal] = useState<AbortSignal | null>(null)

  const setSession = (isVerified: boolean) => {
    authority.current?.abort()
    authority.current = isVerified ? new AbortController() : null
    setSessionSignal(authority.current?.signal ?? null)
    setVerified(isVerified)
  }

  useEffect(() => {
    if (!address) return
    if (pendingLogout(address)) {
      setBusy(false)
      return
    }
    const task = new AbortController()
    pending.current = task
    walletSession(address, task.signal).then(
      match => { if (!task.signal.aborted) setSession(match) },
      () => { if (!task.signal.aborted) setProblem('The wallet session could not be checked. Try verifying again.') },
    ).finally(() => {
      if (pending.current === task) { pending.current = null; setBusy(false) }
    })
    return () => {
      pending.current?.abort()
      pending.current = null
      authority.current?.abort()
    }
  }, [address])

  /** Asks the wallet to sign in. Called again while the wallet leaves that unanswered (a phone nobody looks at never says
      so), it starts over with a fresh message, and what the wallet may still say to the earlier one counts no more. */
  async function verify() {
    if (!address || !signData || (pending.current && !asked.current) || revocationPending) return
    pending.current?.abort()
    const task = new AbortController()
    pending.current = task
    const waitsForWallet = (yes: boolean) => { asked.current = yes; setAsking(yes) }
    waitsForWallet(false)
    setBusy(true)
    setProblem('')
    try {
      const challenge = await walletChallenge(address, scheme, task.signal)
      task.signal.throwIfAborted()
      waitsForWallet(true)
      const response = await signData(challenge.data, { scope: ScopeType.AUTH, encoding: 'base64' })
      task.signal.throwIfAborted()
      const falcon = response.scheme === 'falcon-1024-det'
      if (falcon !== (scheme === 'falcon-1024-det')) throw new Error('Signing scheme changed')
      waitsForWallet(false)
      const ok = await verifyWalletChallenge(address, challenge, {
        signature: base64(response.signature), authenticatorData: base64(response.authenticatorData),
        ...(falcon ? { scheme, signer: base64(response.signer) } : {}),
      }, task.signal)
      task.signal.throwIfAborted()
      if (!ok) throw new AccountRequestError(401, null)       // signed in, but as another wallet
      setSession(true)
    } catch (error) {
      if (!task.signal.aborted) {
        setSession(false)
        setProblem(signInProblem(error, scheme, asked.current))
      }
    } finally {
      if (pending.current === task) { pending.current = null; setBusy(false); waitsForWallet(false) }
    }
  }

  async function signOut() {
    if (!address || pending.current) return
    const task = new AbortController()
    pending.current = task
    setSession(false)
    setRevocationPending(true)
    rememberLogout(address, true)
    setBusy(true)
    setProblem('')
    try {
      await walletLogout(address, task.signal)
      task.signal.throwIfAborted()
      rememberLogout(address, false)
      setRevocationPending(false)
    } catch {
      if (!task.signal.aborted) setProblem('The account is closed here. Try signing out again to end the server session.')
    } finally {
      if (pending.current === task) { pending.current = null; setBusy(false) }
    }
  }

  return { verified, busy, asking, problem, sessionSignal, revocationPending, verify, signOut, invalidate: () => setSession(false) }
}

/** The words of the wallet account panel, for the Cozmlings (the default) or another part of the site (Starprints). */
export interface AccessWords { purpose: 'cozmling' | 'starprints' | 'cards' | 'zodiac' | 'holo'; title: string; connect: string; verify: string; signOut: string; signIn: string }
const COZMLING_WORDS: AccessWords = {
  purpose: 'cozmling', title: 'Cozmling wallet account', connect: 'Connect your Algorand wallet to adopt a Cozmling and open your account.',
  verify: 'Verify your wallet to adopt. It signs a message and costs nothing.', signOut: 'Sign out of Cozmlings', signIn: 'Use Pera or Lute to sign in to Cozmlings.',
}

export function WalletAccess({
  address, canSign, state, words = COZMLING_WORDS,
}: { address: string | null; canSign: boolean; state: ReturnType<typeof useWalletVerification>; words?: AccessWords }) {
  const { openConnect } = useMe()
  return (
    <section className="panel" aria-label={words.title}>
      <header className="panel__head"><h2>{words.title}</h2></header>
      {state.revocationPending ? (
        <div className="wallet-access">
          <p>One more step to finish closing your account session.</p>
          <button className="btn btn--ghost btn--sm" disabled={state.busy} onClick={() => void state.signOut()}>{state.busy ? 'Signing out…' : 'Retry sign-out'}</button>
        </div>
      ) : state.verified ? (
        <div className="wallet-access">
          <p>Wallet verified.</p>
          <button className="btn btn--ghost btn--sm" disabled={state.busy} onClick={() => void state.signOut()}>{words.signOut}</button>
        </div>
      ) : !address ? (
        <div className="wallet-access">
          <p>{words.connect}</p>
          <button className="btn btn--phos" onClick={() => openConnect(words.purpose)}>Connect wallet</button>
        </div>
      ) : !canSign ? (
        <div className="wallet-access">
          <p>{words.signIn}</p>
          <button className="btn btn--ghost btn--sm" onClick={() => openConnect(words.purpose)}>Choose another wallet</button>
        </div>
      ) : (
        <div className="wallet-access">
          <p>{words.verify}</p>
          <button className="btn btn--phos" disabled={state.busy} onClick={() => void state.verify()}>{state.busy ? 'Checking wallet…' : 'Verify wallet'}</button>
        </div>
      )}
      <StartAgain waiting={state.asking} again={() => void state.verify()}>Look for the request there, or start over with a new one.</StartAgain>
      {state.problem && <p role="alert">{state.problem}</p>}
    </section>
  )
}
