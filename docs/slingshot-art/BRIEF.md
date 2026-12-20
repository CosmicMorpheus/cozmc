# Slingshot: art brief

The game is built (pull request #8, by HumbleShaman). Everything on screen is drawn by code for now.
This lists the pictures that would replace or add to it. `scene-placeholder.png`, in this folder,
is the game as it looks today, at 4× size.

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
8. **Menu icon**: already done, a 9 × 9 pixel ring with something escaping it. Redraw only if you want.

## What stays drawn by code, and why

The rings, their labels, the violet pull and the astronaut's flight stay code. The house can change
which rings are offered and how many, and the pull is worked out from each result, so their sizes and
positions change from launch to launch.
