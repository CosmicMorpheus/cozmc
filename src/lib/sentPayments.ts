/* What a page that sells something needs around its payments (the sale of the Zodiac editions, src/zodiac/ZodiacSale.tsx): a record in this
   browser of every payment from just before it is sent, time limits, the words for what a wallet didn't sign, and the way back to the panel.

   A payment's id is saved BEFORE it is sent, and kept until the network has the payment or it can never confirm any more: its window has
   closed AND an indexer that has read past that window doesn't have it. Anything less keeps waiting. */
import { useEffect, useState } from 'react'
import type algosdk from 'algosdk'
import { INDEXER } from '../config'
import { AccountRequestError } from '../cozmling/account/accountClient'

export type Net = 'testnet' | 'mainnet'
/** ref: what it pays for, by the server's reference. lastValid: the last round it can land in. */
export type Sent = { ref: string; txid: string; lastValid: number; wallet: string; net: Net }

const INDEXERS = { testnet: 'https://testnet-idx.algonode.cloud', mainnet: INDEXER }
/** How long any request may take, in ms. Only the wallet has no limit: approving can take minutes. */
export const ANSWER_LIMIT = 30_000
/** A signed payment is sent only while its window has this many rounds left (about a minute): one that lands at the very end could be missed by a
    second device, which asks once the window is over. */
export const ROUNDS_LEFT = 20

