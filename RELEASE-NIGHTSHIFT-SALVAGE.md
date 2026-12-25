# Releasing Nightshift Salvage: The Scrap Belt

The founder asked for the launch on 25 Dec 2026. The cabinet (`nightshift-salvage`) appears on the Arcade floor with
Free Play (20 levels), its own Daily Challenge board, its leaderboard and optional on-chain score posting, like every
other cabinet. **It is not a prize game yet:** no prize day changes with this release.

## Adding it to the daily prizes (waiting on the founder's date)

Append one entry to `DAILY_PRIZES.rotationUpdates` in `src/config.ts`. Never change an earlier one: past prize days are
worked out from them.

```ts
{ start: '<date>', rotation: ['nightshift-salvage', 'reapers-relics', 'moon-bounce', 'moonshot', 'brick-by-brick', 'stardust-run'] },
```

Start on a day that would have been Reaper Relics' turn (**Thu 31 Dec 2026**, Tue 5 Jan 2027, Sun 10 Jan, and every
fifth day after). Then the other five keep their order and no game comes back sooner than it does now.

With it:

1. In `NEW_GAMES` (`src/components/NewGameBanner.tsx`), set this game's `prize: true` and drop its `note`.
2. In `tests/prize-rotation.test.ts`, empty `NOT_YET_PRIZED` and check the new entry the way Reaper Relics' is checked;
   update the test in `tests/salvage.test.ts` that says it is in no prize rotation.
3. Merge into `main` and deploy before 00:00 UTC on the day, so the site and the payout job change together. The Prizes
   page announces the change by itself from that deploy; the founder posts it in Discord.

**Know before then:** a Daily run is worth 1,850 at most, so strong pilots can tie. Ties go to whoever posted first, as in
the prize rules. The leaderboard checks that a score is possible, not that the run was played; the daily review before
payout is the safeguard, as for the other games.

## The cover

`public/assets/nightshift-salvage/cover.webp` is a picture of the game's own 3D scene. To replace it, save a 4:3 WebP over it
and set its size in `NEW_GAMES`. Pictures from outside go in only once the founder confirms COZMC may use them.

## Rollback

Until it has been a prize game, move `salvage` back to `IN_THE_WORKS` in `src/arcade/games/index.ts`, take its banner
out of `NEW_GAMES` and deploy `main`. Scores already posted stay on chain and show again when it returns. Once it has
been a prize game, leave it in the list and stop featuring it with a new rotation entry.
