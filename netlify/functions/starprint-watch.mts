import type { Config } from '@netlify/functions'
import { cardMintServiceFor, mintServiceFor, zodiacMintServiceFor } from '../cozmling/mint-runtime.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'

/* Every hour, while minting is switched on: is the Starprint minting account running low? If its spendable ALGO is
   under COZMC_STARPRINT_LOW_BALANCE_ALGO (default 2), it says so in the site's function logs and, if Mark has set
   COZMC_ALERT_WEBHOOK_URL (for example a private Discord channel's webhook, kept as a Netlify secret), posts a
   one-line alert there. It only reads; it never signs, sends or changes anything. The webhook URL is never logged. */
export const config: Config = { schedule: '@hourly' }

export default async function starprintWatch() {
  const accountConfig = readConfig(process.env.CONTEXT ?? 'production', process.env, process.env.SITE_ID)
  // the same issuer mints player cards (card-mint.mjs); Zodiac copies have their own (zodiac-mint.mjs). The watch runs
  // while any of them is switched on
  const s = accountConfig?.switches
  if (!s?.mint && !s?.cardMint && !s?.zodiacMint) return
  const db = await previewPool(accountConfig)
  const services = [s.mint && mintServiceFor, s.cardMint && cardMintServiceFor, s.zodiacMint && zodiacMintServiceFor].filter(Boolean) as (typeof mintServiceFor)[]
  const seen = new Set<string>()
  for (const service of services) {
    let info
    try { info = await service(accountConfig, db).info() } catch (error) {
      // one service's trouble (a MainNet setting missing, say) doesn't stop the other's check
      console.error(`The minting watch couldn't check one minting account: ${(error as Error)?.message ?? error}`)
      continue
    }
    if (info.lowBalance !== true || seen.has(info.issuer)) continue
    seen.add(info.issuer)                                  // one alert per minting account
    await alert(info)
  }
}

async function alert(info: { network: string; issuer: string; spendableAlgo: number | null }) {
  const text = `COZMC minting (Starprints, player cards or Zodiac copies): the ${info.network} minting account ${info.issuer} has ${info.spendableAlgo?.toFixed(3)} ALGO spendable, `
    + `under the ${process.env.COZMC_STARPRINT_LOW_BALANCE_ALGO ?? 2} ALGO alert level. Top it up (see STARPRINT-NFT-REVIEW.md).`
  console.error(text)
  const hook = process.env.COZMC_ALERT_WEBHOOK_URL
  if (hook) {
    try {
      await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text }) })
    } catch {
      console.error('The low-balance alert could not be posted to the alert webhook.')
    }
  }
}
