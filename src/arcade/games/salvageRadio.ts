/** Nightshift Salvage: what is said over the radio, as silent captions. North Star AI wrote the lines; the names (Kit Vale,
 * Mara Sen, the ferry Lantern) are placeholders until Markus settles them. One line shows at a time, and none changes the game. */
export interface Line { speaker: string; text: string }
/** The satellites are numbered from 07. */
export const relayName = (id: number) => `Relay ${String(7 + id).padStart(2, '0')}`
export const RADIO = {
  start: { speaker: 'Mara', text: 'Mender, clear a lane for Farbank.' },
  latch: (id: number): Line => ({ speaker: 'Kit', text: `${relayName(id)} on the line.` }),
  scrape: { speaker: 'Mara', text: 'Cargo clipped. Check the load.' },
  delivery: { speaker: 'Mara', text: 'Relay docked at the recycler.' },
  ferry: { speaker: 'Lantern crew', text: 'Pump parts on the way. Thanks, Kit.' },
  hull: { speaker: 'Mara', text: 'Hull lost. I’m still here, Kit.' },
  time: { speaker: 'Mara', text: 'Window closed. Lantern will hold.' },
} as const
/** The longest a line may be, so it fits a phone. */
export const LONGEST = 40
