# The level plan

How a COZMC arcade run climbs through levels. It was written for Reaper Relics (December 2026), which follows it. It is meant to be reused, first by Infinity Maze. **Infinity Maze now follows it too**, from the day set in `RELEASE-INFINITY-MAZE.md` (built, not yet live); the last section says how.

## The run in one paragraph

A run starts on Level 1. Clearing a level shows a short card with what it scored. A tap or Enter then deals the next level straight away. Each level is harder than the one before, and the run keeps going for as long as the player can. A run never ends in a win: it ends only when there is no way on. In Reaper Relics, that is when the tray fills, or when no move is left. The score adds up across every level cleared, and nothing is lost when the run ends. On screen the levels are called **Level 1, Level 2, Level 3…** (the cabinet's `levelLabel` is `'Level'`).

## Levels

- **Every level can be cleared.** Each level is dealt along a way through that fits that level's own limits. In Reaper Relics, the deal's way through never needs more tray spaces than the level has open. A level can be lost, but it is never impossible.
- **Each level has its own deal, from the run's seed and the level number** (`levelSeed(seed, level)`). The Daily Challenge is therefore the same climb for every player, level by level. A test can rebuild any level of any run.
- **Level 1 teaches.** It is gentle, uses the simplest rule set, and its note repeats the rule.
- **Each level names what is new.** As a level is dealt, a banner shows its number, its board's name and one line on what changed ("The eclipse seals a tray space: three are left."). The status line under the game says the same, for screen readers.

## Difficulty: a ladder, then a peak

The difficulty is a table, not a formula, so each step can be tuned and tested by itself:

1. **The ladder** (`LADDER`): one row per level for the first ten levels. Each row sets the game's difficulty knobs for that level.
2. **The peak** (`PEAK`): every level after the ladder uses the same hardest settings, with the boards taking turns. This lets the run go on with no end while the levels stay fair.

Rules for the table:

- **Move one or two knobs a level, and say which in the level's note.** The player should feel each step and know why it is harder.
- **Never give back what the player has learned to fear.** Tray spaces never come back, and the number of faces never drops. Other knobs may ease off for one level to soften a big step. For example, Level 6 seals a tray space, but its deal keeps twins closer and veils slightly fewer stones than Level 5's.
- **Tune by simulation before shipping.** A bot that plays like a careful person shows how far runs get at each level. The hard steps should cut runs down gradually, not all at once.
- **The peak is hard but fair.** It must still be clearable by construction, and the tests check that over many seeds.

Reaper Relics' knobs, for reference:

| Knob | Level 1 | Climbs to | Visible? |
|---|---|---|---|
| Board shape (48 → 72 stones) | Eclipse, 48 | six boards in turn | yes: name and size |
| Kinds of relic dealt | 12 | all 19 by Level 5 | yes |
| Veiled relics (faces hidden until free) | none | from Level 3, up to 90% of the buried stones | yes |
| Open tray spaces | 4 | 3 from Level 6, 2 from Level 11 | yes: sealed spaces are drawn |
| How far apart twins are dealt | side by side | far apart | felt, not shown |

## Help across levels

- A run starts with a small stock of help: in Reaper Relics, 2 shuffles, 3 hints and 3 undos.
- Every use costs points (100 for a shuffle, 100 for a hint, 50 for an undo), and the level card shows what was spent.
- **Some help comes back each level, and some never does.** Each new level gives back one hint and one undo, up to the starting three. Shuffles never come back. A long run therefore can't lean on help forever, but one hard level doesn't drain the rest of the run.
- Help never reaches back into an earlier level: undo stops at the start of the level.

## Score

- **Within a level:** the game's own points (in Reaper Relics, 100 a pair plus chain bonuses).
- **For each level cleared:** a level bonus of 1,000, plus a speed bonus of up to 1,800. The speed bonus loses 1 point for every 0.1 s spent on that level and is gone at three minutes.
- **Minus help used.**
- The run's score is the sum of all of it, and it is kept whole when the run ends.
- **The clock only counts play.** It stops while a level is dealt, while its card shows, and while the game is paused (pausing covers the board). Speed bonuses and the score's plausibility check both use this play time.

### The leaderboard's limits

A climb has no last level, so there is no true highest score. `plausible()` checks two numbers per game:

- `maxScore`: set as a ceiling far above any real run (1,000,000 for Reaper Relics).
- `maxPerSecond`: set at or just above the fastest any single level can score per second of play. The engine works this out (`MAX_RATE`, from the quickest possible clear of each board with the 120 ms tap lock). A test checks that the game's `maxPerSecond` (1,100) is at least that, so a real fast run is never rejected.

If a change makes levels score faster, recompute both limits and keep that test passing. The payout job checks scores with the same function, so the site and the job must go live together.

## The end of a run

- The game says why the run ended. Reaper Relics has two endings: **The tray is full**, or **No moves left** (one space left, no free twin for it, and no undo or shuffle to get out).
- The end card and the results show **Level n reached · m levels cleared**, then the breakdown: pairs, chains, level bonuses, speed bonuses, help (as a negative) and the total.
- The status line reads, for example: "The tray is full. The run ends on level 3, with 2 levels cleared."

## Checklist: adding levels to a game

1. **Engine (no DOM):** the level number in the run's state; `levelSpec(level)` built from a ladder and a peak; a per-level seed; a `nextLevel()` that deals the next level and refills help; deals that can always be cleared.
2. **Cabinet:** the phases *ready → deal → play → level card → deal → … → over*. The clock runs only in *play*. Tap or Enter skips the deal and continues from the card, which waits about a second so a stray tap can't skip it. During the deal and the card, the game keeps the arrow keys so the page doesn't scroll.
3. **HUD and page:** `levelLabel: 'Level'`; the results show the level reached and the levels cleared; the How to Play page and the README explain the climb.
4. **Score:** a level bonus and a speed bonus per level; help costs; `maxScore` and `maxPerSecond` from the fastest level, with a test.
5. **Tests:** every level's deals over many seeds can be cleared; the ladder never eases a visible knob; a run climbs by play through the ladder into the peak; help refills; each ending; the scoring sums; the fastest level passes `plausible()`.
6. **Before shipping:** tune by simulation. Take screenshots of Level 1, a level card, the first big step (Level 6 in Reaper Relics), and the end of a run, on a computer and on a phone.

## Applying it to Infinity Maze (built; goes live on the day in `RELEASE-INFINITY-MAZE.md`)

**As built:** ten ladder levels then a peak where its four boards take turns; voidling speed, Supernova length, the number of voidlings (three, then four from level 3), how early they leave the pen, the scatter/chase waves and Nova's rush as the stars run out are the knobs (`LADDER` and `PEAK` in `src/arcade/games/stardustRunEngine.ts`, tuned with the bot in `tests/stardustBot.ts`). A life comes back every fourth level, up to three. Level bonus 1,000; speed bonus 1,800 less 10 a second. Limits: `maxScore` 3,000,000 and `maxPerSecond` 1,500 from the switch day, the old limits before it.

Before the change, Infinity Maze (`stardust-run`) was a three-minute run with 3 lives. Clearing the maze's stardust started the next *orbit*, where the voidlings moved faster. The run ended at 3:00 or when the last life was lost. Its leaderboard limits were `maxScore` 75,000 and `maxPerSecond` 600.

The plan as written:

- **Orbits become levels:** Level 1, Level 2… with a level card between them (what the level scored, the run so far, what's next) and a banner as each is dealt.
- **No three-minute cap:** the run would go on until the last life is lost. The speed bonus per level would take over from the time limit as the reward for playing quickly.
- **Knobs for its ladder** (candidates, to tune by simulation): voidling speed (already rises each orbit), how closely voidlings chase rather than wander, the number of voidlings, how long a power orb lasts, how many power orbs a level has, and lanes closed off by the eclipse in later levels.
- **Help across levels:** for example, one life back every few levels, up to three.
- **Score:** dust and voidling points as now, plus a level bonus and a speed bonus per level. `maxScore` would rise to a ceiling, and `maxPerSecond` would be recomputed from the fastest possible level.

**Infinity Maze is in the daily prize rotation**, so this needs care that Reaper Relics did not:

- Change its rules from a set date, announced ahead, like a rotation change (see `RELEASE-REAPER-RELICS.md`).
- Deploy the site and `main` together, because the payout job checks scores against the game's limits on `main`.
- Never change the rules partway through a UTC day.
