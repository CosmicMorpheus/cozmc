/* Moving to a new address without losing anyone's progress.

   A browser keeps saved progress per address, so what a player saved on cozmc.us is invisible on cozmc.live.
   When the site moves (SITE_URL becomes cozmc.live, cozmc.us stays in FORMER_SITE_URLS):

   - leave(), on a former address: packs this browser's progress, leaves it with /api/save-transfer under a
     one-time code, and forwards to the same page on the new address with the code. A browser with nothing
     saved, or nothing new since its last hand-over, is forwarded straight away.
   - arrive(), on the new address: collects the bundle and adds it, never replacing anything already saved
     there. Where both have something different, the new address's copy wins and the incoming bundle is kept
     whole in the 'cozmc-move-backup' database, so nothing is lost either way.

   Carried: every 'cozmc…' localStorage key (scores, badges, profile, Cozmling v1 saves, Adrift, settings,
   Starprint fee receipts) and the Cozmling database. Not carried: wallet connections and wallet sign-out marks,
   which belong to the old address; players connect their wallet once more on the new one.
   Wallet accounts and their Cozmlings live on the server and are the same on both addresses. */
import { DB_NAME, openCozmlingDb } from '../cozmling/store/indexedDbRepository'
import { COZMLINGS_HIDDEN } from '../cozmling/flags'

export const MOVE_PARAM = 'cozmc-move'
/** Add to an old-address link to hand over again, e.g. after a failed collect: cozmc.us/?cozmc-move-again=1 */
export const AGAIN_PARAM = 'cozmc-move-again'
const SENT = 'cozmc-move:sent'           // on the old address: the fingerprint of the last bundle handed over
const HOP_PARAM = 'cozmc-hop'           // forwards in a row: more than one means the new address sent us back (a loop)
const BACKUP_DB = 'cozmc-move-backup'
const SKIP = /^cozmc-move|^cozmc:cozmling-signout:/
const WALLET = /^@txnlab\/use-wallet|^PeraWallet|^walletconnect|^wc@2/i
const IDB_STORES = ['companions', 'sources', 'events'] as const

type Rec = Record<string, unknown>
export interface Bundle {
  version: 1
  local: Record<string, string>
  idb: { companions: Rec[]; sources: Rec[]; events: Rec[]; meta: [string, unknown][] } | null
  /** The old address had a wallet connected: say so on arrival, as it has to be connected again. */
  wallet?: boolean
}

const req = <T,>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error ?? new Error('aborted')) })

/** A short fingerprint, to tell whether anything changed since the last hand-over (not a security measure). */
export function fingerprint(text: string) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return `${text.length}.${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}`
}

/** Everything worth carrying from this browser on this address, or null when there is nothing. */
export async function pack(storage: Storage | null, dbName = DB_NAME): Promise<Bundle | null> {
  const local: Record<string, string> = {}
  let wallet = false
  if (storage) {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (!key) continue
      if (WALLET.test(key)) wallet = true
      else if (key.startsWith('cozmc') && !SKIP.test(key)) local[key] = storage.getItem(key) ?? ''
    }
  }
  let idb: Bundle['idb'] = null
  const known = typeof indexedDB === 'undefined' ? [] : indexedDB.databases ? await indexedDB.databases().catch(() => null) : null
  if (known === null || known.some(d => d.name === dbName)) {        // can't tell (older browsers): look anyway
    const db = await openCozmlingDb(dbName)
    try {
      const tx = db.transaction([...IDB_STORES, 'meta'], 'readonly')
      const [companions, sources, events, keys, values] = await Promise.all([
        ...IDB_STORES.map(s => req(tx.objectStore(s).getAll() as IDBRequest<Rec[]>)),
        req(tx.objectStore('meta').getAllKeys()), req(tx.objectStore('meta').getAll()),
      ]) as [Rec[], Rec[], Rec[], IDBValidKey[], unknown[]]
      const meta = keys.map((k, i) => [String(k), values[i]] as [string, unknown])
      if (companions.length || sources.length || events.length || meta.length) idb = { companions, sources, events, meta }
    } finally { db.close() }
  }
  if (!Object.keys(local).length && !idb) return null
  return { version: 1, local, idb, ...(wallet ? { wallet } : {}) }
}

