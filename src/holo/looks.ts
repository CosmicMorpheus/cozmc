/* The artworks as they are on their cards: their words and the seeds of their stars. */
import list from './artworks.json'

export type ListedArtwork = { id: string; title: string; sign?: string | null; artist: string; cardLine: string; seed: number; seed2: number }
const LISTED = new Map((list as ListedArtwork[]).map(a => [a.id, a]))
export const listedArtwork = (id: string) => LISTED.get(id)
