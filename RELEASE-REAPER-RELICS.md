# Releasing Reaper Relics: The Eclipse Gate

The cabinet (`reapers-relics`) went live on cozmc.live on 19 Dec 2026, when it was merged into `main`, as the arcade game the 10M burn unlocked. **It is not in the prize rotation yet:** the prizes are unchanged. This page holds what to do when the founder approves a date for it to join the daily prizes. None of the notices below has been sent.

## What goes live with the code

Merged into `main` and deployed (see "Deploying to cozmc.live" in `CLAUDE.md`), the game appears on the Arcade floor with free play, its own Daily Challenge board, its leaderboard and optional on-chain score posting, like every other cabinet. That part needs no date.

**Prizes do not change until the rotation entry below is added.**

## Adding it to the daily prizes

Pick a future UTC day, `YYYY-MM-DD`, on which Reaper Relics is the first prize game. Then append **one** entry to `DAILY_PRIZES.rotationUpdates` in `src/config.ts`. Leave `start`, `rotation` and every earlier entry exactly as they are, including 2026-12-04: past prize days are worked out from them.

```diff
   rotationUpdates: [
     // Draft launch date: adjust before release if needed. Starts at 00:00 UTC;
     // retain this entry after launch so historical winners keep their game.
     { start: '2026-12-04', rotation: ['stardust-run', 'moon-bounce', 'moonshot', 'brick-by-brick'] },
+    // Reaper Relics joins the prize games at 00:00 UTC on this day; retain this entry after launch.
+    { start: 'YYYY-MM-DD', rotation: ['reapers-relics', 'stardust-run', 'moon-bounce', 'moonshot', 'brick-by-brick'] },
   ],
```

From that day the prize game cycles Reaper Relics → Infinity Maze → Moon Bounce → Moonshot → Brick by Brick, one a day, and every day before it keeps its old game. `tests/prize-rotation.test.ts` checks exactly this with a test date (2027-02-01): the earlier days are unchanged, the new order runs for two full cycles, and on a Reaper Relics prize day the standings and winners, worked out by the same functions the site and the payout job use, count only valid paid Daily runs of that game. If a game has been added or removed by then, keep every current game in its current order and put `reapers-relics` first.

## Release steps

1. **Choose the date** with at least a few days' notice. The prize rules promise that changes "are announced on this page and in our Discord before they apply."
2. **Announce it** with the notice below, on the Prizes page and in Discord.
3. **Apply the diff** on a branch, run `npm test` and `npm run build`, and merge into `main`.
4. **Deploy `main` before 00:00 UTC on the start date,** following `CLAUDE.md`, then run `npm run check:live`. The site and the payout job must change together: the job runs from `main` on GitHub (00:05 UTC, backup 01:41 UTC) and decides each day's game from the config on `main` when it runs. If `main` has the new entry but the site does not (or the other way round) on the start date, players would be told one game while the prizes go to another.
5. **On the start date,** check that the Prizes page and the Daily prize card name Reaper Relics, and that the first payout run names it in Discord.

## Advance notice (not sent)

For the Prizes page, as a short note above the rules:

> **New prize game from [Weekday, Month D] at 00:00 UTC: Reaper Relics.** Send the relic stones to the tray, match them, and climb level after level toward the Eclipse Gate. From that day the prize game rotates Reaper Relics → Infinity Maze → Moon Bounce → Moonshot → Brick by Brick. Prizes and rules stay the same: 5,000 / 3,000 / 1,000 COZMC for the top three Daily Challenge scores posted that day.

For Discord:

> 🗝️ **New prize game: Reaper Relics: The Eclipse Gate**
> From **[Weekday, Month D] at 00:00 UTC**, Reaper Relics joins the daily prizes. Tap free relic stones into the tray and match them before it fills. Clear the board and the next level is dealt, each one harder than the last, until no move is left. Quick pairs build chains and faster levels score more; shuffles, hints and undos cost a little.
> New rotation: Reaper Relics → Infinity Maze → Moon Bounce → Moonshot → Brick by Brick, one game a day.
> Same prizes: 5,000 / 3,000 / 1,000 COZMC for the top three Daily Challenge runs, posted the same day.
> Play free now: https://cozmc.live/#/arcade/reapers-relics

## Rollback

- **Before the start date:** remove the new entry, merge into `main` and redeploy. No prize day has used it yet.
- **After the start date has begun:** never remove or edit the entry. Past days would change game and the payout job could pay the wrong winners. Instead append another entry that starts on a later day with the old order, `['stardust-run', 'moon-bounce', 'moonshot', 'brick-by-brick']`, announce it, then merge and deploy before that day begins.
- **To pull the cabinet itself:** take `reapersRelics` out of `GAMES` in `src/arcade/games/index.ts` only if it was never a prize game. If it ever was, leave it in the list (so past winners still have a game title), and stop it being featured with a new rotation entry as above.
- **A bad run on a prize day:** use `DAILY_PRIZES.voidScores` (one run) or `ineligible` (a wallet), as for the other games.

## Good to know

- **The scores can't prove a whole run.** Like the other games, the leaderboard keeps only scores that are possible for the game (no faster than 1,100 points a second, the most the quickest level can earn, and at most 1,000,000, since the climb has no last level), but it can't check that a run was really played. The daily review before payout is still the safeguard.
- **The new-game banner** on Home advertised Infinity Maze until 14 Dec and is now hidden. To use it for Reaper Relics, point `NEW_GAME` in `src/components/NewGameBanner.tsx` at `reapers-relics` (title, cover `/assets/reapers-relics/cover.webp`, a new `until` date and a new lead line). The cover is 4:3 (1024 × 768), so also set the banner image's `width` and `height` to 1024 and 768. That is a separate choice; nothing has been changed there.
- **The hidden relic** (a dedication that shows when a level's last pair is the two Infinity stones) is part of the game and changes nothing in the score. It is described in the README.
