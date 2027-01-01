import type { Config, Context } from '@netlify/functions'
import { readBody, requestError, response, validateRequest } from '../cozmling/http.mjs'
import { holoMintFor } from '../cozmling/mint-runtime.mjs'
import { mintPausedNow, openFor, previewPool, readConfig } from '../cozmling/runtime.mjs'
import { accountWallet } from '../cozmling/wallet-runtime.mjs'

export const config: Config = { path: '/api/holo-mint' }

/* The Holo cards from the Studio: the card of a Zodiac copy, in a look its holder made, and its payment change hands in one step (netlify/cozmling/holo-mint.mjs). Off unless
   COZMC_HOLO_MINT=1 is set where the wallet account runs.
   GET, for anyone: the price and who is paid; and for a verified wallet the Zodiac copies it holds, each with its card if it has one.
   POST { copy, design, final, quantum }: the card of that copy (its asset) in that look, offered to this wallet for about nine minutes, with the minting wallet's part of its purchase signed; or
   { making } while the pictures or the card are still being made. The card is made only with final, once the buyer has seen both. Nothing is paid by asking.
   POST { ref }: what has become of an offer: open, sold or over, by the chain.
   It is on the Zodiac sale's network. Pause: COZMC_HOLO_PAUSED=1, or at once with scripts/starprint-pause.mjs on --holo. It is open only for whom COZMC_HOLO_OPEN_FOR names: one
   wallet, or everybody. */
export default async function holoMint(request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig?.switches.holoMint) return response({ error: 'disabled' }, 404)
    const badRequest = validateRequest(request, accountConfig.origin)
    if (badRequest) return badRequest
    const db = await previewPool(accountConfig), wallet = await accountWallet(request, accountConfig, db), holo = holoMintFor(accountConfig, db)
    const paused = accountConfig.switches.holoMintPaused || await mintPausedNow(db, 'holo_paused') || !openFor(wallet, 'COZMC_HOLO_OPEN_FOR')
    if (request.method === 'GET') return response({ ...await holo.overview(wallet), paused, signedIn: !!wallet })
    const body = await readBody(request)
    if (body.ref === undefined && paused) return response({ error: 'paused' }, 503)
    if (!wallet) return response({ error: 'wallet_required' }, 401)
    if (body.ref !== undefined) return response({ offer: await holo.ask(wallet, body.ref) })
    return response(await holo.buy(wallet, { copy: body.copy, design: body.design, final: body.final === true }, { quantum: body.quantum === true }))
  } catch (error) {
    if ((error as Error)?.message === 'temporarily_unavailable') console.error('The Holo mint asked somebody to try again: the node or the indexer gave no answer, or what became of a card isn’t known yet.')
    return requestError(error)
  }
}
