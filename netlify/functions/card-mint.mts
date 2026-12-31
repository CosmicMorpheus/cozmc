import type { Config, Context } from '@netlify/functions'
import { readBody, requestError, response, validateRequest } from '../cozmling/http.mjs'
import { FEE_MICRO } from '../cozmling/mint.mjs'
import { cardMintServiceFor } from '../cozmling/mint-runtime.mjs'
import { mintPausedNow, previewPool, readConfig } from '../cozmling/runtime.mjs'
import { accountWallet } from '../cozmling/wallet-runtime.mjs'

export const config: Config = { path: '/api/card-mint' }

/* Player card NFTs (netlify/cozmling/card-mint.mjs), for the verified wallet whose card it is. Off unless
   COZMC_CARD_MINT=1 is set where the wallet account runs (previews, or the live site once production is configured);
   the Your card page shows nothing about minting while it's off.
   GET: the issuer, the fee and this wallet's player card mints.
   POST { cardId, card }: start minting (or, before it's paid for, re-take) that snapshot of the card; the reply says what fee to pay.
   POST { cardId, feeTxid }: once the fee payment has confirmed, mint it (or carry on minting it).
   POST { cardId, action: 'deliver' }: send the minted card to the wallet, once it has opted in.
   TestNet unless COZMC_CARD_NETWORK=mainnet AND COZMC_CARD_MAINNET=1 (Mark's switch), with the same issuer key and
   manager as Starprints. Pause: COZMC_CARD_PAUSED=1, or at once with scripts/starprint-pause.mjs on --cards. */
export default async function cardMint(request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig || !accountConfig.switches.cardMint) return response({ error: 'disabled' }, 404)
    const badRequest = validateRequest(request, accountConfig.origin)
    if (badRequest) return badRequest
    if (request.method !== 'GET' && accountConfig.switches.cardMintPaused) return response({ error: 'paused' }, 503)
    const db = await previewPool(accountConfig)
    const paused = accountConfig.switches.cardMintPaused || await mintPausedNow(db, 'card_paused')
    if (request.method !== 'GET' && paused) return response({ error: 'paused' }, 503)
    const mints = cardMintServiceFor(accountConfig, db)
    const wallet = await accountWallet(request, accountConfig, db)
    // signedIn: whether this request's wallet session is still good (the page asks to verify again if it isn't)
    if (request.method === 'GET') return response({ ...(await mints.info()), feeMicro: FEE_MICRO, paused, signedIn: !!wallet, ...(wallet ? await mints.list(wallet) : { mints: [] }) })
    if (!wallet) return response({ error: 'wallet_required' }, 401)
    const body = await readBody(request)
    if (body.action === 'deliver') return response({ mint: await mints.deliver(wallet, body.cardId) })
    return response({ mint: await mints.mint(wallet, body.cardId, { feeTxid: body.feeTxid ?? null, card: body.card ?? null }) })
  } catch (error) {
    return requestError(error)
  }
}
