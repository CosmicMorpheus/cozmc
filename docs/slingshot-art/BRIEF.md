# Slingshot: art brief

Slingshot (by HumbleShaman) is live at **https://cozmc.live/#/event-horizon**, with real COZMC, since
20 December 2026. Everything on screen is drawn by code for now. This lists the pictures that would
replace or add to it. `scene-placeholder.png`, in this folder, is the game as it looks today, at 4× size.

## What's in the art pack

The zip that goes with this brief (`slingshot-art-pack.zip`) holds:

| Folder | What | Use it for |
|---|---|---|
| `guides/backdrop-layout-1024x768.png` | The play screen with the hole's centre, the event horizon, the four rings, the waiting orbit, the launch pad and the winners' exit marked, all at their real positions | Lay it under `backdrop.webp` while painting |
| `guides/hole-template-192x192.png`, `hole-guide.png` | The hole's square with the 80 px event horizon and 160 px disc marked (the guide shows it at 4×) | Paint `hole.png` on the template |
| `guides/pad-template-128x64.png` | The pad's square, with where the astronaut stands | `pad.png` |
| `guides/cover-guide-1280x960.png`, `share-guide-1200x630.png` | Safe areas for the cover and the link picture | `cover.webp`, `share.jpg` |
| `guides/palette.png` | The game's colours, with hex codes | Matching the art to the rings and the pull |
| `game-today/scene-*.png` | The play screen today at 4×: on the pad, in orbit, escaped, swallowed | What the code draws over your backdrop |
| `game-today/live-page-*.jpg` | The whole live page on a desktop and a phone | Where the cover and the screen sit |
| `game-today/live-burns-panel-*.png` | The Live burns panel today, on a desktop and a phone | Items 9 and 10 |
| `guides/burn-banner-guide-1200x160.png`, `flame-template-64x64.png` | Where the total sits on the banner; the flame's 16 × 16 square at 4× | `burn-banner.webp`, `flame.png` |
| `style-reference/` | The covers of Adrift, Stardust Run and Reaper Relics, and the COZMC logo | The look of the other games' covers |

## The game, in a few lines

Event Horizon › Slingshot (its own section of the site, apart from the free Arcade). The player stakes COZMC on how close the COZMC astronaut dares skim a black hole.
Around the hole are rings, one per payout: 2× (outermost, safest), 5×, 10× and 100× (closest, wildest).
The player picks a ring and launches. The astronaut lifts off a pad in the bottom-left corner, joins a
waiting orbit and circles while Algorand's randomness beacon decides (15 to 35 seconds). Then the
astronaut dives to the chosen ring and the hole's pull spreads out in violet:

- **Escaped:** the pull stops short of the ring. The astronaut whips round the hole and shoots off the
  top-right of the screen. The stake comes back multiplied.
- **Swallowed:** the pull reaches the ring. The astronaut is stretched and spirals into the hole.

There is also one free launch a day. The mood: an old arcade cabinet, a little dangerous, not a casino.
No dice, cards, chips or slot-machine imagery.

## Style

- Pixel art, matching the rest of the arcade: hard edges, no smoothing, dark space.
- The play screen is 256 × 192 game pixels, shown scaled up. Draw at that size and export at 4×
  (1024 × 768, nearest-neighbour), or paint at 1024 × 768 in blocks of 4 × 4.
- **No words in the pictures.** Titles, numbers and results are written by the page, so they stay sharp,
  readable by screen readers and easy to change.
- Colours the game already uses, so the art sits with them:

  | Use | Colour |
  |---|---|
  | Space | `#020104` |
  | 2× ring / COZMC green | `#8dff6a` |
  | 5× ring | `#59e6ff` |
  | 10× ring | `#ffb020` |
  | 100× ring | `#ff8ad8` |
  | The hole's pull, its rim | `#b06bff` |
  | Hot centre of the disc | `#fff4c2`, `#ffd13a` |
  | Swallowed | `#ff2d2d` |

- **The astronaut stays as it is**: the arcade's round helmet with the green antenna, which also wears
  the helmet skins players unlock elsewhere (classic, comet, moon, planet, star, black hole). Please
  don't redraw it for the play screen; it can appear in the cover and result pictures.

## The pictures

Send PNG or WebP; I'll convert and size them. Files go in `public/assets/slingshot/`.

### Needed

1. **Cover for Event Horizon**: `cover.webp`, 1280 × 960 (4:3), like Adrift's and Stardust Run's covers. For the top of the section and for cards that link to it.
   The astronaut whipping round the black hole, coloured rings around it. Shown about 320 px wide on
   phones, so it must read small: one clear subject, strong silhouette. No title (the card prints it).

2. **Play-screen backdrop**: `backdrop.webp`, 1024 × 768. Space behind the game: stars, faint nebula,
   maybe light bending near the hole. It must stay quiet, because the rings, their labels, the
   astronaut and the pull are drawn on top and move.
   - The hole's centre is at **592, 376** (58% across, 49% down).
   - Keep a circle of about **340 px radius** around that point dark and low-detail: the rings live there.
   - Keep the bottom-left corner (around **96, 680**) clear for the launch pad.
   - The top-right corner is where winners leave: a brighter streak or distant star there works well.

3. **The black hole**: `hole.png`, 192 × 192, transparent background, centred. The event horizon
   (solid black) is **80 px across** at this size; the glowing disc around it reaches about 160 px across.
   Leave the rest of the square transparent. If you'd like it to turn, send 8 frames side by side
   (1536 × 192); if not, one frame and the code will add the shimmer.

### Nice to have

4. **Launch pad**: `pad.png`, 128 × 64, transparent. The astronaut stands on its top-centre. Green
   running lights to match the current one.
5. **Escaped**: `escaped.webp`, about 480 × 480, transparent. The astronaut flung out, streaking away.
   Shown with the result.
6. **Swallowed**: `swallowed.webp`, about 480 × 480, transparent. The astronaut stretched into the hole.
7. **Share picture**: `share.jpg`, 1200 × 630, for links posted on X and Discord. Room for the word
   SLINGSHOT on the left (I'll set the type) or send it with your own lettering.
9. **Live burns: flame icon**: `flame.png`, drawn at 16 × 16 game pixels and exported at 4× (64 × 64),
   transparent. It replaces the 🔥 emoji next to the burn total and on every launch in the Live burns
   list, so it is mostly seen small (16–24 px on screen): one bold shape, orange-gold `#ffb020` and
   `#ff5a1f` with a hot `#fff4c2` core. Optional: 4 frames side by side (256 × 64) for a flicker.
   Template: `guides/flame-template-64x64.png`.
10. **Live burns: banner**: `burn-banner.webp`, 1200 × 160. A strip across the top of the Live burns
   panel (the public history of every launch and what it burned). Embers and bonfire glow rising from
   the bottom edge, brightest on the right. **Keep the left 480 px dark and plain**: the page writes
   "Burned by Slingshot" and the running total there. It shrinks to about 360 px wide on phones, so the
   glow must still read at that size. Guide: `guides/burn-banner-guide-1200x160.png`; the panel as it
   looks today: `game-today/live-burns-panel-*.png`.
8. **Menu icon**: already done, a 9 × 9 pixel ring with something escaping it. Redraw only if you want.

## What stays drawn by code, and why

The rings, their labels, the violet pull and the astronaut's flight stay code. The house can change
which rings are offered and how many, and the pull is worked out from each result, so their sizes and
positions change from launch to launch.
