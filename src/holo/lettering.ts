/* The lettering on a Holo card, the same on every device. The renderer asks for Georgia, which not every device has. So while
   the Studio is open, "Georgia" is Gelasio here (public/holo/fonts/), which has Georgia's measurements, and nowhere else on
   the site. */
import { useEffect } from 'react'

const FILE = '/holo/fonts/Gelasio-Regular.ttf'
let face: Promise<FontFace> | null = null
let users = 0

/** Loads the lettering's file: cards drawn from then on have it. Without it they have the browser's own letters. */
export async function loadLettering(): Promise<void> {
  try {
    const loaded = await (face ??= new FontFace('Georgia', `url(${FILE})`).load())
    if (users) document.fonts.add(loaded)
  } catch {
    face = null   // asked for again when the Studio is opened the next time
  }
}
/** Keeps the lettering on the page for as long as the component is. */
export function useLettering() {
  useEffect(() => {
    users++
    void loadLettering()
    return () => { if (!--users) void face?.then(f => { if (!users) document.fonts.delete(f) }, () => { /* it never loaded */ }) }
  }, [])
}
