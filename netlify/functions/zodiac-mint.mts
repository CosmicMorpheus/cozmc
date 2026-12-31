import type { Config, Context } from '@netlify/functions'
import { readBody, requestError, response, validateRequest } from '../cozmling/http.mjs'
import { zodiacMintServiceFor } from '../cozmling/mint-runtime.mjs'
import { mintPausedNow, previewPool, readConfig } from '../cozmling/runtime.mjs'
import { accountWallet } from '../cozmling/wallet-runtime.mjs'
import { HOLD_MINUTES, ZODIAC_CREDIT, ZODIAC_SUPPLY, zodiacSold } from '../cozmling/zodiac-mint.mjs'

export const config: Config = { path: '/api/zodiac-mint' }

/* Zodiac limited editions (netlify/cozmling/zodiac-mint.mjs; docs/zodiac-editions-plan.md): 100 numbered copies of
   each of the twelve Zodiac artworks, 20 ALGO each, paid to the team's wallet. Off unless COZMC_ZODIAC_MINT=1; the
   gallery shows nothing about buying while it's off.
   GET: the price, how many copies of each sign are left, and this wallet's copies (when its session is good).
   POST { zodiacId, sign }: start buying a copy of that sign (or, before it's paid for, carry on with it); the reply
   says what to pay. POST { zodiacId, feeTxid }: once the payment has confirmed, mint the copy (or carry on minting it).
   POST { zodiacId, action: 'deliver' }: send the copy to the wallet, once it has opted in.
   TestNet unless COZMC_ZODIAC_NETWORK=mainnet AND COZMC_ZODIAC_MAINNET=1 (Mark's switch), with their own issuer.
   Pause: COZMC_ZODIAC_PAUSED=1, or at once with the zodiac_paused flag. */
export default async function zodiacMint(request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig || !accountConfig.switches.zodiacMint) return response({ error: 'disabled' }, 404)
    const badRequest = validateRequest(request, accountConfig.origin)
    if (badRequest) return badRequest
    if (request.method !== 'GET' && accountConfig.switches.zodiacMintPaused) return response({ error: 'paused' }, 503)
    const db = await previewPool(accountConfig)
    const paused = accountConfig.switches.zodiacMintPaused || await mintPausedNow(db, 'zodiac_paused')
    if (request.method !== 'GET' && paused) return response({ error: 'paused' }, 503)
    const sales = zodiacMintServiceFor(accountConfig, db)
    const wallet = await accountWallet(request, accountConfig, db)
    if (request.method === 'GET') {
      const sold = await zodiacSold(db, sales.network)
      const left = Object.fromEntries(Object.entries(sold).map(([sign, n]) => [sign, Math.max(0, ZODIAC_SUPPLY - n)]))
      return response({ ...(await sales.info()), priceMicro: sales.priceMicro, payTo: sales.payTo, supply: ZODIAC_SUPPLY, left,
        holdMinutes: HOLD_MINUTES, credit: ZODIAC_CREDIT, paused, signedIn: !!wallet, ...(wallet ? await sales.list(wallet) : { mints: [] }) })
    }
    if (!wallet) return response({ error: 'wallet_required' }, 401)
    const body = await readBody(request)
    if (body.action === 'deliver') return response({ mint: await sales.deliver(wallet, body.zodiacId) })
    return response({ mint: await sales.mint(wallet, body.zodiacId, { feeTxid: body.feeTxid ?? null, sign: body.sign ?? null }) })
  } catch (error) {
    return requestError(error)
  }
}
