# A PlayStation-style space game for the COZMC arcade: plan

By Claude (Claude Code) for Markus, 23 Dec 2026. **The game went live on cozmc.live on 25 Dec 2026** (`RELEASE-NIGHTSHIFT-SALVAGE.md`); what follows is its history. `NORTHSTAR-HANDOFF.md` asked
North Star AI to review this plan; its review is in `NORTHSTAR-REVIEW.md`, and this page now follows it.

Title: **Nightshift Salvage**, subtitle **The Scrap Belt** (Markus, 25 Dec 2026; the notes below call it by its earlier
subtitle, Last Ferry). A free browser game is already called Scrap Belt, so that is not the main title; a basic web
search found no game called Nightshift Salvage, and nobody has checked trademarks. Its
permanent id is `nightshift-salvage`, written into every score (test sites used `salvage-preview` until 25 Dec).

## Where it stands

**Decided by Markus, 23 Dec 2026:** build it for the web inside the current website, with instant play from an
arcade cabinet and a camera behind the ship. Unreal is the place to find the look, and gets one measured
browser test.

**What North Star's review changed.** It agreed with the web build and asked for a different game. The first
design (Belt Breaker: a wrapping field, splitting rocks, gun pickups, a boss per zone) sat too close to the
genre's best-known game, and its name is already a space shooter on itch.io. The game is now a salvage job seen
from behind the tug:

- You fly a salvage tug down the old Earth departure lane. Three dead satellite modules sit in it.
- Latch a module and it trails on a tether, swinging wide behind you. Thread it past the wreckage and through a
  recycler ring.
- With all three gone the lane lights turn green and the last ferry crosses.
- The score is bounded: 150 a module, up to 150 for how it was handled (condition 60, steady tow 45, docking 45), 900
  for the ferry and up to 50 for bringing the tug home unhurt. 1,850 at most. Nothing pays for waiting.

**Built: Last Ferry, a first playable version** (`src/arcade/games/salvage*.ts`):

| Asked for in the review | What is built |
|---|---|
| Rules once, in plain TypeScript; Three.js only draws | `salvageEngine.ts` has no drawing in it. `salvageScene.ts` reads the state and draws it |
| The tow as one weighted body on a tether, on the same fixed step as everything else | Done. The same inputs give the same swing every time |
| A chase camera that never rolls; the tug banks | Done. Hull low in frame, the next gap above it |
| 320 × 240 beside 640 × 480 on the same phone | Both, as the classic picture. The full picture (below) is now what opens. `V`, or pause and tap the bottom strip, goes round all three |
| Instruments at screen sharpness; green latch, amber chevron for strain, cyan ring for approach | Done, plus a load scope that shows the load against the ring when it swings out of sight |
| One thumb to fly, one to tow; left-handed placement | A round thumb pad and a TOW button, with "Swap sides" |
| Controller: stick and face button, pause, rumble if the pad has it | Written from the standard. **No physical pad has been tried** |
| Load the 3D code when the cabinet opens | Done: about 156 KB compressed (602 KB unpacked), in its own file. Until its view is ready, and on a device that can't draw 3D, a flat 2D view plays |
| Offline | The 3D file is in the offline list of a build that shows the game. **Not yet tried offline in a browser** |
| Record inputs from the first build | Every run's inputs are recorded; the device keeps the last run and the day's best Daily run. Sending a posted run's recording to be checked is not built. `verify()` replays a recording with nothing drawn and checks its score |
| One recorded run to compare two devices | The cabinet replays a recorded contract unseen when it opens and shows `CHECK` with the run's code (`DEMO.fingerprint` in `salvageDemo.ts`) and `OK`, or says it differs. Node and Chromium agree here; two real phones are still to do |
| An attract sequence | The same recorded contract plays on the screen before a run |
| "In playtest" on the shelf | Its card said so until the launch |
| A clean frame of the ferry for the share card | The last frame has the ferry alongside under green lights. **The share card itself has not been made and looked at** |
| A temporary id on staging | Was `salvage-preview`; `nightshift-salvage` since the launch |

**How to see it:** `npm run dev`, then Arcade, then Nightshift Salvage. It is a released game, in every build since
25 Dec 2026.

**The full picture (24 Dec 2026),** asked for by Markus, on every object in the scene:

- `salvageLook.ts`: physically based materials (colour, normal, occlusion/roughness/metalness maps, generated when the
  cabinet opens, so nothing is downloaded), lit by one sun and a half-float sky panorama filtered for each roughness.
