# COZMC brand kit

`COZMC-Brand-Kit.pdf` is the brand kit to share with people and other AIs: the logo and icon, colours, fonts, interface style, voice and the site's design tokens. Its text is real text, so an AI can read every hex code and line.

It is built from the live site's own code (`src/styles.css`, `index.html`, `src/config.ts`, `src/lib/tiers.ts`, `src/data/quotes.ts`) and its artwork in `public/assets` and `public/icons`. Nothing in this folder is part of the website build.

**Keeping it up to date.** When the brand changes on the site (a colour, a font rule, the logo, the address), edit `brand-kit.html` to match, then rebuild the PDF from the repository root:

```bash
node brand/render-pdf.mjs
```

It needs Playwright (`npm i -D playwright`, then `npx playwright install chromium`, if it isn't installed) and an internet connection for the Google Fonts.
