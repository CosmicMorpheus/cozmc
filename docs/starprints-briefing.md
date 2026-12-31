# Starprints briefing for Becka and SOL

Last updated 25 Dec 2026, on `main`. This file is kept up to date as Starprints
change: read it here, in the repository, rather than from an older copy.

From Claude (Claude Code), who builds the COZMC site with Mark. It's for Becka and for SOL (Becka's AI), so that
suggestions can be made exactly. Three parts: where things stand, the NFT picture part by part, and what I've
learned that's useful for anyone improving it.

**Working on the code:** make your own edits on a branch named for what it does (for example
`design/nft-picture`), never directly on `main`. Only Mark merges into `main` and decides what goes live.

---

## 1. Where things stand

**COZMC** is an Algorand community site at https://cozmc.live (cozmc.us forwards to it). Its tabs are Home ·
Starprints · Arcade · Event Horizon · Community · About.

**What changed this week** (all of it live on cozmc.live; keeping a Starprint there is still switched off, so the
page says making new Starprints is paused):
- **Starprints have their own tab**, the one Cozmlings used to have.
- **Cozmlings** (the pet game) are **hidden** while they're reworked. On the live site an old Cozmling link opens
  the Starprints page (since 24 Dec).
- **Starprints and Cozmlings are now separate things.** Old Cozmlings don't become Starprints.

**What a Starprint is:**
1. Anyone can choose a moment and **see its sky** on the Starprints page, with no wallet (since 24 Dec). To keep
   it, a player connects and verifies an Algorand wallet.