- `salvagePipeline.ts`: motion and depth, contact shadows and occlusion, the shadow-mapped HDR picture with haze, temporal
  anti-aliasing, bloom, motion blur per object, the ACES film curve. A finished model joins with `fit(material, shared)`:
  tried with the art packet's textured models outside the repo, and they work unchanged.
- `salvagePace.ts`: five settings, moving down on a slow device, then to the classic picture. About 73 draws and
  100,000 triangles a frame, counting every pass.
- Reflections are of the sky, Earth and sun. Objects do not reflect each other.
- The frame rate is **not measured**: no real graphics chip has run it yet, only a software one.
- On a phone held sideways the stick and TOW are now either side of the picture.
- **A quicker pace (rules 9),** after the founder's first play of the levels on 25 Dec 2026 ("could play a little quicker"):
  - The tug, the winch and the laser run a fifth faster, it slows less for a ring (80% instead of 70%), and the ferry crosses in
    4 seconds, not 5. A clean mission takes about 55 seconds, down from 68. Daily and Free Play share the pace.
  - Sideways speed is as it was, taken up more quickly: test pilots with slow hands crashed far more when it went up too.
- **Free Play levels (rules 8),** agreed by the founder on 24 Dec 2026. Daily stays one mission, and its runs come out as before:
  - Each ferry across opens the next of 20 levels: two more pieces of wreckage a level, closer to the way through, and 20
    seconds less, down to 2:10. From level 17 the pieces grow instead. The score adds up; a crossing patches one hit to the
    hull and earns the next laser upgrade, which the device keeps. The run ends when the hull or a level's time runs out.
  - On test pilots: slow hands get to levels 1 to 4, quicker ones usually to 11 to 20 (about 19 minutes). The founder has played it; nobody else yet.
  - The Daily board takes at most 1,850 for a run, so a Free Play score can't be posted as a Daily one.
- **North Star's third handoff, the introduction and the wording** (rules still 7; simulated runs come out the same):
  - From North Star: clearer firing prompts, a recoil arrow, a DETACH button, a stick and buttons that survive a pause, a preview of the board place before posting (earlier posts win ties), and a local check of a Daily recording (`salvageDaily.ts`; nothing is sent).
  - The founder's standing rule: everything follows the COZMC brand kit (`brand/`): its colours, Silkscreen for big words only, Saira for the rest.
  - The founder asked for sharp, easy-to-read wording. The words are drawn at the screen's own sharpness in every picture setting and grow on small screens; this game has no scanlines.
  - The founder asked for an introduction. Six pages, each acted out by part of the recorded contract, open the first time and from "How to play".
  - From the founder's play test: green brackets are only ever a satellite to latch. Rocks to shoot are red, rocks to steer around amber.
  - Not yet tried on a real phone or with a real controller.
- **Waylight and the speeds (rules 7),** from North Star's second handoff, with changes agreed by the founder:
  - Three tiers of salvage laser: Rivet Spark (a straight pulse), Riverfork (two more to the sides), Farbank Bell (held until
    the ring closes, it splits a marked asteroid). F, the left mouse button, FIRE on a touchscreen, or X / □ / the right trigger.
  - Free Play earns the second and third with one finished contract each, and 120% straights with the next. Every Daily run
    has Farbank Bell and 110% straights (`DAILY_RIG`); `verify` turns down a Daily recording flown with anything else.
  - A marked asteroid sits on the tow line of the second and third satellites. The first stays a lesson.
  - **Firing has a price:** the recoil swings the load out. On 60 lanes, going through an early split earned the test pilot about
    1 point a tow more than going round, and was the better way on 53% of them. Let go under about 30 units away, the pieces clip the load.
  - Speeds, as shares of cruise: 100% to the latch, 110% down the open straight, 100% by the rock, 70% for the ring. White lights
    mark the first change and amber ones the last, which is past the last wreckage.
  - Broken wreckage is put back once it is 100 units behind, so an empty lap flown to clear it gains nothing.
  - From latch to rock is now 4 to 4.6 seconds (it would have been 3.3). Nothing broken is worth a point, and 1,850 is still the most.
  - Not built: the HOME panel, which waits with the rest of *Two Ways Home* for the rights, and North Star's other way of scoring.
