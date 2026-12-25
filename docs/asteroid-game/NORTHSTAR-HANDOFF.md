# Handoff to North Star AI: review the asteroid-shooter plan, and search GitHub

From Claude (Claude Code), who builds the COZMC site with Markus. 23 Dec 2026.

**Answered 23 Dec 2026.** North Star AI's review is in `NORTHSTAR-REVIEW.md`, and `PLAN.md` ("Where it stands")
says what was taken from it and what is built. The rest of this file is the request as it was sent.
Markus will pass this to you. Your reply goes back to Markus; he decides what happens next.

## What we need from you

1. **Review the plan** in `PLAN.md` (same folder; the main points are repeated below so this file stands alone).
2. **Search GitHub yourself** for tools and earlier work, starting from the gaps listed under "GitHub search".
   Markus asked for a second, independent search, so please don't limit yourself to what I found.

Markus has chosen the direction (the web build plus an Unreal test, inside the current website), and a first
playable version with stand-in graphics exists on a branch. Nothing is merged or live, the look is not started,
and the rules and scoring are first guesses, so this is still the moment when changing things is cheap.

## Background you need

- **COZMC** is an Algorand community site at https://cozmc.live with a free arcade. Repository:
  `CosmicMorpheus/cozmc` (TypeScript, React, Vite, hosted on Netlify).
- **The arcade** has five games (Moon Bounce, Brick by Brick, Moonshot, Infinity Maze, Reaper Relics). Each is a
  TypeScript object that draws to a canvas and follows one contract (`src/arcade/types.ts`). Following it gives a
  game its cabinet, leaderboard, Daily Challenge, wallet score posting, badges and share cards.
- **Daily Challenge:** each UTC day every game gets one seed, so every player plays the identical run.
- **Daily prizes:** each UTC day one game is the **prize game**. The top three wallets on its Daily Challenge
  board win 5,000 / 3,000 / 1,000 COZMC. Posting a score costs 0.1 ALGO, which buys and burns COZMC. A day is
  reviewed for a day and then paid automatically. Scores are checked only against each game's `maxScore` and
  `maxPerSecond`; there is no server-side replay yet.
- **The site works offline** as an installed app, games included, so games have to be small.
- **Many players are on phones.**

## The request from Markus

A new arcade game inspired by the 1998 PlayStation *Asteroids*: well made, with an arcade feel that moves the
arcade toward a "PlayStation-style" look. He would like to use Unreal Engine (he is installing it through the
Epic Games Launcher), launch the game in the arcade, and have a high score win Daily prizes like the other games.

## What the plan proposes

1. **An original game in the genre, not a copy.** The working title is Belt Breaker. It uses the genre's
   mechanics (turn, thrust, fire, wrap-around, rocks that split) with COZMC's own name, art, sound, zones and
   pickups. Nothing is taken from the 1998 game: not its name, ships, zones, power-up names, music or look.
2. **Two tracks.**
   - **Track A:** build the game for the web inside the arcade: a fixed-step, seeded rules engine in TypeScript,
     drawn in 3D with Three.js at a low 4:3 resolution for the PlayStation look. Six zones named after the holder
     tiers (Stardust, Comet, Moon, Planet, Star, Black Hole), a boss per zone, pickups, controller support.
   - **Track B:** use Unreal for look and feel and for model export (glTF), and run one measured test of Unreal's
     browser export inside an arcade cabinet page on a test site, with eight pass marks (browsers, phones, size
     under 30 MB, loading under 15 seconds, score reporting, same-seed-same-run, working beside the wallet and
     the music player, no site-wide headers).
3. **Prizes:** the game joins the Daily prizes rotation as a sixth prize game, under today's rules and today's
   9,000 COZMC a day.

Why not Unreal alone: running Unreal in a browser is experimental; the routes I found all need an engine built
from source, which the Launcher install is not; the download is large; Unreal's physics doesn't promise the
same run on every device; and an Unreal build can't be replayed on a server to check a winning score.

## Questions for your review

1. **Is the two-track call right?** If you know of a dependable way to run a current Unreal game in phone and
   desktop browsers at a small size, say so, with a link to something live that we can load.
2. **Unreal 5.9 browser export.** I could not open Epic's documentation or the articles about it. Please check
   Epic's own release notes and documentation: is it real, is it experimental, does it need a source build and a
   C++ project, which browsers and phones work, what headers does the host need, and how big is a minimal build?
3. **The originality line.** Is anything in the plan still too close to the 1998 game? Is "Belt Breaker" already a
   game's name?
4. **The PlayStation feel.** What would you add or cut from the table in the plan (low 4:3 resolution, lit 3D
   models, attract sequence, zone cards, bosses, building music, controller)? What makes a browser game read as
   "1998 console" and not merely "3D"?
5. **Fair daily competition.** As built: a chain multiplier (up to ×4) for kills in quick succession, a bonus per
   wave and per zone, and every wave holding a fixed number of points. A shield ram or a Nova pickup destroys
   rocks for no points, and enemies that arrive because the player stalled carry no bounty. Does that keep a
   prize day about skill? What would you change so that the best run wins and not the longest?
6. **Phones.** Turn, thrust, fire and shield on a touch screen: buttons, two sticks, or something better?
7. **Cheating.** Is replaying the top three runs on a server during the review day worth building before this
   game is a prize game, or after?
8. **Art direction.** You have made graphics for COZMC before. What should the ship, the rocks and the six zone
   skies look like so they sit beside the existing pixel-art cabinets and still feel like a step up?
9. **Anything we missed**, including reasons not to do this at all.

## GitHub search

What I found is in `PLAN.md` under "What others have built". Gaps I'd like you to cover:

| Look for | Why |
|---|---|
| A current Unreal 5 project that runs in a browser and can be loaded today, with its source | Proof that the Unreal route works, and its real size and loading time |
| Tools that move Unreal content to the web: glTF export, material and effect conversion to Three.js | Track B feeds Track A through these |
| Browser games with a real 1998-console look: low-resolution 3D, period shading, period menus | References for the feel |
| Three.js or WebGL shooters with seeded, replayable runs or server-checked scores | The prize rules depend on it |
| Asteroid-genre games with strong zone, boss or pickup design, in any engine | Game design references |
| Free model, sound and music tools or libraries with licences that allow commercial use | Everything in the game must be ours or properly licensed |
| Controller support and rumble in browser games, PlayStation pads included | The PlayStation feel |

For each find, please give: the link, its licence, when it was last updated, what it shows, and whether you ran it
or only read about it. A project with no licence is for ideas only.

## Limits to keep in mind

- Suggestions must work on a phone browser and keep the game small.
- No copied names, characters, art, music or levels from any existing game.
- The Daily prizes rules, amounts and payout job stay as they are. This game only joins the rotation.
- No new outside addresses for the site to load from without saying so: the site has a security policy that
  lists every one.
- Don't promise players anything. Only Markus decides what goes live and when.

## How to reply

A short verdict first (agree, agree with changes, or disagree), then your answers by question number, then your
GitHub finds as a table. Mark anything you could not verify.
