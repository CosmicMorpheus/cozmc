# COZMC brand kit

`COZMC-Brand-Kit.pdf` is the brand kit to share with people and other AIs: the logo and icon, colours, fonts, interface style, voice and the site's design tokens. Its text is real text, so an AI can read every hex code and line.

It is built from the live site's own code (`src/styles.css`, `index.html`, `src/config.ts`, `src/lib/tiers.ts`, `src/data/quotes.ts`) and its artwork in `public/assets` and `public/icons`. Nothing in this folder is part of the website build.

**The official wordmark** is the gold rainbow "COZMC" lettering in `public/assets/cozmc-wordmark-v2-912.webp` (912 × 241, transparent). The founder approved this file on 22 Dec 2026, which replaces the note from earlier that day saying none of the wordmark files was official. The 408, 272 and 136 px copies (`cozmc-wordmark-v2-*.webp`) are the same mark for smaller sizes. Use it unchanged, only resized: don't recreate, trace, recolour or retouch it. It is the largest copy we have, so if a bigger original turns up, make new sizes from that. The older `cozmc-wordmark.png`, `cozmc-wordmark.webp` and `cozmc-logo-*.png` were unused and never approved, so they were deleted on 22 Dec 2026. They remain in git history.

**Keeping it up to date.** When the brand changes on the site (a colour, a font rule, the logo, the address), edit `brand-kit.html` to match, then rebuild the PDF from the repository root:

```bash
node brand/render-pdf.mjs
```

It needs Playwright (`npm i -D playwright`, then `npx playwright install chromium`, if it isn't installed) and an internet connection for the Google Fonts.
