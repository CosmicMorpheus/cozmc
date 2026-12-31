/* A wallet on a phone answers a request only when somebody looks at it, and never says that nobody has. While one is open
   (waiting), this says so after a minute and offers to start again, so nobody has to reload the page. */
import { useEffect, useState, type ReactNode } from 'react'

export function StartAgain({ waiting, again, children, className }: { waiting: boolean; again: () => void; children: ReactNode; className?: string }) {
  const [long, setLong] = useState(false)
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setLong(true), 60_000)
    return () => { clearTimeout(timer); setLong(false) }
  }, [waiting])
  if (!waiting || !long) return null
  return <p className={className} role="status">Your wallet hasn’t answered yet. {children} <button type="button" className="link" onClick={again}>Start again</button></p>
}
