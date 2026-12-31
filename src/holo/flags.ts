/** Whether this build shows the minting of Holo cards in the Studio (docs/holo-mint.md): off unless VITE_COZMC_HOLO_MINT=1. A switched-off build leaves its code out. */
export const HOLO_MINT = import.meta.env.VITE_COZMC_HOLO_MINT === '1'
