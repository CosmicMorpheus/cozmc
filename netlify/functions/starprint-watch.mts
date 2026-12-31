import type { Config } from '@netlify/functions'
import { cardMintServiceFor, holoMintFor, mintServiceFor, zodiacSaleFor } from '../cozmling/mint-runtime.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'

/* Every hour, while minting is switched on: is the Starprint minting account running low? If its spendable ALGO is
   under COZMC_STARPRINT_LOW_BALANCE_ALGO (default 2), it says so in the site's function logs and, if Mark has set
   COZMC_ALERT_WEBHOOK_URL (for example a private Discord channel's webhook, kept as a Netlify secret), posts a
   one-line alert there. It only reads; it never signs, sends or changes anything. The webhook URL is never logged.
   The same for the minting wallet of the Zodiac sale (zodiac-sale.mjs), and one more alert if the node doesn't say what it has: then nobody can buy either.
   And every half hour, while that sale is switched on, it writes down what has become of the offers that are out, so that a purchase whose page was closed counts. That
   comes first and runs beside the rest: Netlify stops a scheduled function after 30 seconds. (Every half hour, because the node remembers what it was sent for about 47 minutes: in time
   for every offer, also on a day without the indexer.) */
export const config: Config = { schedule: '*/30 * * * *' }
/** How long the node may take to say what an account has, in ms. */
const ANSWER_MS = 5_000

export default async function starprintWatch() {
  const accountConfig = readConfig(process.env.CONTEXT ?? 'production', process.env, process.env.SITE_ID)
  // the same issuer mints player cards (card-mint.mjs), so the watch runs while either is switched on
  if (!accountConfig?.switches.mint && !accountConfig?.switches.cardMint && !accountConfig?.switches.zodiacSale && !accountConfig?.switches.holoMint) return
  const db = await previewPool(accountConfig)
  const sale = accountConfig.switches.zodiacSale ? () => zodiacSaleFor(accountConfig, db) : null
  const reviewed = Promise.resolve().then(() => sale?.().review()).catch(error => { console.error(`The watch couldn't look at the Zodiac sale: ${(error as Error)?.message ?? error}`) })
  // the Holo cards (holo-mint.mjs) come from the sale's minting wallet, so only their offers are looked at here
  const holo = Promise.resolve().then(() => accountConfig.switches.holoMint ? holoMintFor(accountConfig, db).review() : undefined).catch(error => { console.error(`The watch couldn't look at the Holo cards: ${(error as Error)?.message ?? error}`) })
  // the accounts once an hour: a run is at the full hour or at half past, give or take the start
  if (new Date().getUTCMinutes() < 25) {
    const services = [accountConfig.switches.mint && mintServiceFor, accountConfig.switches.cardMint && cardMintServiceFor].filter(Boolean) as (typeof mintServiceFor)[]
    const seen = new Set<string>()
    for (const service of [...services.map(of => () => of(accountConfig, db)), ...(sale ? [sale] : [])]) {
      let info
      try { info = await inTime(service().info()) } catch (error) {
        // one service's trouble (a MainNet setting missing, say) doesn't stop the other's check
        console.error(`The minting watch couldn't check one minting account: ${(error as Error)?.message ?? error}`)
        if (service === sale) await say(`COZMC Zodiac editions: the sale couldn't be checked, so buyers may be turned away. Look at the function logs (docs/zodiac-sale.md).`)
        continue
      }
      if (service === sale && info.lowBalance === null) await say(`COZMC Zodiac editions: Algorand's public node doesn't answer the site just now, so nobody can buy. It usually goes on by itself, at the latest at 00:00 UTC if the day's free requests are used up.`)
      if (info.lowBalance !== true || seen.has(info.issuer)) continue
      seen.add(info.issuer)                                  // one alert per minting account
      await alert(info, service === sale)
    }
  }
  await Promise.all([reviewed, holo])
}

/** A node that never answers must not keep the rest from being looked at. */
async function inTime<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try { return await Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('no answer in time')), ANSWER_MS) })]) } finally { clearTimeout(timer) }
}

async function alert(info: { network: string; issuer: string; spendableAlgo: number | null }, zodiac: boolean) {
  const [what, level, where] = zodiac ? ['COZMC Zodiac editions', process.env.COZMC_ZODIAC_LOW_BALANCE_ALGO ?? 5, 'docs/zodiac-sale.md'] : ['COZMC Starprints and player cards', process.env.COZMC_STARPRINT_LOW_BALANCE_ALGO, 'STARPRINT-NFT-REVIEW.md']
  await say(`${what}: the ${info.network} minting account ${info.issuer} has ${info.spendableAlgo?.toFixed(3)} ALGO spendable, `
    + `under the ${level ?? 2} ALGO alert level. Top it up (see ${where}).`)
}

/** In the site's function logs and, if Mark has set one, in the channel of the alert webhook. */
async function say(text: string) {
  console.error(text)
  const hook = process.env.COZMC_ALERT_WEBHOOK_URL
  if (hook) {
    try {
      await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text }), signal: AbortSignal.timeout(ANSWER_MS) })
    } catch {
      console.error('The low-balance alert could not be posted to the alert webhook.')
    }
  }
}