export interface Unpacked { added: number; kept: number }

/** Adds a bundle to this browser on this address. Anything already saved here stays as it is. */
export async function unpack(bundle: Bundle, storage: Storage | null, dbName = DB_NAME): Promise<Unpacked> {
  let added = 0, kept = 0
  for (const [key, value] of Object.entries(bundle.local ?? {})) {
    if (!key.startsWith('cozmc') || SKIP.test(key) || typeof value !== 'string' || !storage) continue
    const here = storage.getItem(key)
    if (here === null) { storage.setItem(key, value); added++ }
    else if (here !== value) kept++
  }
  if (bundle.idb) {
    const db = await openCozmlingDb(dbName)
    try {
      const tx = db.transaction([...IDB_STORES, 'meta'], 'readwrite'), finished = done(tx)
      const one = async (store: IDBObjectStore, key: IDBValidKey, value: unknown, inline: boolean) => {
        const here = await req(store.get(key))
        if (here === undefined) { inline ? store.put(value) : store.put(value, key); added++ }
        else if (JSON.stringify(here) !== JSON.stringify(value)) kept++
      }
      const work: Promise<void>[] = []
      for (const name of IDB_STORES) {
        const store = tx.objectStore(name), path = store.keyPath as string
        for (const rec of bundle.idb[name]) if (rec && typeof rec[path] === 'string') work.push(one(store, rec[path] as string, rec, true))
      }
      const meta = tx.objectStore('meta')
      for (const [key, value] of bundle.idb.meta) work.push(one(meta, key, value, false))
      await Promise.all(work)
      await finished
    } finally { db.close() }
  }
  if (kept) await keepBackup(bundle)
  return { added, kept }
}

/** The whole incoming bundle, kept aside when it differed from what was already here. */
async function keepBackup(bundle: Bundle) {
  const db = await new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(BACKUP_DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('bundles')
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error)
  })
  try {
    const tx = db.transaction('bundles', 'readwrite'), finished = done(tx)
    tx.objectStore('bundles').put(bundle, Date.now())
    await finished
  } finally { db.close() }
}

const storageOrNull = (): Storage | null => { try { const s = window.localStorage; void s.length; return s } catch { return null } }

/* ---- the pages ---- */

function screen(title: string, body: string, actions: { label: string; href?: string; onClick?: () => void }[] = []) {
  const root = document.getElementById('root') ?? document.body
  root.replaceChildren()
  const box = document.createElement('main')
  box.setAttribute('style', 'max-width:30rem;margin:18vh auto 0;padding:0 16px;font:16px/1.5 system-ui,sans-serif;color:#e8e4f0;text-align:center')
  const h = document.createElement('h1')
  h.textContent = title
  h.setAttribute('style', 'font-size:1.4rem;margin:0 0 .6rem')
  const p = document.createElement('p')
  p.textContent = body
  p.setAttribute('style', 'margin:0 0 1.2rem;opacity:.85')
  box.append(h, p)
  for (const a of actions) {
    const el = document.createElement(a.href ? 'a' : 'button')
    el.textContent = a.label
    el.setAttribute('style', 'display:inline-block;margin:.3rem;padding:.6rem 1rem;border-radius:8px;border:1px solid #8b7bd8;background:transparent;color:#e8e4f0;font:inherit;cursor:pointer;text-decoration:none')
    if (a.href) (el as HTMLAnchorElement).href = a.href
    if (a.onClick) el.addEventListener('click', a.onClick)
    box.append(el)
  }
  root.append(box)
  document.body.style.background ||= '#0d0a18'
}

/** Forwards to the new address. If the new address sends visitors back here (a misconfigured redirect), the hop
    count carried in the link grows, and after two the page stops and shows a link instead of looping. */
function forward(target: URL, hops: number) {
  if (hops >= 2) {
    target.searchParams.delete(MOVE_PARAM)
    screen('COZMC has moved', `The site now lives at ${target.host}.`, [{ label: `Go to ${target.host}`, href: target.href }])
    return
  }
  target.searchParams.set(HOP_PARAM, String(hops + 1))
  location.replace(target.href)
}

