# Releasing Nightshift Salvage: The Scrap Belt

The founder asked for the launch on 25 Dec 2026. The cabinet (`nightshift-salvage`) appears on the Arcade floor with
Free Play (20 levels), its own Daily Challenge board, its leaderboard and optional on-chain score posting, like every
other cabinet. **It joins the daily prizes at 00:00 UTC on Thursday 31 Dec 2026**, the date the founder chose on 25 Dec.

## In the daily prizes from 31 Dec 2026

One entry was appended to `DAILY_PRIZES.rotationUpdates` in `src/config.ts`. Never change it or an earlier one: past prize
days are worked out from them. It starts on what would have been Reaper Relics' day, so the other five keep their order
and no game comes back sooner than before:

| Day (UTC) | Tue 29 | Wed 30 | **Thu 31** | Fri 1 Jan | Sat 2 | Sun 3 | Mon 4 | Tue 5 | Wed 6 |
|---|---|---|---|---|---|---|---|---|---|
| Prize game | Brick by Brick | Infinity Maze | **Nightshift Salvage** | Reaper Relics | Moon Bounce | Moonshot | Brick by Brick | Infinity Maze | Nightshift Salvage |

`main` must be live with this entry before 00:00 UTC on 31 Dec, so the site and the payout job change together. The
Prizes page announces the change by itself until then. Thursday's standings are posted on Friday 1 Jan from 00:05 UTC and
paid on Saturday 2 Jan.

For Discord (not sent from here; the founder posts it before Thursday 00:00 UTC):

> 🛰️ **New prize game: Nightshift Salvage: The Scrap Belt**
> From **Thursday, Dec 31 at 00:00 UTC**, Nightshift Salvage joins the daily prizes. Fly a salvage tug through the wreckage, latch three dead satellites, tow each one through its recycler ring, and clear the lane before the last ferry leaves.
> New rotation from Thursday: Nightshift Salvage → Reaper Relics → Moon Bounce → Moonshot → Brick by Brick → Infinity Maze, one game a day. Wednesday's prize game is still Infinity Maze.
> Same prizes: 5,000 / 3,000 / 1,000 COZMC for the top three Daily Challenge scores posted that day. Ties go to whoever posted first.
> Practice free now: https://cozmc.live/#/arcade/nightshift-salvage

**Good to know:** a Daily run is worth 1,850 at most, so strong pilots can tie. Ties go to whoever posted first, as in
the prize rules. The leaderboard checks that a score is possible, not that the run was played; the daily review before
payout is the safeguard, as for the other games.

## The cover

`public/assets/nightshift-salvage/cover.webp` is a picture of the game's own 3D scene. To replace it, save a 4:3 WebP over it
and set its size in `NEW_GAMES`. Pictures from outside go in only once the founder confirms COZMC may use them.

## Rollback

- **Before 00:00 UTC on 31 Dec:** remove the new entry (with its tests, and `prize: true` on its banner), merge into `main`
  and deploy before then.
- **After that:** never remove or edit the entry. Append another that starts on a later day without this game, announce
  it, then merge and deploy before that day begins. Leave the game in the list, so past winners keep its title.