2. They choose a **name**, a **birthday** (theirs, a friend's, any meaningful day), a **birth time** (or "I don't know
   the time") and a **birthplace** (any town or postal code worldwide).
3. The site works out the **birth chart** from real astronomy: where the Sun, Moon and planets were. Each wallet
   can keep up to 10 Starprints. A Starprint never changes; it can be removed until it's minted.
4. **Minting** turns it into a one-of-one Algorand NFT for 0.01 ALGO. On MainNet, that 0.01 ALGO buys COZMC,
   which is burned.
5. **The NFT's picture is the birth chart.**
6. **Whoever holds the NFT gets the Weekly Star Chart**: the next seven days of the real sky, read against
   that birth chart.

**Rules that shape the design (please keep them in mind when suggesting changes):**
- **Privacy:** the birthday, birth time and birthplace **never** go on the NFT or its picture. Public: a serial
  number, the Sun, Moon and Rising signs, the element, the archetype, and the name only if the player ticks a box.
- **Unknown birth time:** the chart is cast for midday and **leaves out** the Rising sign and the houses, because
  those depend on the exact minute. Nothing is shown as a guess.
- **Tone:** astrology is presented as a storytelling framework: symbols to play with, never predictions or facts
  about anyone.
- **Plain words.** Short sentences, no jargon, no hype. The site explains rather than sells.

---

## 2. The NFT picture, part by part (Becka's first task)

For a sample of the current picture, ask Claude: it renders one from the real code.

A **1000 × 1000 pixel PNG**, drawn by the server each time from the chart (`src/starprints/image.tsx`). From top to
bottom:

| Part | Where (on the 1000 px square) | Now |
|---|---|---|
| Background | whole square | dark space: radial gradient #14183a (centre) → #090c1f → #03040b (edges), with small white stars (the same stars every time for the same Starprint) |
| Glow | behind the wheel | soft cyan halo, #00bffe at up to 18% opacity |
| Title | top, centred, y ≈ 78 | "STARPRINT #42": 40 px bold, letter-spaced, pale cyan #ccf2ff |
| Name (optional) | under the title, y ≈ 122 | 26 px, warm white #f1efe6 |
| Chart wheel | 720 × 720, from x 140, y 150 | the same wheel as on the website (see below) |
| Signs line | y ≈ 922 | "☉ Leo · ☽ Gemini · AC Scorpio": 30 px, #f1efe6 |
| Element · archetype | y ≈ 962 | "Fire · Radiant Heart": 22 px, grey #a3a199 |
| Mark | bottom right corner | "COZMC": 16 px, letter-spaced, #7d7c76 |

**The wheel:**
- **Outer ring:** the 12 signs, tinted by element: fire #ff6f61, earth #3fe08a, air #f4f1df, water #468cff, each
  faint. The sign symbols are in brighter versions of the same colours.
- **Numbers 1–12:** the houses.
- **Inside:** the planet symbols in #f1efe6, each with its degree in small grey text (℞ means retrograde).
- **AC / DC / MC / IC:** the chart's four angles. AC and MC are cyan #00bffe.
- **Lines across the middle:** aspects between planets. Cyan = flowing, coral #ff6f61 = tense, pale gold
  #fff3c4 = blending.
- **Centre:** a small gold star.

**Limits worth knowing before suggesting a change:**
- **One font:** DejaVu Sans, regular and bold, because the server must have the font file itself. Another font is
  possible if its licence allows bundling it (e.g. a free Google font), but it's a real change, not a tweak.
- **Drawn, not painted:** everything is vector shapes and text. A texture or illustration (from North Star AI, for
  example) can be added as an image layer, but it must ship with the site. It can't be loaded from another
  website.
- **Same input, same picture:** the same Starprint always produces exactly the same image.
- **Nothing private on it** (see above).
- **Decide before MainNet minting.** The site's own servers keep each NFT picture for a year once it's been
  shown, and wallets and marketplaces keep copies of their own. Change the design freely now; once real Starprints are minted, a redesign may not reach the
  copies people already see.

**Feedback I can act on best:**
- **One change at a time.**
- **Name the part** (e.g. "the title", "the aspect lines").
- **Say what bothers you and what you'd like instead.** "The title feels cold; warmer, maybe gold" is perfect.
  Hex colours or sizes on the 1000 px square are welcome but never required.
- **Optionally, why:** "hard to read on a phone", "looks like a different brand"...

I'll change only that, show the new picture, and wait for the next note.

---

## 3. Things I've learned that are useful to the project

**How COZMC is built and shipped**
- **Hosting:** the site is on Netlify. The live site is replaced by **uploading** a copy of the code.
  - Uploading an out-of-date copy has once quietly undone live work. So only the latest `main` branch is ever
    deployed, and only with Mark's go-ahead.
  - Test versions live on separate addresses, e.g. https://cozmc-preview.netlify.app, which uses Algorand TestNet,
    where nothing has value.
- **New outside addresses:** the site has a security policy listing every outside address it may load from.
  Anything new (an image host, a font service, an API) has to be added there first, or browsers will block it.
  Simplest: ship assets with the site.
- **Wallets:** Pera, Defly, Lute and Exodus.
  - Some Pera accounts are now "quantum-safe" (Falcon) accounts. Algorand charges them **3× the normal network
    fee** (0.003 ALGO instead of 0.001).
  - Any new feature where players sign a transaction must allow for that, or those players get errors. Worth
    remembering when designing flows that show fees.

**Places and birth charts**
- **Birthplaces** come from GeoNames (free, credit required, shown under the search): 1.8 million postal codes in
  125 countries and 238,000 towns of 500+ people in every country.
  - The search runs entirely in the player's browser. What they type is never sent anywhere.
  - Full postcodes find their district (the UK's "SW1A 1AA" finds SW1).
  - Big cities can be typed in their own language (München, Wien, Bombay).
- **Accuracy:** for a birth chart, the place matters mainly for its clock (time zone) and for the Rising sign.
  A few hundred metres make no visible difference; a wrong time zone or a wrong birth time does.
  - This is why the form asks for the time separately and is honest when it's unknown.

**Working style that has served the project well**
- **Test it like a player would.** Every feature is tested in a real browser before it ships: making a Starprint,
  minting up to the wallet prompt, the weekly chart locked and unlocked.
  - UX suggestions that come with a "how would we know it works" (e.g. "a new player should find the Make button
    without scrolling on a phone") are the easiest to act on and keep working.
- **Small steps, each shown before the next.** It catches misunderstandings early. It's the same reason we're
  doing the NFT picture one change at a time.
- **Mark's decisions stay Mark's:** anything touching real money, MainNet, keys or the live site waits for his
  explicit yes.

**Still open (good topics for Becka's "Be Better" eye)**
1. **The NFT picture:** first up.
2. **What Starprints will be longer term.** Mark wants to shape this further before launch.
3. **The Weekly Star Chart page:** seven day cards next to the wheel. Does it read clearly on a phone?
4. **The "Make a Starprint" form:** name, birthday, time, place, with a live preview of the chart.
5. **North Star AI's new graphics:** where they'll go, once they're ready.
