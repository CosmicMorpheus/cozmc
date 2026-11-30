/* Star readings written by Claude for a wallet's own Cozmlings: one birth reading for good, one daily reading a day.

   - Switched off unless COZMC_STAR_READING_AI=1 and ANTHROPIC_API_KEY (a secret Mark sets in Netlify) are both set.
   - Model: claude-haiku-5-5 unless COZMC_STAR_READING_MODEL names another. Monthly budget: COZMC_STAR_READING_BUDGET_USD
     (default 25 US dollars); once this month's readings reach it, no new ones are written and the page shows the plain one.
   - Only sky symbols are sent (readingFacts.ts): never the birthplace, birth date or time, time zone or wallet.
   - Each reading is checked against COZMC's rules (readingProblem) before it is kept; one that fails is never shown.
   - A reading is written once and kept: the same companion, kind and day always answer with the same reading, however
     many devices ask at once (a per-reading lock, then the saved copy). */
import { CozmlingRequestError, transaction } from './http.mjs'

export const READING_MODEL_DEFAULT = 'claude-haiku-5-5'
export const READING_BUDGET_DEFAULT_USD = 25
/** US dollars per million input and output tokens (Anthropic's list prices, Nov 2026). */
const PRICES = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-sonnet-5-5': [2, 10], 'claude-opus-5-5': [4, 20] }

export function readingSettings(env) {
  const budget = Number(env.COZMC_STAR_READING_BUDGET_USD ?? READING_BUDGET_DEFAULT_USD)
  return {
    enabled: env.COZMC_STAR_READING_AI === '1' && !!env.ANTHROPIC_API_KEY,
    model: env.COZMC_STAR_READING_MODEL || READING_MODEL_DEFAULT,
    budgetUsd: Number.isFinite(budget) && budget >= 0 ? budget : READING_BUDGET_DEFAULT_USD,
  }
}

export const costOf = (model, usage) => {
  const [inPrice, outPrice] = PRICES[model] ?? PRICES['claude-opus-5-5']
  return ((usage?.input_tokens ?? 0) * inPrice + (usage?.output_tokens ?? 0) * outPrice) / 1e6
}

export const READING_SYSTEM = `You write a short star reading for a Cozmling: a small, gentle cosmic companion in the COZMC game, looked after by a player.

You are given only sky symbols: its Sun, Moon and Rising signs, the Moon's phase, and either the strongest features of its birth chart (a birth reading) or how today's sky meets that chart (a daily reading).

Write warmly and simply, for all ages. Rules:
- Write about the Cozmling by its name, in the third person. Never tell the reader what they are like.
- Offer symbols and gentle possibilities ("it may feel", "a good day to notice"), never predictions or certainties about what will happen.
- Never present the sky or the signs as fixed personality traits.
- No advice about money, health or relationships. Never mention tokens, coins, crypto, wallets, buying, selling, prices or burning.
- Do not invent sky facts beyond those given.
- A title of a few words, then two or three short paragraphs of one to three sentences each.`

const SCHEMA = {
  type: 'object',
  properties: { title: { type: 'string' }, paragraphs: { type: 'array', items: { type: 'string' } } },
  required: ['title', 'paragraphs'],
  additionalProperties: false,
}

/** The writer: Claude via the Anthropic SDK. Returns the reading and its usage, or null when nothing usable came back. */
export function claudeWriter(client, model) {
  return async facts => {
    const res = await client.messages.create({
      model, max_tokens: 2000, system: READING_SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: `Write the ${facts.kind === 'birth' ? 'birth' : 'daily'} reading for these sky facts:\n${JSON.stringify(facts)}` }],
    })
    if (res.stop_reason !== 'end_turn') return { reading: null, usage: res.usage, why: res.stop_reason }   // a refusal or a cut-off
    const text = res.content.find(b => b.type === 'text')?.text
    try { return { reading: JSON.parse(text ?? ''), usage: res.usage } } catch { return { reading: null, usage: res.usage, why: 'unreadable' } }
  }
}

/* readingFor(record, kind, timeZone, now) -> { day, facts } | null (null: no sky yet); check(reading, name) -> problem | null */
export function createReadingService({ db, write, model, budgetUsd, readingFor, check, clock = Date.now }) {
  return {
    async get(wallet, input) {
      if (!wallet) throw new CozmlingRequestError('wallet_required', 401)
      const kind = input?.kind === 'birth' ? 'birth' : input?.kind === 'daily' ? 'daily' : null
      const id = input?.companionId
      if (!kind || typeof id !== 'string' || id.length > 100) throw new CozmlingRequestError('invalid_reading', 400)
      const { rows: [row] } = await db.query('SELECT snapshot FROM cozmling_account_companions WHERE wallet_address = $1 AND companion_id = $2', [wallet, id])
      if (!row) throw new CozmlingRequestError('companion_missing', 404)
      const record = row.snapshot.record
      const plan = readingFor(record, kind, input?.timeZone, clock())
      if (!plan) return { reading: null, reason: 'no_sky' }

      const saved = async q => (await q.query('SELECT title, paragraphs, model FROM cozmc_star_readings WHERE companion_id = $1 AND kind = $2 AND day = $3', [id, kind, plan.day])).rows[0]
      const shown = r => ({ reading: { title: r.title, paragraphs: r.paragraphs }, kind, day: plan.day, model: r.model })
      const already = await saved(db)
      if (already) return shown(already)

      return transaction(db, async client => {
        // one writer per reading, so two devices asking at once don't both pay for it
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`star-reading:${id}:${kind}:${plan.day}`])
        const again = await saved(client)
        if (again) return shown(again)
        const { rows: [{ spent }] } = await client.query(`SELECT coalesce(sum(cost_usd), 0)::float8 AS spent FROM cozmc_star_readings
          WHERE created_at >= date_trunc('month', now())`)
        if (spent >= budgetUsd) return { reading: null, reason: 'budget' }
        let out
        try { out = await write(plan.facts) } catch (e) {
          // the writer couldn't be reached or refused the request: say why in the logs and the answer (never the key)
          const status = typeof e?.status === 'number' ? e.status : null
          console.error('star reading: writer unavailable', status ?? '', e?.name ?? '', e?.error?.error?.type ?? '')
          const detail = typeof e?.error?.error?.message === 'string' ? e.error.error.message.slice(0, 160) : null
          return { reading: null, reason: 'unavailable', ...(status ? { status } : {}), ...(detail ? { detail } : {}) }
        }
        const cost = costOf(model, out?.usage)
        const problem = out?.reading ? check(out.reading, record.name) : out?.why ?? 'empty'
        if (problem) return { reading: null, reason: 'rejected' }
        const reading = { title: out.reading.title.trim(), paragraphs: out.reading.paragraphs.map(p => p.trim()).filter(Boolean) }
        await client.query(`INSERT INTO cozmc_star_readings (companion_id, kind, day, wallet_address, title, paragraphs, model, input_tokens, output_tokens, cost_usd)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING`,
        [id, kind, plan.day, wallet, reading.title, JSON.stringify(reading.paragraphs), model, out.usage?.input_tokens ?? 0, out.usage?.output_tokens ?? 0, cost])
        return { reading, kind, day: plan.day, model }
      })
    },
  }
}
