/* ============================================================
   THE ARCADE CONTRACT
   Every game is a plain object that draws into a <canvas>. To add a game:
   1. make a file in src/arcade/games/ that exports an ArcadeGame
   2. add it to the GAMES list in src/arcade/games/index.ts
   It gets a cabinet, a leaderboard, the Daily Challenge, on-chain score
   posting, achievements and share cards for free.
   ============================================================ */

export interface GameHud { score: number; lives: number; level: number }

export interface GameResult {
  score: number
  ms: number
  detail?: string
  /** Some games end successfully with lives remaining. Keep the final frame's exact counters. */
  finalHud?: GameHud
  victory?: string
  breakdown?: { label: string; points: number; max: number }[]
}

export type TouchButton = 'left' | 'right' | 'up' | 'jump' | 'rotate' | 'down' | 'drop' | 'hold' | 'tap' | 'thrust' | 'fire' | 'shield' | 'stick' | 'laser' | 'tow'

export interface GameHooks {
  /** call whenever the score/lives change (cheap; the cabinet throttles rendering) */
  onHud(h: GameHud): void
  /** call once when the run ends; `detail` is an optional line for the results, e.g. 'Level 4 reached · 3 levels cleared' */
  onOver(result: GameResult): void
  /** gameplay moments the cabinet turns into achievements, e.g. ('chain', 10) or ('clear', 4) */
  onEvent?(type: string, value: number): void
  /** a sentence for screen readers about what just changed, e.g. a new level and what is harder */
  onStatus?(message: string): void
}

export interface StartOptions {
  /** when set, every random gameplay choice comes from this seed (the Daily Challenge) */
  seed?: number
  /** the UTC day number of that Daily Challenge, for a game that records its runs */
  day?: number
}

/** One page of a game's introduction. The game acts it out on its own screen meanwhile (GameHandle.showIntro). */
export interface IntroPage { title: string; text: string }

export interface GameHandle {
  /** The pages that explain the game, for this mode and this device. The cabinet shows them the first time, and from "How to play". */
  intro?(daily: boolean): IntroPage[]
  /** Act out one of those pages, with `covered` (0 to 1) of the picture hidden under its words; null ends the introduction. */
  showIntro?(page: number | null, daily: boolean, covered: number): void
  /** Restore the start view and describe this mode's equipped controls. */
  prepare?(daily: boolean): string[]
  start(opts?: StartOptions): void
  destroy(): void
  setMuted(muted: boolean): void
  /** Optional pause control for games that support touch-accessible pausing. */
  setPaused?(paused: boolean): void
  /** switch cosmetic skin live */
  setSkin?(id: string): void
  /** Optional game commands for on-page buttons, e.g. Reaper Relics' 'shuffle', 'hint' and 'undo'. */
  command?(name: string): void
  /** Optional: switch to another of the game's sizes (one sizeFor gave) without ending the run. */
  setSize?(size: GameSize): void
}

export interface GameSize { width: number; height: number }

/** A cosmetic look, unlocked by holder tier (index into TIERS: 0 = Stardust … 5 = Black Hole). */
export interface Skin { id: string; name: string; tier: number }

export interface ArcadeGame {
  /** stable id — it's written into every on-chain score, never rename it */
  id: string
  title: string
  /** Optional second line of the title, e.g. a chapter name. */
  subtitle?: string
  /** A shorter name for tight places (the player card's scores), when the title is long. */
  shortTitle?: string
  tagline: string
  /** Optional illustrated cabinet artwork; the canvas cover remains the fallback and share preview. A `cover.webp` has a
      640px copy beside it, `cover-640.webp`, which small screens and the shelves use (tests/game-covers.test.ts). */
  coverArt?: string
  /** The game's artwork without any lettering (the brand kit's cover template, page 12): shown in place of `coverArt`, with
      `coverArt` as its fallback. The page names the game beside it. `cover-clean.webp`, 1280 x 960, with its 640px copy.
      Moon Bounce, Brick by Brick, Moonshot, Nightshift Salvage and COZMC Billiards since 31 Dec 2026. Reaper Relics and
      Infinity Maze keep their covers (the founder's call, 31 Dec 2026). */
  coverArtClean?: string
  controls: string[]
  /** logical canvas size; the cabinet scales it up with crisp pixels */
  width: number
  height: number
  /** Optional: a game with more than one shape, e.g. a tall board for a phone held upright. Given the window's
      size, it returns the canvas size to use; the cabinet shapes the screen to it, and asks again on resize. */
  sizeFor?(viewport: GameSize): GameSize
  /** scores above this, or faster than maxPerSecond, are left off the board */
  maxScore: number
  maxPerSecond: number
  /** tighter limits for a Daily Challenge run, when it is a shorter game than Free Play */
  dailyLimits?: { maxScore: number; maxPerSecond: number }
  /** earlier limits, for scores posted before `until` (unix seconds), oldest first: a change of rules
   * never changes a past board or prize day */
  limitsBefore?: { until: number; maxScore: number; maxPerSecond: number }[]
  /** what the HUD calls GameHud.level (default 'Lvl') */
  levelLabel?: string
  /** Counters such as modules cleared start at zero. Levels normally start at one. */
  initialLevel?: number
  /** hearts shown in the HUD (default 3, 0 hides them) */
  maxLives?: number
  /** still being playtested: its card on the arcade's shelf says so */
  playtest?: boolean
  /** show a Pause button in the cabinet's bar (the game must have setPaused and report 'pause' through onEvent) */
  pauseButton?: boolean
  /** on-screen buttons for touch screens, in display order; they press the same keys as a keyboard
   * ('stick' is a round pad under one thumb that sends STICK_EVENT, from ./keys, with how far it has slid) */
  touch?: TouchButton[]
  /** this game can draw in 3D: its cabinet gets a graphics button (src/arcade/gfx/stage.ts) */
  graphics3d?: true
  /** cosmetic skins, first one is the default */
  skins?: Skin[]
  /** paint a still frame for the cabinet thumbnail */
  drawCover(ctx: CanvasRenderingContext2D): void
  create(canvas: HTMLCanvasElement, hooks: GameHooks, opts?: { skin?: string; size?: GameSize }): GameHandle
}

/** Is an on-chain score believable for this game? (Client games can always be spoofed; this filters the obvious.)
 * Pass the score's post time (unix seconds) to judge it by the limits of its day, and the Daily's day if it is a Daily run. */
export const plausible = (g: ArcadeGame, score: number, ms: number, time?: number, day?: number | null) => {
  const limits = (time != null && g.limitsBefore?.find(l => time < l.until)) || (day != null && g.dailyLimits) || g
  return score <= limits.maxScore && score <= Math.max(500, (ms / 1000) * limits.maxPerSecond)
}

/** The six tier skins both games use, in tier order. */
export const TIER_SKINS: Skin[] = [
  { id: 'classic', name: 'Classic', tier: 0 },
  { id: 'comet', name: 'Comet', tier: 1 },
  { id: 'moon', name: 'Moon', tier: 2 },
  { id: 'planet', name: 'Planet', tier: 3 },
  { id: 'star', name: 'Star', tier: 4 },
  { id: 'blackhole', name: 'Black Hole', tier: 5 },
]
