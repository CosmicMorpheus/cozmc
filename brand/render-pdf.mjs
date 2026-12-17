// Rebuilds brand/COZMC-Brand-Kit.pdf from brand/brand-kit.html.
// Run from the repository root: node brand/render-pdf.mjs   (needs Playwright and internet for Google Fonts)
import { chromium } from 'playwright'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(pathToFileURL(join(here, 'brand-kit.html')).href, { waitUntil: 'networkidle' })
await page.evaluate(() => document.fonts.ready)
await page.pdf({ path: join(here, 'COZMC-Brand-Kit.pdf'), format: 'Letter', printBackground: true, preferCSSPageSize: true })
await browser.close()
console.log('Wrote brand/COZMC-Brand-Kit.pdf')
