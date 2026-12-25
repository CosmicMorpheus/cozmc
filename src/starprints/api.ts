/* The Starprints page's calls to the server (netlify/functions/starprints.mts). The wallet's sign-in session (a
   cookie set by /api/cozmling-wallet) proves who is asking; the header names the wallet the page expects. */
import { AccountRequestError } from '../cozmling/account/accountClient'
import { celestialProblem } from '../cozmling/celestial/validate'
import type { StarprintInput, StarprintRecord } from './model'

const ENDPOINT = '/api/starprints'

async function call(wallet: string, signal: AbortSignal, body?: object): Promise<Record<string, unknown>> {
  const response = await fetch(ENDPOINT, {
    method: body ? 'POST' : 'GET', signal, credentials: 'same-origin', cache: 'no-store',
    headers: { 'X-COZMC-Wallet': wallet, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new AccountRequestError(response.status, payload)
  return payload && typeof payload === 'object' ? payload as Record<string, unknown> : {}
}

/** A saved Starprint the page can trust enough to draw: its chart passes the same check as every saved chart. */
function readStarprint(x: unknown): StarprintRecord {
  const s = x as StarprintRecord | null
  if (!s || typeof s !== 'object' || typeof s.starprintId !== 'string' || typeof s.name !== 'string' || celestialProblem(s.chart, s.starprintId)) {
    throw new Error('A Starprint could not be read.')
  }
  return s
}

export async function listStarprints(wallet: string, signal: AbortSignal) {
  const reply = await call(wallet, signal)
  if (!Array.isArray(reply.starprints)) throw new Error('The Starprints did not load.')
  return { starprints: reply.starprints.map(readStarprint), limit: Number(reply.limit) || 10, open: reply.open !== false }
}

export async function createStarprint(wallet: string, starprint: StarprintInput, signal: AbortSignal) {
  return readStarprint((await call(wallet, signal, { action: 'create', starprint })).starprint)
}

export async function removeStarprint(wallet: string, starprintId: string, signal: AbortSignal) {
  await call(wallet, signal, { action: 'remove', starprintId })
}

/** The server's reason, as a code ("starprint_limit"), when it gave one. */
export const errorCode = (error: unknown) => error instanceof AccountRequestError ? (error.payload as { error?: string } | null)?.error : undefined

export const PROBLEMS: Record<string, string> = {
  disabled: 'Starprints aren’t open on this copy of the site.',
  starprints_off: 'Making Starprints is paused for a moment. Your Starprints are safe; try again soon.',
  starprint_limit: 'This wallet already keeps its full set of Starprints.',
  starprint_minted: 'A Starprint that has been sent to minting stays for good.',
  starprint_missing: 'That Starprint isn’t in this wallet.',
  starprint_conflict: 'That couldn’t be saved. Reload the page and try again.',
  wallet_required: 'Verify your wallet to continue.',
  invalid_birthday: 'That birthday isn’t a real date between 1900 and 2200.',
  invalid_time: 'That time of birth couldn’t be read.',
  invalid_name: 'Give it a name: letters, numbers, spaces, apostrophes and hyphens.',
  invalid_birthplace: 'That birthplace couldn’t be read. Choose it again.',
  sky_unavailable: 'The sky couldn’t be read just now. Nothing was saved; try again.',
}
export const problemText = (error: unknown) => PROBLEMS[errorCode(error) ?? ''] ?? 'That didn’t work just now. Try again: nothing is saved twice.'
