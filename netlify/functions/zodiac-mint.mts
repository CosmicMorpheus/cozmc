import type { Config, Context } from '@netlify/functions'
import { readBody, requestError, response, validateRequest } from '../cozmling/http.mjs'
import { zodiacSaleFor } from '../cozmling/mint-runtime.mjs'
import { mintPausedNow, openFor, previewPool, readConfig } from '../cozmling/runtime.mjs'
import { accountWallet } from '../cozmling/wallet-runtime.mjs'

export const config: Config = { path: '/api/zodiac-mint' }

/* The sale of the Zodiac editions: a numbered copy and its payment change hands in one step (netlify/cozmling/zodiac-sale.mjs, docs/zodiac-sale.md). Off unless
   COZMC_ZODIAC_MINT=1 is set where the wallet account runs.
   GET, for anyone: the price, who is paid, how many copies of each sign are sold; and for a verified wallet the copies it has bought here.
   POST { sign, quantum }: a copy of that sign, offered to this wallet for about nine minutes, with the minting wallet's part of its purchase signed; or
   { making } while the copy is still being made. Nothing is paid by asking.
   POST { ref }: what has become of an offer: open, sold or over, by the chain.
   While paused nothing is offered. What was offered before can still go through, so the rest goes on answering.
   TestNet unless COZMC_ZODIAC_NETWORK=mainnet AND COZMC_ZODIAC_MAINNET=1 (Mark's switch). Pause: COZMC_ZODIAC_PAUSED=1, or at once with
   scripts/starprint-pause.mjs on --zodiac. It is open only for whom COZMC_ZODIAC_OPEN_FOR names: one wallet, or everybody. */
export default async function zodiacMint(request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig?.switches.zodiacSale) return response({ error: 'disabled' }, 404)
    const badRequest = validateRequest(request, accountConfig.origin)
    if (badRequest) return badRequest
    const db = await previewPool(accountConfig), wallet = await accountWallet(request, accountConfig, db), sale = zodiacSaleFor(accountConfig, db)
    const paused = accountConfig.switches.zodiacSalePaused || await mintPausedNow(db, 'zodiac_paused') || !openFor(wallet, 'COZMC_ZODIAC_OPEN_FOR')
    // signedIn: whether this request's wallet session is still good (the page asks to verify again if it isn't)
    if (request.method === 'GET') return response({ ...await sale.overview(wallet), paused, signedIn: !!wallet })
    const body = await readBody(request)
    if (body.ref === undefined && paused) return response({ error: 'paused' }, 503)
    if (!wallet) return response({ error: 'wallet_required' }, 401)
    if (body.ref !== undefined) return response({ offer: await sale.ask(wallet, body.ref) })
    return response(await sale.buy(wallet, body.sign, { quantum: body.quantum === true }))
  } catch (error) {
    // (requestError writes down only what went wrong here. This is the network's trouble, and buyers are turned away by it)
    if ((error as Error)?.message === 'temporarily_unavailable') console.error('The Zodiac sale asked somebody to try again: the node or the indexer gave no answer, or what became of a copy isn’t known yet.')
    return requestError(error)
  }
}
