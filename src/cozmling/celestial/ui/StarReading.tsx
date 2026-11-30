/* The star reading at the top of the Star Chart: written for this Cozmling (by Claude, on the server) when it is a
   wallet's own and written readings are switched on; otherwise, or while one isn't available, the plain reading
   worked out on the device. A written reading is kept, so it reads the same all day (or for good, for the birth sky). */
import { useEffect, useState } from 'react'
import type { WrittenReading } from '../readingFacts'

type Shown = { reading: WrittenReading; written: boolean }

async function fetchReading(wallet: string, companionId: string, kind: 'birth' | 'daily', signal: AbortSignal): Promise<WrittenReading | null> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const res = await fetch('/api/star-reading', {
    method: 'POST', signal, credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-COZMC-Wallet': wallet },
    body: JSON.stringify({ companionId, kind, timeZone }),
  })
  if (!res.ok) return null
  const body = await res.json().catch(() => null) as { reading?: WrittenReading | null } | null
  const r = body?.reading
  return r && typeof r.title === 'string' && Array.isArray(r.paragraphs) && r.paragraphs.every(p => typeof p === 'string') ? r : null
}

export function StarReading({ companionId, name, kind, wallet, plain, day }: {
  companionId: string; name: string; kind: 'birth' | 'daily'; wallet: string | null; plain: WrittenReading | null; day?: string
}) {
  const [written, setWritten] = useState<WrittenReading | null>(null)
  const [asking, setAsking] = useState(!!wallet)
  useEffect(() => {
    setWritten(null)
    if (!wallet) { setAsking(false); return }
    const stop = new AbortController()
    setAsking(true)
    fetchReading(wallet, companionId, kind, stop.signal).then(r => { if (!stop.signal.aborted) setWritten(r) }, () => {})
      .finally(() => { if (!stop.signal.aborted) setAsking(false) })
    return () => stop.abort()
  }, [wallet, companionId, kind, day])

  const shown: Shown | null = written ? { reading: written, written: true } : plain ? { reading: plain, written: false } : null
  if (!shown && !asking) return null
  return (
    <section className="panel sk-starreading" aria-labelledby={`sk-sr-${kind}`} aria-busy={asking}>
      <p className="kicker">{kind === 'birth' ? 'Birth reading' : 'Today’s reading'}</p>
      {shown ? <>
        <h2 id={`sk-sr-${kind}`}>{shown.reading.title}</h2>
        {shown.reading.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
        <p className="sl-fine sk-starreading__note">{shown.written ? <>Written for {name} by AI from its sky. A reading for reflection, not a prediction.</> : <>From {name}’s sky. A reading for reflection, not a prediction.</>}</p>
      </> : <><h2 id={`sk-sr-${kind}`}>Reading {name}’s sky…</h2></>}
    </section>
  )
}
