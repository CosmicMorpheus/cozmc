# Infinity Maze: the level climb (release plan)

Infinity Maze (`stardust-run`) changes from a three-minute maze to the level climb in `docs/LEVEL-PLAN.md`: a real maze chase that goes up a level at a time until the last life is lost. It is **in the daily prize rotation**, so its rules change only on a set day, announced ahead. Nothing here is deployed yet.

## What changes for players

- Four voidlings (Nova, Wisp, Flux, Umbra), each with its own way of hunting, taking turns to scatter and to chase. Umbra joins from level 3.
- Clear every star to finish a level. A card shows the level's points (stars, voidlings, bonus items, level bonus, speed bonus) before the next one.
- A ladder of ten levels (faster voidlings, shorter Supernovas, Nova rushing as the stars run out), then a peak where the four boards take turns.
- Bonus items under the pen twice a level, an extra life at 10,000, a life back every fourth level (up to three), wrap-around tunnels.
- No time limit. The clock that the leaderboard checks counts only time in play, not the cards between levels.

## Score limits

| | Before `MAZE_LEVELS_FROM` | From `MAZE_LEVELS_FROM` |
|---|---|---|
| Highest score | 75,000 | 3,000,000 |
| Points a second | 600 | 1,500 |

`limitsBefore` in `src/arcade/games/stardustRun.ts` judges each score by the day it was posted, so past leaderboards and prize days stay as they were. `tests/stardust-run.test.ts` checks that no level can score faster than the limit (`MAX_RATE`).

## The switch day

`MAZE_LEVELS_FROM` is **2026-12-29** (00:00 UTC), a placeholder for the founder to confirm. It was chosen because:

- Infinity Maze's prize days are every fourth day from 4 Dec 2026: 24 Dec, 28 Dec, **1 Jan 2027**, 5 Jan… 29 Dec is a Moon Bounce day, so the deploy can happen at any time that day without splitting an Infinity Maze prize day between two games.
- The first prize day on the new rules is then 1 Jan 2027.

If the date moves, pick a day that is not an Infinity Maze prize day, change `MAZE_LEVELS_FROM`, and run `npm test`.

## Steps

1. Announce the change (date, the new rules, the first prize day on them) a few days ahead.
2. On the switch day (UTC), not before: merge this branch into `main`, run `npm test` and `npm run build`, push `main`.
3. Deploy `main` to cozmc.live the same day, following CLAUDE.md ("Deploying to cozmc.live"), and run `npm run check:live`. The payout job checks scores against the limits on `main`, so the site and `main` must change together.
4. Play a level through on the live site, on a phone and a computer.

## Rollback

Redeploy the previous `main`. Scores posted on the new game stay valid only if `MAZE_LEVELS_FROM` stays in place, so revert the game files but keep the dated limits.