/** The request's answer, if it comes in time. After that it counts as unanswered: it is given up, and an answer that comes later changes nothing. */
export async function within<T>(request: (signal: AbortSignal) => Promise<T>, limit = ANSWER_LIMIT): Promise<T> {
  const task = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => { no(new Error('No answer in time.')); task.abort() }, limit) })
  try { return await Promise.race([request(task.signal), late]) } finally { clearTimeout(timer) }
}
/** One of the site's own services, asked as this wallet (or as nobody). Throws AccountRequestError when it refuses. */
export const askServer = (endpoint: string, wallet: string | null, body?: object) => within(async signal => {
  const response = await fetch(endpoint, {
    method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(wallet ? { 'X-COZMC-Wallet': wallet } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new AccountRequestError(response.status, payload)
  return payload && typeof payload === 'object' ? payload as Record<string, unknown> : null
})
/** No answer, or a server in trouble. Only a real answer can say that something isn't there. */
export const lost = (error: unknown) => !(error instanceof AccountRequestError) || error.status >= 500

/** Why the wallet gave no signature, for the visitor. nothing: what that means here, e.g. "nothing was sent". */
export function notSigned(error: unknown, nothing: string) {
  const said = error instanceof Error ? error.message : ''
  // browsers open a wallet's window only for a few seconds after the click, and the server and the network are asked first
  if (/pop-?ups?\b.*\bblock|block.*\bpop-?up|allow pop-?up/i.test(said)) return `Your browser blocked the wallet’s window, so ${nothing}. Allow pop-ups for this site and press the button again.`
  return /reject|cancel|declin|denied|closed/i.test(said) ? `You cancelled in your wallet, so ${nothing}.` : `Your wallet didn’t sign, so ${nothing}.`
}

/* An approval that comes after its panel has gone (another page, another account): nothing is sent for what the visitor isn't looking at any
   more, and whichever panel is on the screen then, or next, says so until something is pressed there. */
let left = false
const watching = new Set<() => void>()
export function setLeft(is: boolean) { if (is !== left) { left = is; for (const seen of watching) seen() } }
export function useLeft(): boolean {
  const [is, setIs] = useState(left)
  useEffect(() => { const seen = () => setIs(left); seen(); watching.add(seen); return () => { watching.delete(seen) } }, [])
  return is
}

/** Puts the keyboard on a panel whose pressed button has gone (or on a place in it), and brings its top back on the screen: when its details
    close the page gets shorter, and the visitor may be left far below. Its note, why nothing was paid, can stand further down than a phone
    shows: it comes on the screen too. */
export function backToPanel(panel: HTMLElement | null, place: HTMLElement | null = panel) {
  if (!panel) return
  place?.focus({ preventScroll: true })
  // (under the site's header is off the screen, too)
  const { top } = panel.getBoundingClientRect(), header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0
  if (top < header || top > innerHeight * .75) panel.scrollIntoView({ block: 'start', behavior: 'instant' })
  panel.querySelector('[class*="__note"][role="alert"]')?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
}

/** What became of a payment, by the network's own word and nobody else's: 'landed' once a node has it (they keep the last thousand rounds) or,
    later, the indexer; 'never' once it can never confirm (see above); '' while neither is known. Throws when the node doesn't answer. */
export async function whatBecame(algod: algosdk.Algodv2, { net, txid, lastValid }: Pick<Sent, 'net' | 'txid' | 'lastValid'>): Promise<'landed' | 'never' | ''> {
  const round = await within(() => algod.pendingTransactionInformation(txid).do()).then(t => Number(t.confirmedRound ?? 0),
    (e: { status?: number; response?: { status?: number } }) => { if ((e?.status ?? e?.response?.status) === 404) return 0; throw e })
  if (round > 0) return 'landed'
  if (!(Number((await within(() => algod.status().do())).lastRound) > lastValid)) return ''
  const found = await within(async signal => {
    const answer = await fetch(`${INDEXERS[net]}/v2/transactions?txid=${encodeURIComponent(txid)}`, { cache: 'no-store', signal })
    return answer.ok ? await answer.json() as { 'current-round'?: number; transactions?: unknown[] } : null
  })
  if (!Array.isArray(found?.transactions)) return ''
  return found.transactions.length ? 'landed' : Number(found['current-round']) > lastValid ? 'never' : ''
}

/** The payments of one kind that this browser has sent, each under `prefix` and its reference. */
export function sentPayments<T extends Sent>(prefix: string) {
  /** Told of every change made here; other tabs hear of it from the browser (its storage event). */
  const listeners = new Set<() => void>()
  const changed = () => { for (const heard of listeners) heard() }
  function all(): T[] {
    const found: T[] = []
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (!key?.startsWith(prefix)) continue
        try {
          const v = JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
          if (v && prefix + v.ref === key && typeof v.txid === 'string' && typeof v.wallet === 'string') found.push({ ...v, lastValid: Number.isFinite(v.lastValid) ? v.lastValid : Infinity })
        } catch { /* not ours */ }
      }
    } catch { /* private window */ }
    return found
  }
  return {
    changed, all,
    /** Saves the payment, and says whether it can be read back: only then may it be sent. */
    remember(paid: T) {
      try {
        const value = JSON.stringify(paid)
        localStorage.setItem(prefix + paid.ref, value)
        return localStorage.getItem(prefix + paid.ref) === value
      } catch { return false } finally { changed() }
    },
    /** Lets go of this payment, and of no other. */
    forget({ ref, txid }: { ref: string; txid: string }) {
      try { if ((JSON.parse(localStorage.getItem(prefix + ref) ?? 'null') as Sent | null)?.txid === txid) localStorage.removeItem(prefix + ref) } catch { /* private window */ }
      changed()
    },
    /** Can this browser keep a payment's id? Asked before the wallet is. */
    canRemember() {
      const probe = `${prefix}probe`
      try { localStorage.setItem(probe, '1'); const kept = localStorage.getItem(probe) === '1'; localStorage.removeItem(probe); return kept } catch { return false }
    },
    /** The payments this browser has sent, of which nobody knows yet what became of them; another tab's too. */
    useAll(): T[] {
      const [paid, setPaid] = useState(all)
      useEffect(() => {
        const reread = () => setPaid(all())
        reread()   // one may have been saved since the first look
        listeners.add(reread)
        addEventListener('storage', reread)
        return () => { listeners.delete(reread); removeEventListener('storage', reread) }
      }, [])
      return paid
    },
  }
}
