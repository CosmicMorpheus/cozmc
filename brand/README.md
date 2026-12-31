# COZMC brand kit

**Version 4 (31 Dec 2026) is a proposal on the branch `claude/gallant-rubin-ww42tc`, for the founder's approval.** It keeps
the approved identity and adds pages for navigation and buttons, the Holo Studio, the Gallery and artist credits,
Starprints and the Zodiac Reapers, the Playtest Lab and the Six Paths, arcade covers, social graphics, and standards. The
versions before it are in `archive/`: `brand-kit-v3-2026-12-17.*` (the one in `main`) and `brand-kit-v3-2026-12-31.*`
(sent in chat on 31 Dec). See review/README.md for the review it belongs to.

`COZMC-Brand-Kit.pdf` is the brand kit to share with people and other AIs: the logo and icon, colours, fonts, interface style, voice and the site's design tokens. Its text is real text, so an AI can read every hex code and line.

It is built from the live site's own code (`src/styles.css`, `index.html`, `src/config.ts`, `src/lib/tiers.ts`, `src/data/quotes.ts`) and its artwork in `public/assets` and `public/icons`. Nothing in this folder is part of the website build.

**The official wordmark** is the gold rainbow "COZMC" lettering in `public/assets/cozmc-wordmark-v2-912.webp` (912 × 241, transparent). The founder approved this file on 22 Dec 2026, which replaces the note from earlier that day saying none of the wordmark files was official. The 408, 272 and 136 px copies (`cozmc-wordmark-v2-*.webp`) are the same mark for smaller sizes. Use it unchanged, only resized: don't recreate, trace, recolour or retouch it. It is the largest copy we have, so if a bigger original turns up, make new sizes from that. The older `cozmc-wordmark.png`, `cozmc-wordmark.webp` and `cozmc-logo-*.png` were unused and never approved, so they were deleted on 22 Dec 2026. They remain in git history.

**Keeping it up to date.** When the brand changes on the site (a colour, a font rule, the logo, the address), edit `brand-kit.html` to match, then rebuild the PDF from the repository root:

```bash
node brand/render-pdf.mjs
```

Then, to bring the PDF from about 13 MB to about 6 (the pictures recompressed, the text unchanged): `pip install pikepdf`, then
`python3 brand/shrink-pdf.py brand/COZMC-Brand-Kit.pdf brand/COZMC-Brand-Kit.pdf.tmp && mv brand/COZMC-Brand-Kit.pdf.tmp brand/COZMC-Brand-Kit.pdf`.

It needs Playwright (`npm i -D playwright`, then `npx playwright install chromium`, if it isn't installed) and an internet connection for the Google Fonts.
