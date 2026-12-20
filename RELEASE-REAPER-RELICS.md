# Releasing Reaper Relics: The Eclipse Gate

The cabinet (`reapers-relics`) went live on cozmc.live on 19 Dec 2026, when it was merged into `main`, as the arcade game the 10M burn unlocked. **It joins the daily prizes at 00:00 UTC on Monday 21 Dec 2026**, the date the founder chose on 19 Dec. The rotation entry is in `main`, and the Prizes page announces the change until it starts. The Discord notice below is for the founder to post before then.

## What goes live with the code

Merged into `main` and deployed (see "Deploying to cozmc.live" in `CLAUDE.md`), the game appears on the Arcade floor with free play, its own Daily Challenge board, its leaderboard and optional on-chain score posting, like every other cabinet. That part needs no date.

**Prizes changed only with the rotation entry below:** every day up to Sunday 20 Dec keeps its old game.

## Adding it to the daily prizes (done: 21 Dec 2026)

One entry was appended to `DAILY_PRIZES.rotationUpdates` in `src/config.ts`, with Monday 21 Dec 2026 as the first day on which Reaper Relics is the prize game. `start`, `rotation` and every earlier entry stay exactly as they are, including 2026-12-04: past prize days are worked out from them.

```diff
   rotationUpdates: [
     // Draft launch date: adjust before release if needed. Starts at 00:00 UTC;
     // retain this entry after launch so historical winners keep their game.
     { start: '2026-12-04', rotation: ['stardust-run', 'moon-bounce', 'moonshot', 'brick-by-brick'] },
+    // Reaper Relics joins the prize games at 00:00 UTC on Monday 21 Dec 2026. …
+    { start: '2026-12-21', rotation: ['reapers-relics', 'moon-bounce', 'moonshot', 'brick-by-brick', 'stardust-run'] },
   ],
```

From that day the prize game cycles Reaper Relics → Moon Bounce → Moonshot → Brick by Brick → Infinity Maze, one a day, and every day before it keeps its old game:

| Day (UTC) | Sat 19 | Sun 20 | **Mon 21** | Tue 22 | Wed 23 | Thu 24 | Fri 25 | Sat 26 |
|---|---|---|---|---|---|---|---|---|
| Prize game | Brick by Brick | Infinity Maze | **Reaper Relics** | Moon Bounce | Moonshot | Brick by Brick | Infinity Maze | Reaper Relics |

Reaper Relics goes in where the old cycle would have started again with Moon Bounce, so the other four keep their order and Infinity Maze, the prize game on Sunday 20 Dec, comes round last. (The order first drafted here, with Infinity Maze second, would have made it the prize game on both 20 and 22 Dec.)

`tests/prize-rotation.test.ts` checks this: every earlier day is unchanged, the new order runs for three full cycles, no game comes round again sooner than four days across the change, the Prizes page notice runs until 00:00 UTC on the day, and on a Reaper Relics prize day the standings and winners, worked out by the same functions the site and the payout job use, count only valid paid Daily runs of that game.

## Release steps

1. **Choose the date.** Done: Monday 21 Dec 2026, chosen on Saturday 19 Dec. The prize rules promise that changes "are announced on this page and in our Discord before they apply."
2. **Announce it.** The Prizes page does this by itself from the deploy until 00:00 UTC on the day (below). Post the Discord notice below before then.
3. **Apply the diff** on a branch, run `npm test` and `npm run build`, and merge into `main`. Done on 19 Dec.
4. **Deploy `main` before 00:00 UTC on the start date,** following `CLAUDE.md`, then run `npm run check:live`. The site and the payout job must change together: the job runs from `main` on GitHub (00:05 UTC, backup 01:41 UTC) and decides each day's game from the config on `main` when it runs. If `main` has the new entry but the site does not (or the other way round) on the start date, players would be told one game while the prizes go to another.
5. **On the start date,** check that the Prizes page and the Daily prize card name Reaper Relics, and that the 00:05 UTC payout post in Discord names it as today's prize game. Monday's standings are posted on Tuesday 22 Dec at 00:05 UTC and paid on Wednesday 23 Dec at 00:05 UTC.

## Advance notice

The Prizes page shows this at the top until 00:00 UTC on Monday 21 Dec, then drops it by itself. It is built from the rotation entry (`RotationNotice` in `src/tabs/Prizes.tsx`), so it always matches the schedule:

> **Reaper Relics: The Eclipse Gate joins the daily prizes on Monday, Dec 21 at 00:00 UTC.** Match relics in the tray, clear the board, and climb level after level to the Eclipse Gate. From that day the prize game rotates Reaper Relics → Moon Bounce → Moonshot → Brick by Brick → Infinity Maze, one a day. Prizes and rules stay the same: 5,000 / 3,000 / 1,000 COZMC for the top three Daily Challenge scores posted that day.

For Discord (not sent from here; post it before Monday 00:00 UTC):

> 🗝️ **New prize game: Reaper Relics: The Eclipse Gate**
> From **Monday, Dec 21 at 00:00 UTC**, Reaper Relics joins the daily prizes. Tap free relic stones into the tray and match them before it fills. Clear the board and the next level is dealt, each one harder than the last, until no move is left. Quick pairs build chains and faster levels score more; shuffles, hints and undos cost a little.
> New rotation from Monday: Reaper Relics → Moon Bounce → Moonshot → Brick by Brick → Infinity Maze, one game a day. Sunday's prize game is still Infinity Maze.
> Same prizes: 5,000 / 3,000 / 1,000 COZMC for the top three Daily Challenge scores posted that day.
> Play free now: https://cozmc.live/#/arcade/reapers-relics

## Rollback

- **Before the start date (until 00:00 UTC on Monday 21 Dec):** remove the new entry, merge into `main` and redeploy before then. No prize day has used it yet, and the Prizes page notice goes with it.
- **After the start date has begun:** never remove or edit the entry. Past days would change game and the payout job could pay the wrong winners. Instead append another entry that starts on a later day with the old order, `['stardust-run', 'moon-bounce', 'moonshot', 'brick-by-brick']`, announce it, then merge and deploy before that day begins.
- **To pull the cabinet itself:** take `reapersRelics` out of `GAMES` in `src/arcade/games/index.ts` only if it was never a prize game. If it ever was, leave it in the list (so past winners still have a game title), and stop it being featured with a new rotation entry as above.
- **A bad run on a prize day:** use `DAILY_PRIZES.voidScores` (one run) or `ineligible` (a wallet), as for the other games.

## Good to know

- **The scores can't prove a whole run.** Like the other games, the leaderboard keeps only scores that are possible for the game (no faster than 1,100 points a second, the most the quickest level can earn, and at most 1,000,000, since the climb has no last level), but it can't check that a run was really played. The daily review before payout is still the safeguard.
- **The new-game banner** on Home (`NEW_GAME` in `src/components/NewGameBanner.tsx`) shows Reaper Relics from 20 Dec until 31 Dec 2026 at 00:00 UTC, then hides itself with no deploy. Its prize line follows the schedule: "Joins the daily prizes Monday, Dec 21", then "Today's prize game!" on its days and the next prize day in between. Visitors who closed the Infinity Maze banner see this one, since closing is remembered per game. `tests/new-game-banner.test.ts` checks that it names the real game and cover, at the file's real size, and ends within 30 days of the first prize day.
- **The hidden relic** (a dedication that shows when a level's last pair is the two Infinity stones) is part of the game and changes nothing in the score. It is described in the README.