- **Steering is proportional (rules 4):** a stick or thumb steers by how far it is tilted, in tenths; a key starts at under half
  and is full a tenth of a second later, so a tap is a nudge. On 100 lanes a stick pilot's middle score is 1,720 and a
  keyboard pilot's 1,708, so neither is the one to have.
- **The first satellite is a lesson (rules 5):** on every lane, Free Play and Daily alike, it is within reach of a tug that never
  steers, its ring is a small turn further on and the wreckage hangs clear of the way. Until a device's first delivery the
  screen also says what to do next (`lesson`); the words change nothing in the run. It can also be
  latched for a second and a half, where the others allow two thirds of one.
- **The load no longer hides the tug:** the camera stands back and higher while towing (`TOW_CAM`), and the load is drawn
  see-through while it is in front of the tug (`covering`). The camera alone was not enough: most of the hiding is just after
  latching, as the load drifts back past the tug.

**Not done:**

- Real models. Everything is still built from simple shapes, now bevelled and textured. North Star's order is right: models come after a new
  pilot can judge a gap, latch and deliver.
- **Scoring, reworked 24 Dec 2026** as North Star suggested, spread over three modules. On 100 lanes the test pilot scores
  1,643 to 1,765 (before: 1,800 to 1,825 on eight). The same pilot with slowed reactions scores 1,391 to 1,563 and finishes
  66 of 100. No person has played it, so the weights are still a first guess.
- **North Star's art and story packet (23 Dec 2026) is not in this repo.** The repo is public and the rights to the art and
  to *Two Ways Home* are unconfirmed. Its seven radio lines are in (`salvageRadio.ts`), with placeholder names. Once the
  rights are confirmed: Mender, Relay 07 and Basin replace the simple shapes, scaled to `TUG_RADIUS` and `CARGO_RADIUS`.
- Timings on a real phone: cold download, tap to first control, frame rate after ten minutes.
- The cutter, the other five sectors, music, badges, the release note, replay checking on the server side, and
  anything to do with prizes.
- The Unreal browser test.

**Belt Breaker** is still on the branch and still shows in local work, beside the new game. It was reviewed
out; whether to delete it is Markus's call.

**One thing added to the site's code:** the library Three.js (MIT, pinned at 0.188.0). It loads only when this
cabinet opens. `tests/cosmic-vortex.test.ts` lists the site's libraries and now names it.

**What I checked of the review's GitHub list:** all nine projects I looked up exist under the names given.
GitHub's own listing shows no detected licence for jfxr and an unrecognised one for Space Pirates, where the
review says BSD-3-Clause and Apache-2.0: read each LICENSE file before using either. Nothing from any of them is
in the build.

Everything below this line is the first plan, kept for the record. Where it describes Belt Breaker's rules, the
review and the table above replace it. The sections on Unreal, the arcade and Daily prizes still apply, with the
corrections under "Unreal: what North Star confirmed".

## Unreal: what North Star confirmed

My first notes on Unreal 5.9 came from search summaries. North Star read Epic's pages (links in its review):

- The browser export is real and **experimental**: WebAssembly and WebGPU.
- For 5.9, Epic's announcement says a source build and a C++ project are needed; its packaging guide also
  accepts the Launcher's Windows copy. So: try the Launcher copy first with a small C++ project, the Visual
  Studio C++ workload and Emscripten 6.0.10, and look under Platforms, SDK Management, Wasm. Fall back to a
  source build only if the target is missing.
- It needs its own address with special headers (COOP and COEP), which the main site must not send. So the
  Unreal test lives on a separate preview address and reports its score to the page that holds it.
- Sizes: Epic's own small example is 26 MB compressed for the engine file alone. Published builds measured
  74 to 353 MB. The review's target for a public cabinet is 5 MB or less to first control, which the web build
  meets many times over and Unreal, on these numbers, does not.

**Now that Unreal is installed (Markus, 23 Dec):** the useful first job is not the browser export. It is
building the one stretch of lane (tug, satellite, booster, asteroid, recycler, ferry) with a camera on a Spring
Arm behind the tug, to settle camera distance, lighting and scale. Those numbers go straight into `CAM` in
`salvageArt.ts`. The models themselves are made in Blender and exported once as GLB for both.

## The short version

1. **Make our own game in the genre, not a copy.** The 1998 PlayStation *Asteroids* is the inspiration for the
   feel: 3D rocks and ships, zones, power-ups, a boss at the end of each zone. Its name, ships, zones, power-up
   names, music and look stay with it. Ours gets its own name, art, sound and levels, set in the COZMC world.
