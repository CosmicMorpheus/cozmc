/* Which gallery content this build shows.
   - Production (npm run build): the approved content in content.ts, nothing else. The demo can't be in it:
     GALLERY_DEMO is false there, so the build drops the demo import, and vite.config.ts fails the build if it doesn't.
   - Local work (npm run dev) and the gallery preview (npm run build:gallery-demo): the demonstration placeholders
     in demo.ts. Add ?gallery=approved before the # to see exactly what production would show. */
import { useEffect, useState } from 'react'
import { APPROVED_GALLERY } from './content'
import type { GalleryContent } from './types'

/** Plain `import.meta.env.X` (no `?.`): the build replaces these exactly, so in production this is `false`. */
export const GALLERY_DEMO: boolean = import.meta.env.DEV || import.meta.env.MODE === 'gallery-demo'

/** In a demo build: ?gallery=approved shows the approved content only, as production would. */
export const approvedOnly = () => typeof location !== 'undefined' && new URLSearchParams(location.search).get('gallery') === 'approved'

export type GallerySource = { content: GalleryContent | null; demo: boolean }

export function useGalleryContent(): GallerySource {
  const wantDemo = GALLERY_DEMO && !approvedOnly()
  const [demo, setDemo] = useState<GalleryContent | null>(null)
  useEffect(() => {
    if (!GALLERY_DEMO || !wantDemo) return
    let live = true
    import('./demo').then(m => { if (live) setDemo(m.DEMO_GALLERY) })
    return () => { live = false }
  }, [wantDemo])
  if (GALLERY_DEMO && wantDemo) return { content: demo, demo: true }
  return { content: APPROVED_GALLERY, demo: false }
}
