import type { Config, Context } from '@netlify/functions'
import { castStarprint } from '../../src/starprints/cast'
import { inputProblem } from '../../src/starprints/model'
import { ordinaryLimitFrom } from '../cozmling/account.mjs'
import { readBody, requestError, response, validateRequest } from '../cozmling/http.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'
import { createStarprintService } from '../cozmling/starprints.mjs'
import { accountWallet } from '../cozmling/wallet-runtime.mjs'

export const config: Config = { path: '/api/starprints' }

/* A verified wallet's Starprints (src/starprints/, netlify/cozmling/starprints.mjs). Runs where the wallet account
   runs (previews, and the live site once production is configured: runtime.mjs).
   GET: this wallet's Starprints and how many it may keep.
   POST { action: 'create', starprint: { starprintId, name, birthday, birthTime, birthplace } }: make one; the server
   casts its chart. POST { action: 'remove', starprintId }: remove one that was never sent to minting.
   Making and removing need the Starprints switch (production: COZMC_STARPRINTS_ENABLED=1); reading never does. */
export default async function starprints(request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig) return response({ error: 'disabled' }, 404)
    const badRequest = validateRequest(request, accountConfig.origin)
    if (badRequest) return badRequest
    if (request.method !== 'GET' && !accountConfig.switches.starprints) return response({ error: 'starprints_off' }, 503)

    const db = await previewPool(accountConfig)
    const wallet = await accountWallet(request, accountConfig, db)
    if (!wallet) return response({ error: 'wallet_required' }, 401)
    const service = createStarprintService({ db, cast: castStarprint, problem: inputProblem, limit: ordinaryLimitFrom(process.env) })
    if (request.method === 'GET') return response({ ...(await service.list(wallet)), open: accountConfig.switches.starprints })

    const body = await readBody(request)
    if (body.action === 'create') return response(await service.create(wallet, body.starprint))
    if (body.action === 'remove') return response(await service.remove(wallet, body.starprintId))
    return response({ error: 'invalid_action' }, 400)
  } catch (error) {
    return requestError(error)
  }
}
