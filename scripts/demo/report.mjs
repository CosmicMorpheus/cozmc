/* What the demonstration (scripts/demo/zodiac.mjs) writes down: one page for people, report.html, with everything in it, also its pictures; and report.json for programs. */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The code that is being shown: its commit, and whether anything in the folder differs from it. */
export function revision(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1e9 }).trim(), changed = git('status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean)
  return { commit: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), changed }
}
const safe = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const time = s => `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`

/** results: { ok, partial, date, seconds, revision, software, error, steps: [{ id, title, about, ok, error, seconds, checks: [{ words, ok, detail, small }], txns: [{ what, id }], pictures: [{ file, words }] }] }
    small: a check for people who know the code; it stands only in the details. */
export function writeReport(folder, results) {
  writeFileSync(join(folder, 'report.json'), JSON.stringify(results, (_k, v) => typeof v === 'bigint' ? String(v) : v, 2) + '\n')
  const { steps, revision: r } = results, bad = steps.filter(s => !s.ok), picture = file => `data:image/jpeg;base64,${readFileSync(join(folder, file)).toString('base64')}`
  const verdict = results.ok ? results.partial ? 'These steps worked' : 'Everything worked' : 'Something went wrong'
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>The Zodiac sale, tried out from beginning to end</title><style>
  :root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0a0b0a;color:#e9e6dc;font:17px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:1060px;margin:0 auto;padding:36px 22px 80px}h1{font-size:34px;line-height:1.15;margin:0 0 14px}
  h2{font-size:23px;line-height:1.25;margin:0 0 8px}p{margin:0 0 12px;max-width:72ch}.verdict{display:inline-block;font-weight:700;padding:6px 14px;border-radius:6px;margin:0 0 18px;background:#8dff6a;color:#0a0b0a}.verdict.bad{background:#ff6a4d}
  section{border-top:1px solid #2c2f2b;padding:30px 0 12px}.n{color:#8dff6a;font-weight:700;font-size:14px;letter-spacing:.06em;text-transform:uppercase;margin:0 0 4px}.bad .n{color:#ff8a70}
  ul{list-style:none;padding:0;margin:6px 0 18px;max-width:80ch}li{padding:3px 0 3px 28px;position:relative}li::before{content:"✓";position:absolute;left:4px;color:#8dff6a;font-weight:700}li.no::before{content:"✗";color:#ff6a4d}
  .pics{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,420px),1fr));gap:18px;margin:14px 0 18px;align-items:start}figure{margin:0}img{display:block;width:100%;height:auto;border:1px solid #2c2f2b;border-radius:6px}figcaption{font-size:14.5px;color:#aaa698;margin-top:6px}
  details{margin:10px 0 20px;color:#c9c5b8;font-size:15px}summary{cursor:pointer;color:#8dff6a}code,td{overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;font-size:15px}td{border-top:1px solid #2c2f2b;padding:7px 10px 7px 0;vertical-align:top}td:first-child{white-space:nowrap;color:#aaa698}pre{white-space:pre-wrap;background:#161815;padding:12px;border-radius:6px}
  </style></head><body><main>
  <h1>The Zodiac sale, tried out from beginning to end</h1>
  <p class="verdict${results.ok ? '' : ' bad'}">${verdict}${bad.length ? `: step ${bad.map(s => s.id).join(', ')}` : ''}</p>
  <p>This is the real page and the real server of the sale, on a private test network with test ALGO that is worth nothing. No real wallet, no real payment, and nothing of it is on cozmc.live. The people in it are made up. Because it is a test network, the page says “TestNet ALGO” here; on the live site it will say “ALGO”.</p>
  ${results.partial ? '<p><b>Some steps were left out of this run on purpose.</b></p>' : ''}${results.error ? `<p><b>It couldn’t go on:</b> ${safe(results.error)}</p>` : ''}
  ${steps.map(s => `<section class="${s.ok ? '' : 'bad'}"><p class="n">Step ${s.id}</p><h2>${safe(s.title)}</h2><p>${safe(s.about)}</p>
  ${s.error ? `<p><b>What went wrong:</b></p><pre>${safe(s.error)}</pre>` : ''}
  <div class="pics">${s.pictures.map(p => `<figure><img src="${picture(p.file)}" alt="${safe(p.words)}" loading="lazy"><figcaption>${safe(p.words)}</figcaption></figure>`).join('')}</div>
  <ul>${s.checks.filter(c => !c.small || !c.ok).map(c => `<li class="${c.ok ? '' : 'no'}">${safe(c.words)}</li>`).join('')}</ul>
  <details><summary>Details of this step (${s.checks.length} checks, ${Math.round(s.seconds)} s)</summary><ul>${s.checks.map(c => `<li class="${c.ok ? '' : 'no'}">${safe(c.words)}${c.detail ? ` <code>${safe(c.detail)}</code>` : ''}</li>`).join('')}</ul>
  ${s.txns.length ? `<table>${s.txns.map(t => `<tr><td>${safe(t.what)}</td><td><code>${safe(t.id)}</code></td></tr>`).join('')}</table>` : ''}</details></section>`).join('\n')}
  <section><h2>What this can’t show</h2><p>No real wallet app has been asked yet (a stand-in window plays the wallet here), and neither Netlify nor Algorand’s main network was used. The first purchase with a real wallet is the first one on the live site: Mark’s own, before anybody else can buy.</p>
  <details><summary>Technical details</summary><table>
  <tr><td>Code</td><td><code>${safe(r.commit)}</code> (${safe(r.branch)})${r.changed.length ? `, <b>with changes that aren’t in it:</b> ${safe(r.changed.join('; '))}` : ', and nothing in the folder was different'}</td></tr>
  <tr><td>When</td><td>${safe(results.date)}, ${time(results.seconds)}</td></tr>${Object.entries(results.software).map(([k, v]) => `<tr><td>${safe(k)}</td><td>${safe(v)}</td></tr>`).join('')}</table></details></section>
  </main></body></html>\n`
  writeFileSync(join(folder, 'report.html'), html)
}
