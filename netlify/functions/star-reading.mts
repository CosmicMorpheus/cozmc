import Anthropic from '@anthropic-ai/sdk'
import type { Config, Context } from '@netlify/functions'
import { readDaily } from '../../src/cozmling/celestial/transits'
import { birthFacts, dailyFacts, readingProblem } from '../../src/cozmling/celestial/readingFacts'
import type { CelestialBirthRecord } from '../../src/cozmling/celestial/types'
import { claudeWriter, createReadingService, readingSettings } from '../cozmling/reading.mjs'
import { readBody, requestError, response, validateRequest } from '../cozmling/http.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'
import { accountWallet } from '../cozmling/wallet-runtime.mjs'

export const config: Config = { path: '/api/star-reading' }

/** The player's time zone, only to know which day "today" is; it is never sent to the writer. */
function zoneOrUtc(value: unknown) {
  if (typeof value !== 'string' || !value || value.length > 64) return 'UTC'
  try { return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone } catch { return 'UTC' }
}

/** Which reading this is (its day) and the sky facts it may use; null before the Cozmling has a sky. */
function readingFor(record: { name: string; celestial?: CelestialBirthRecord }, kind: 'birth' | 'daily', timeZone: unknown, now: number) {
  const sky = record.celestial
  if (!sky) return null
  if (kind === 'birth') return { day: 'birth', facts: birthFacts(sky, record.name) }
  const report = readDaily(sky, { timeZone: zoneOrUtc(timeZone), now })
  return { day: report.day, facts: dailyFacts(sky, report, record.name) }
}

export default async function starReading(request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    const settings = readingSettings(process.env)
    if (!accountConfig || !settings.enabled) return response({ error: 'disabled' }, 404)
    const badRequest = validateRequest(request, accountConfig.origin)
    if (badRequest) return badRequest
    if (request.method !== 'POST') return response({ error: 'method_not_allowed' }, 405)

    const db = await previewPool(accountConfig)
    const wallet = await accountWallet(request, accountConfig, db)
    if (!wallet) return response({ error: 'wallet_required' }, 401)
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    const service = createReadingService({
      db, write: claudeWriter(client, settings.model), model: settings.model, budgetUsd: settings.budgetUsd,
      readingFor, check: readingProblem,
    })
    return response(await service.get(wallet, await readBody(request)))
  } catch (error) {
    return requestError(error)
  }
}
