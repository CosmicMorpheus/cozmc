# COZMC Billiards in the daily prizes

Mark's calls on 30 Dec 2026: the Daily becomes a full match against the computer, the computer is Regular, and the game
joins the prizes on **Wednesday 6 Jan 2027, 00:00 UTC**. The rules and the score are in README.md, "COZMC Billiards".

| Date (UTC) | What happens, by itself once deployed |
|---|---|
| until 1 Jan | the Daily is the five shots, as before |
| Sat 2 Jan, 00:00 | the Daily becomes the scored match (`DAILY_MATCH_FROM` in `src/arcade/games/cosmicPool.ts`): four days to practise |
| Wed 6 Jan, 00:00 | its first prize day, then every seventh day (`DAILY_PRIZES.rotationUpdates`); Nightshift Salvage moves to Thu 7 Jan |
| Thu 7 Jan / Fri 8 Jan, from 00:05 | the first standings are posted / the first prizes are paid |

**Deploy `main` with this before 2 Jan, 00:00 UTC.** Later, a day's board could hold both kinds of Daily. After 6 Jan,
00:00 UTC, the site and the payout job would disagree about the prize game: then move the dates first.

For Discord (not sent from here; Mark posts it before Wednesday):

> 🎱 **New prize game: COZMC Billiards**
> From **Wednesday, Jan 6 at 00:00 UTC**, COZMC Billiards joins the daily prizes. Its Daily Challenge is one full game of eight-ball against the computer, with the same rack and the same opponent for everyone.
> Clear your seven, then pot the 8. Winning cleanly, in few strokes and with no fouls, scores the most, up to 5,000 points.
> New rotation from Wednesday: COZMC Billiards → Nightshift Salvage → Reaper Relics → Moon Bounce → Moonshot → Brick by Brick → Infinity Maze, one game a day.
> Same prizes: 5,000 / 3,000 / 1,000 COZMC for the top three Daily Challenge scores posted that day. Ties go to whoever posted first.
> The Daily match opens for practice on Saturday, Jan 2: https://cozmc.live/#/arcade/cosmic-pool/daily

**Good to know**
- Posting works as in the other games: 0.1 ALGO, which buys and burns COZMC. Play as often as you like; the best posted run counts.
- As in the other games, the leaderboard checks that a score is possible, not that it was played. The review day before payout is the safeguard.
- The match is the same for everyone, so a player who shares their exact shots helps others repeat them. Ties go to the first post.
- A browser tab opened before the deploy and never reloaded could still post a five-shot score. In review, a five-shot score is a multiple of 200 with a short time; `voidScores` drops one.

## Rollback

- **Before 6 Jan, 00:00 UTC:** remove the 2027-01-06 entry (with its tests), merge and deploy.
- **After that:** never edit the entry. Append another that starts on a later day without this game, announce it, then deploy before that day.
