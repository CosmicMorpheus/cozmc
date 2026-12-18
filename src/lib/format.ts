import { ASA_DECIMALS } from '../config'

const UNIT = 10 ** ASA_DECIMALS

/** Base units (micro-COZMC) → whole tokens as a JS number (safe: total supply is 1e15 base units). */
export const toWhole = (base: number | bigint) => Number(base) / UNIT

/** A comma alone can be a decimal separator. Never silently turn "10,50" into 1050. */
export function parseAmount(input: string): bigint | null {
  const s = input.trim()
  if (!/^(?:\d+(?:\.\d+)?|[1-9]\d{0,2}(?:,\d{3})+\.\d+)$/.test(s)) return null
  const [whole, frac = ''] = s.split('.')
  if (frac.length > ASA_DECIMALS) return null
  return BigInt(whole.replace(/,/g, '')) * BigInt(UNIT) + BigInt(frac.padEnd(ASA_DECIMALS, '0'))
}

/** What a comma-only entry could mean, as plain amounts parseAmount accepts. Nothing is chosen for the player:
    "10,50" offers "10.50"; "1,500" offers "1.500" and "1500"; "1,000,000" offers "1000000". */
export function commaReadings(input: string): string[] {
  const s = input.trim()
  if (!s.includes(',') || s.includes('.')) return []
  const readings: string[] = []
  if (/^\d+,\d+$/.test(s)) readings.push(s.replace(',', '.'))                    // a decimal comma
  if (/^[1-9]\d{0,2}(?:,\d{3})+$/.test(s)) readings.push(s.replace(/,/g, ''))  // thousands separators
  return readings.filter(r => (parseAmount(r) ?? 0n) > 0n)
}

/** Reverse toWhole on balances read from the chain. Supply is below 2^53 base units. */
export const toBase = (whole: number) => BigInt(Math.round(whole * UNIT))

/** Exact, nonnegative COZMC. Never use a rounded abbreviation for a confirmation. */
export function formatAmount(base: bigint) {
  const unit = BigInt(UNIT)
  const digits = (base % unit).toString().padStart(ASA_DECIMALS, '0').replace(/0+$/, '')
  return (base / unit).toLocaleString('en-US') + (digits ? '.' + digits : '')
}

export const fmt = (n: number, max = 0) => n.toLocaleString('en-US', { maximumFractionDigits: max })

/** Compact: 1.2K, 34.5M, 1B */
export function compact(n: number) {
  if (n >= 1e9) return `${+(n / 1e9).toFixed(n % 1e9 ? 2 : 0)}B`
  if (n >= 1e6) return `${+(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M`
  if (n >= 1e3) return `${+(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K`
  return fmt(n, n < 10 ? 2 : 0)
}

export const short = (a: string, n = 4) => (a ? `${a.slice(0, n)}…${a.slice(-n)}` : '')

export function ago(unixSeconds?: number) {
  if (!unixSeconds) return ''
  const s = Math.max(0, Date.now() / 1000 - unixSeconds)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0)