/** On a former address: hand this browser's progress over and forward to the new address. True when this page
    is leaving (the app must not start here). */
export async function leave(site: string, former: string[]): Promise<boolean> {
  if (!former.includes(location.origin)) return false
  const target = new URL(location.pathname + location.search + location.hash, site)
  const again = target.searchParams.has(AGAIN_PARAM)
  const hops = Number(target.searchParams.get(HOP_PARAM)) || 0
  for (const p of [AGAIN_PARAM, MOVE_PARAM, HOP_PARAM]) target.searchParams.delete(p)
  // the old address's offline copy would otherwise keep showing the old site
  navigator.serviceWorker?.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {})

  const storage = storageOrNull()
  let bundle: Bundle | null = null
  try { bundle = await pack(storage) } catch { bundle = null }       // storage switched off: nothing we can carry
  if (!bundle) { forward(target, hops); return true }
  const print = fingerprint(JSON.stringify(bundle))
  try { if (!again && storage?.getItem(SENT) === print) { forward(target, hops); return true } } catch { /* hand over */ }

  const send = async () => {
    screen('Bringing your progress along…', `COZMC has moved to ${target.host}. Your ${COZMLINGS_HIDDEN ? '' : 'Cozmlings, '}scores and settings are coming with you.`)   // (Cozmlings come along even while hidden)
    try {
      const res = await fetch('/api/save-transfer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'deposit', bundle }) })
      const { token } = await res.json() as { token?: string }
      if (!res.ok || !token) throw new Error(String(res.status))
      try { storage?.setItem(SENT, print) } catch { /* we'll just hand over again next time */ }
      target.searchParams.set(MOVE_PARAM, token)
      forward(target, hops)
    } catch {
      screen('Your progress is still safe here', `We couldn't bring it to ${target.host} just now. Nothing has been lost: it stays in this browser until it moves.`, [
        { label: 'Try again', onClick: () => void send() },
        { label: `Continue to ${target.host} without it`, href: target.href },
      ])
    }
  }
  await send()
  return true
}

function notice(text: string) {
  const el = document.createElement('div')
  el.setAttribute('role', 'status')
  el.textContent = text
  el.setAttribute('style', 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;max-width:min(92vw,30rem);padding:.8rem 1rem;border-radius:10px;background:#1c1630;color:#e8e4f0;border:1px solid #8b7bd8;font:15px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px #0008;cursor:pointer')
  el.addEventListener('click', () => el.remove())
  const show = () => { document.body.append(el); setTimeout(() => el.remove(), 12_000) }
  document.body ? show() : addEventListener('DOMContentLoaded', show)
}

/** On the new address: collect what the old address handed over, before the app reads any saves. */
export async function arrive(site: string, former: string[]): Promise<void> {
  if (location.origin !== new URL(site).origin) return
  const url = new URL(location.href)
  const token = url.searchParams.get(MOVE_PARAM)
  if (!token && !url.searchParams.has(HOP_PARAM)) return
  url.searchParams.delete(MOVE_PARAM)
  url.searchParams.delete(HOP_PARAM)
  history.replaceState(history.state, '', url.pathname + url.search + url.hash)      // the code is used once: don't keep it in the address bar
  if (!token) return
  const old = former[0] ? new URL(former[0]) : null
  try {
    const res = await fetch('/api/save-transfer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'collect', token }) })
    const { bundle } = await res.json() as { bundle?: Bundle }
    if (!res.ok || !bundle) throw new Error(String(res.status))
    const { kept } = await unpack(bundle, storageOrNull())
    notice(`Welcome to ${location.host}. Your progress came with you.` +
      (kept ? ' Where this browser already had progress here, that was kept, and a copy of the rest is saved too.' : '') +
      (bundle.wallet ? ' Connect your wallet once more to sign in.' : ''))
  } catch {
    notice(`We couldn't bring your progress over this time. It's still safe at ${old?.host ?? 'the old address'}: ` +
      `open ${old ? `${old.host}/?${AGAIN_PARAM}=1` : 'it'} to try again.`)
  }
}
