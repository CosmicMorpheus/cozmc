/* The artworks as they are on their cards: their words and the seeds of their stars; and where their eyes are. */
import list from './artworks.json'
import eyes from './eyes.json'
import type { Eye } from './design.mjs'

export type ListedArtwork = { id: string; title: string; sign?: string | null; artist: string; cardLine: string; seed: number; seed2: number }
const LISTED = new Map((list as unknown as ListedArtwork[]).map(a => [a.id, a]))
export const listedArtwork = (id: string) => LISTED.get(id)
/** Where the artwork's eyes are, so that they can glow (cozmc-card.js, checkEyes): measured on its picture. Without a line here
    the Studio offers no glow of the eyes for it. */
export const eyesOf = (id: string) => (eyes as unknown as Record<string, Eye[] | undefined>)[id]