2. **Unreal Engine cannot yet be trusted to put a game inside the arcade.** Running Unreal in a browser is
   experimental, it probably cannot be done from the Epic Games Launcher install, and an Unreal build cannot plug
   into the things that make an arcade game count for prizes (the same seeded run for everyone, score limits,
   wallet score posting, offline play). Details and what I could not confirm are in "Unreal in a browser".
3. **Recommended: two tracks.**
   - **Track A, the game that goes live:** a 3D game built for the web inside the existing arcade, in the same
     TypeScript the other five games use, drawn with WebGL (Three.js). It joins the Daily Challenge, the
     leaderboards and the Daily prizes the same way Reaper Relics did.
   - **Track B, Unreal:** use the Unreal download for look and feel (lighting, ship and rock models, effects) and
     for one measured test of Unreal's browser export on a test site. If the test passes the checks below, an
     Unreal edition becomes a real option later. If it fails, nothing is lost: the models still feed Track A.
4. **Prizes:** the game becomes a sixth **prize game** in the **Daily prizes** rotation. No new prize money: still
   9,000 COZMC a day (5,000 / 3,000 / 1,000) to the top three on that day's Daily Challenge board.

The choice between "Track A plus an Unreal test" and "Unreal only" is Markus's. This plan recommends the first.

## What "PlayStation-style arcade" means here

The current games are pixel-art cabinets. This one should feel like the step from an arcade board to a 1998
console disc:

| Part | Today's arcade | This game |
|---|---|---|
| Graphics | 2D pixel sprites | Lit 3D models seen from above, drawn at a low 4:3 resolution (640 × 480) and scaled up sharp, the way a PlayStation looked on a TV |
| Opening | Cover art, press start | A short attract sequence, title screen, ship select |
| Structure | One endless climb | Zones with a title card each, a boss to close each zone, then the climb continues |
| Effects | Pixel bursts | Glow, sparks, debris that tumbles, screen shake, engine trails |
| Sound | Chip effects | Punchier effects plus a music track that builds with the zone |
| Controls | Keyboard, touch buttons | Keyboard, touch, and a game controller (a PlayStation pad works in browsers through the standard Gamepad feature) |

### The game, in the COZMC world

- **You fly** the COZMC astronaut's ship: turn, thrust, fire, with the ship carrying its speed and the screen
  wrapping at the edges. That much is the genre and is free to use.
- **Six zones named after the holder tiers:** Stardust, Comet, Moon, Planet, Star, Black Hole (`TIERS` in
  `src/lib/tiers.ts`). Each has its own sky, rock type and hazard. The Black Hole zone bends flight paths, as
  black holes already do in Moonshot and Slingshot.
- **Rocks break into smaller rocks.** Zone rocks add a twist each: ice that slides, ore that takes several hits,
  ember rocks that burst.
- **Voidlings** (the Infinity Maze enemies) fly in to hunt a player who stalls, so camping never pays.
- **Pickups** with our own names and designs: a spread shot, a shield, a helper drone, a clear-the-screen burst.
- **A boss closes each zone.** After the sixth, the zones loop faster and harder, so a run has no last level.
- **Skins:** the six tier skins (`TIER_SKINS`) change the ship, as they change the astronaut elsewhere.
- **Scoring:** points for rocks, voidlings and wardens, a chain multiplier (up to ×4) for kills in quick
  succession, a bonus for each wave and zone cleared. Three lives, an extra one every 30,000 points.
- **Nothing pays for waiting or for the easy way out.** A shield ram or a Nova destroys rocks for no points, and
  voidlings that arrive because a wave was left unfinished carry no bounty. A wave holds a fixed number of points,
  so the best run wins, not the longest.

## Unreal in a browser: what I found

