/* Where a page crash is reported. Nothing leaves the browser today: the reporter writes to the console.
   A private alert service can be plugged in with setCrashReporter once it has had a privacy review;
   tests plug in a fake. A report carries only what helps fix the page: where it happened and the error's
   name and message, with anything that looks like an Algorand address or a long number taken out.
   No URL, wallet, form field, wish, cookie or stack trace. */
export interface CrashReport { area: string; name: string; message: string }
type Reporter = (report: CrashReport) => void

const consoleReporter: Reporter = r => console.error(`[COZMC] ${r.area} stopped working: ${r.name}: ${r.message}`)
let reporter: Reporter = consoleReporter

export function setCrashReporter(next: Reporter | null) { reporter = next ?? consoleReporter }

/** Only the parts of a message that are about the code: web addresses, Algorand addresses, transaction ids and long numbers go. */
export function scrub(message: string) {
  return message
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[url]')
    .replace(/\b[A-Z2-7]{52,58}\b/g, '[id]')        // Algorand addresses (58) and transaction ids (52)
    .replace(/\d{7,}/g, '[number]')
    .slice(0, 200)
}

export function reportCrash(area: string, error: unknown) {
  const e = error instanceof Error ? error : new Error(String(error))
  try { reporter({ area, name: e.name || 'Error', message: scrub(e.message) }) } catch { /* reporting must never break recovery */ }
}

/** A part of the site that couldn't be downloaded (offline, or an older copy after an update). */
export const isLoadFailure = (error: unknown) =>
  /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk|Unable to preload CSS/i.test(String((error as { message?: unknown })?.message ?? error))
