/* Pixel bitmaps shared by the site's icons (src/components/Pixel.tsx) and the arcade games.
   Plain data with no React, so the games registry stays importable in Node (the daily payout job). */

export const COZMLING_ROWS = ['...a.a...', '....a....', '..aaaaa..', '.aaaaaaa.', '.a.aaa.a.', '.aaaaaaa.', '.aa...aa.', '..aaaaa..', '...a.a...']
export const ARCADE_ROWS = ['...aaa...', '..aaaaa..', '...aaa...', '....a....', '....a....', '.aaaaaaa.', 'a.......a', 'a.aa.aa.a', 'aaaaaaaaa']
export const FLAME = ['....a....', '...aa....', '...aba...', '..abba.a.', '.abbbbaa.', '.abbcbba.', 'abbcccbba', 'abcccccba', '.abcccba.', '..aaaaa..']
export const FLAME_PAL = { a: '#ff2d2d', b: '#ff6a1a', c: '#ffd13a' }