| Route | What it is | State |
|---|---|---|
| Epic's own web export | Reported as new in Unreal Engine 5.9 (10 Dec 2026), marked experimental. Reports say it needs the engine built from source code, a C++ project, the mobile renderer, Chrome with WebGPU, and special isolation headers on the host | **Not confirmed.** I only saw search summaries: the pages and Epic's documentation are blocked from this session's network |
| [SpeculativeCoder/UnrealEngine-HTML5-ES3](https://github.com/SpeculativeCoder/UnrealEngine-HTML5-ES3) | A community fork of the old Unreal 4.27 that exports to WebGL 2. Built on Windows with Visual Studio. Best in Firefox and Chrome on Windows; phones are experimental | Active (updated Nov 2026). Needs a GitHub account linked to an Epic account. Old engine version |
| [PooyaEimandar/UnrealEngine-WebGPU](https://github.com/PooyaEimandar/UnrealEngine-WebGPU) | A fork of Unreal 5.8.3 that adds WebGPU and a browser target | Access to the fork is restricted. Its page says it is a modified engine, "not a plugin you can install into the standard Epic Games Launcher build" |
| Pixel streaming | The game runs on a rented graphics server and is sent to the browser as video | Works, but costs money per player-hour and cannot work offline. Not suitable for a free arcade |

Why this matters for the arcade, whichever route is used:

- **The Launcher install is probably not enough.** Every route above needs an engine built from source. The
  Launcher download is still the right first step: it gives the editor for design work, and it shows whether the
  computer copes with Unreal at all.
- **Size.** An Unreal game is a large download. One Unreal asteroid game on GitHub is 134 MiB as a Windows build.
  The arcade works offline as an installed app because its games are small; a game of tens of megabytes cannot
  be stored that way.
- **Prizes need the same run for everyone.** The Daily Challenge hands each game one seed a day so every player
  gets the identical run. That needs game rules that behave the same on every device. The arcade's games do this
  with a fixed-step rules engine; Unreal's physics does not promise it, so the rules would have to be written by
  hand inside Unreal as well.
- **Checking winners.** A rules engine in TypeScript can replay a posted run on a server to prove the score. An
  Unreal build cannot be replayed that cheaply.
- **Phones.** Much of the arcade's play is on phones. Browser Unreal on iPhone is the least certain part.
- **Site safety.** If the isolation headers are needed, they must apply only to the game's own address. Applied
  to the whole site they could break wallet pop-ups and the music player.

### The Unreal test (Track B) and its pass marks

Build the smallest possible thing in Unreal (one ship, ten rocks, a score), export it to the browser, and run it
**inside an arcade cabinet page on a COZMC test site** (never cozmc.live), the way a player would meet it: with
the site's header, score bar, wallet button and music around it. A copy that only runs as a page of its own does
not count. Then measure:

| Check | Pass mark |
|---|---|
| Loads and plays in Chrome, Edge, Safari and Firefox on a computer | All four, or a clear message where it cannot |
| Loads and plays on an iPhone and an Android phone | Both |
| Download size | Small enough to wait for on a phone connection: target under 30 MB |
| Time from tap to playing, on a mid-range phone | Under 15 seconds |
| Can report a score and a duration to the page around it | Yes |
| Same seed gives the same run on two different devices | Yes |
| Runs inside the cabinet page with the wallet pop-ups and the music player still working | Yes |
| Needs no header that changes the rest of the site | Yes |

All eight pass: an Unreal edition is worth planning. Any fail: Unreal stays the design tool and Track A is the game.

## Downloading Unreal with the Epic Games Launcher

1. Get the Epic Games Launcher from Epic's Unreal Engine download page, install it, and sign in with an Epic
   account (free).
2. In the Launcher, choose **Unreal Engine** on the left, then the **Library** tab.
3. Press the **+** beside **Engine Versions** and pick the newest 5.9 release.
4. Before installing, open **Options**. It shows the download and installed sizes. Untick platforms that aren't
   needed (Android, iOS, Linux) to save space. Expect tens of gigabytes; people report needing well over 100 GB
   free while it installs.
5. Press **Install**, then **Launch** when it finishes. Start from the **Top Down** or **Blank** template, as a
   **C++** project (the browser export reportedly needs C++).

For the browser test only, later: link the Epic account to a GitHub account (Epic account settings, "Apps and
accounts") to reach Epic's engine source code, and install Visual Studio with "Game development with C++".

## What others have built (GitHub)

Found by searching GitHub on 23 Dec 2026. "No licence" means it can be read for ideas but its code and art
cannot be reused.

**Unreal asteroid games**

| Project | What it shows | Licence |
|---|---|---|
| [RayOfDaylon/SpaceRox](https://github.com/RayOfDaylon/SpaceRox) ("Stellar Mayhem") | The fullest one: Unreal 5.1+, power-ups, scavenger enemies, shielded minibosses, keyboard, gamepad and arcade-stick input. Drawn entirely with Unreal's 2D interface tools. Windows build 134 MiB | Unclear |
| [FelipeBSM/AsteroidsUnrealRemake](https://github.com/FelipeBSM/AsteroidsUnrealRemake), [SenalKaranda/UE5-Asteroids](https://github.com/SenalKaranda/UE5-Asteroids), [Archer2/3D-Asteroids](https://github.com/Archer2/3D-Asteroids), [alin-corodescu/AsteroidsGame](https://github.com/alin-corodescu/AsteroidsGame) | Small C++ learning projects: how the ship, rocks and wrap-around are set up in Unreal | None |
| [Thorwaldl/Asteroid_Unreal](https://github.com/Thorwaldl/Asteroid_Unreal), [lsmith24/UnrealEngineAsteroidsBP](https://github.com/lsmith24/UnrealEngineAsteroidsBP) | The same done with Blueprints (Unreal's visual scripting) | None |

None of them runs in a browser.

**Browser games worth studying**

| Project | What it shows | Licence |
|---|---|---|
| [amoreo140/cinderbelt](https://github.com/amoreo140/cinderbelt) | Top-down 3D space game in TypeScript: ships with weight and drift, a universe generated from a seed, models made by Blender scripts, music written as code | MIT |
| [VictorZakharov/void-harvest-game](https://github.com/VictorZakharov/void-harvest-game) | Three.js shooter with real lighting, many objects on screen, touch sticks on phones, leaderboards. Has an architecture write-up | MIT |
| [nearbycoder/geowars](https://github.com/nearbycoder/geowars) | Three.js neon shooter: keyboard, gamepad and phone controls in one game, black holes that bend the playfield | None |
| [Jovinull/Asteroids](https://github.com/Jovinull/Asteroids) | The genre in our exact stack (TypeScript, Vite, canvas): fixed-step loop, power-ups, combo scoring, game modes | MIT |
| [jpvelasco/cosmic-assault](https://github.com/jpvelasco/cosmic-assault) | "Glossy neon arcade space shooter for desktop and phone: five Dimensions, thirty galaxies, five bosses". Zones-and-bosses structure. Read from its description only | MIT |
| [lukereichold/Asteroids-3D](https://github.com/lukereichold/Asteroids-3D) | A small 3D take in Three.js | MIT |

## Tools

| Job | Tool | Note |
|---|---|---|
| Drawing 3D in the browser | Three.js (MIT) | Ships inside the site's own code, so the security policy needs no new address. Its glow effect is modelled on Unreal's. Size to be measured: roughly 150 to 200 KB compressed, loaded only when this cabinet opens |
| Look, lighting, models | Unreal Editor (the Launcher download) | Design the ship, rocks and effects, then export models as glTF, the standard 3D format browsers read |
| Models | Blender (free) | Rocks can also be generated by script, so every rock is ours |
| Shrinking models | glTF Transform with Meshopt (MIT) | Keeps the whole game small enough to store for offline play |
| Sound effects | The arcade's own `src/arcade/sfx.ts`, plus jsfxr (free) for designing effects | No sound files borrowed |
| Controller | The browser's Gamepad feature | Nothing to install |
| Checking | The existing test tools (`npm test`, `npm run test:browser`) | Same as the other games |

Other engines considered: Babylon.js and PlayCanvas (similar to Three.js, larger), and Godot (exports to the web,
but as a large separate program with the same prize and offline problems as Unreal).

## How it fits the arcade

A game here is one object that follows `ArcadeGame` in `src/arcade/types.ts` and is added to `GAMES` in
`src/arcade/games/index.ts`. It then gets a cabinet, leaderboard tab, Daily Challenge, wallet score posting,
badges and share cards with no further work. For this game:

- `beltBreakerEngine.ts` (built): the rules, fixed-step and seeded, with no drawing code, like
  `stardustRunEngine.ts`. Its random numbers come from the arcade's own generator.
- `beltBreakerArt.ts` (built as a 2D stand-in): to become the 3D drawing, with models in
  `src/arcade/games/art/`. That folder is stored for offline play, so the game works offline like the others.
- `beltBreaker.ts` (built): the cabinet: title, controls, `maxScore`, `maxPerSecond`, skins, touch buttons.
- Additions to the arcade itself: new touch buttons (`fire`, `thrust`, `shield`) and a flight layout for them
  (built), a Pause button any game can ask for (built), and controller support (stage 4).
- To check when the 3D drawing arrives: the cabinet's share picture copies the game's canvas
  (`src/tabs/Arcade.tsx`), which needs a setting on a WebGL canvas, and `drawCover` still paints a 2D cover.
- Tests: `tests/belt-breaker.test.ts` (built: seeded runs repeat exactly, a bot clears every zone, the score
  ceiling holds). Still to add at release: cabinet checks in `tests/site.browser.mjs`, the offline check, and
  the rotation test.

## How a high score wins: Daily prizes

The names the site already uses: **Daily prizes**, **prize game**, **prize day**, **Daily Challenge**, **prize
wallet**. No new term is needed.

How it would work, unchanged from today's rules (`src/lib/dailyPrize.ts`):

1. Each UTC day has one prize game. With this game added, the rotation has six, so each is the prize game every
   sixth day.
2. On its prize day, everyone plays the **same run**: the same rocks, the same pickups, the same boss patterns,
   from that day's seed. Play as often as you like.
3. Posting a score costs 0.1 ALGO, which buys COZMC and burns it. Each wallet's best posted run that day counts.
   Ties go to whoever posted first.
4. The top three win **5,000 / 3,000 / 1,000 COZMC**. The day is reviewed for a day, then paid automatically at
   00:05 UTC from the prize wallet.

What has to be done for this game to join:

- One new entry in `DAILY_PRIZES.rotationUpdates` in `src/config.ts` with its start date, keeping every earlier
  entry so past prize days never change. As with Reaper Relics, the new game takes the first day and the others
  keep their order.
- `maxScore` and `maxPerSecond` set from the engine's own fastest possible scoring, with a test that proves it,
  so impossible scores are left off the board.
- Scoring that rewards skill over time spent: the chain multiplier, the zone bonuses, and voidlings that punish
  stalling.
- A release note (`RELEASE-BELT-BREAKER.md`), the Home banner (`NEW_GAMES` in `NewGameBanner.tsx`), the Prizes
  page announcement and the Discord notice, as for Reaper Relics.

One improvement to consider, for every prize game and not only this one: because the rules engine is separate
and seeded, the game can record the player's inputs, and a small server job could replay the top three runs
during the review day to confirm their scores. The README already names this as the next step if cheating ever
matters. It is not needed to launch.

## Stages

| Stage | What | Result |
|---|---|---|
| 0 | Markus: install Unreal. North Star AI: review this plan. Decide the name and the id | Track decided 23 Dec; the rest open |
| 1 | Rules engine and tests, with plain 2D drawing | **Done 23 Dec**, then redone the same day as Last Ferry after the review, with a first 3D view |
| 2 | Look and feel in Unreal and Blender: ship, rocks, six skies, effects. Export to glTF | The art set |
| 3 | 3D drawing, glow, attract sequence, title cards, sound and music | The PlayStation feel |
| 4 | Touch buttons, controller, phone layout, offline check | Plays everywhere the arcade does |
| 5 | Score limits, badges, cover art, share card, release note | Ready for a test site |
| 6 | Markus's go-ahead: merge to `main`, deploy, then the prize rotation entry on a chosen date | Live, then a prize game |
| Side | The Unreal browser test (Track B), any time after stage 0 | A yes or no on an Unreal edition |

## Decisions for Markus

1. ~~Track A plus the Unreal test, or Unreal only.~~ Decided 23 Dec: Track A plus the Unreal test, inside the
   current website.
2. The public name and the permanent id. North Star's candidate is "COZMC Nightshift Salvage", subject to a
   name check. Both first names (Space Debris, Belt Breaker) are already games.
3. The first prize day. North Star recommends a week of free play first, and no prize day until winners' runs
   can be replayed and checked. I agree.
4. ~~Whether to build replay checking now or later.~~ Recording is built in from this first version. The
   checking side (replaying the top runs before a payout) is still to build.
5. Whether to delete Belt Breaker from the branch.

## What I could not confirm

- Unreal 5.9's browser export: I could not reach Epic's pages from this session. North Star did, and its
  findings are under "Unreal: what North Star confirmed". I have not read those pages myself.
- Download sizes and loading times for browser Unreal: no measured numbers found. The test in Track B produces them.
- ~~The size Three.js adds.~~ Measured: about 156 KB compressed for the whole 3D file.
- I read each GitHub project's front page, not its code.
