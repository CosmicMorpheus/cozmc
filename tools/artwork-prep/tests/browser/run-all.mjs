/** Runs every real-browser test file, one after another, and writes the evidence summary.
 *
 *    node tests/browser/run-all.mjs [--runs N]        (default: 2 runs, to show up checks that do not repeat)
 *
 *  Each *.browser.mjs file is run as its own process: it starts tools/serve.py and Chromium itself and writes
 *  evidence/browser/results/<name>.json. This script keeps each run's output in evidence/browser/logs/, hashes
 *  the prepared output folder before and after (the tests must not change a byte of it), runs
 *  `prep.py verify-output` on it at the end, and writes evidence/browser/results.json and RESULTS.md.
 *  It exits non-zero when any check failed in any run, when a file crashed, when the output folder changed, or
 *  when the kit scripts are not the ones RESULTS.md describes (kit-statement.mjs).
 *
 *  COZMC_BROWSER_OUT and COZMC_BROWSER_EVIDENCE point the suite at another prepared output and evidence folder.
 */
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { EVIDENCE, OUT, TOOL } from './harness.mjs'
import { KIT_SHA256, KIT_STATEMENT, kitMatches } from './kit-statement.mjs'

const HERE = path.join(TOOL, 'tests', 'browser')
const FILES = fs.readdirSync(HERE).filter(name => name.endsWith('.browser.mjs')).sort()
const runsAt = process.argv.indexOf('--runs')
const RUNS = runsAt > 0 ? Number(process.argv[runsAt + 1]) : 2
if (!Number.isInteger(RUNS) || RUNS < 1 || RUNS > 10) {
  console.error('usage: node tests/browser/run-all.mjs [--runs N]   (N from 1 to 10)')
  process.exit(2)
}

/** What no file of this suite could test here. The files add their own entries. */
const NOT_TESTED = [
  ['Safari (WebKit) and Firefox', 'the suite runs Chromium only'],
  ['real phones and tablets, a real touch screen', 'emulated screens and emulated touch in desktop Chromium'],
  ['a visible (headed) browser window and a real graphics card', 'headless Chromium on a Linux virtual machine'],
  ['Windows and macOS', 'run on Linux only'],
  ['screen readers', 'the card\'s role, label, description and focus order were read from the page; no screen reader was run'],
  ['processor, memory and battery use', 'only the animation frames the card asks for were counted'],
  ['the website itself (its pages, its React wrapper web/react/HoloPreview.tsx, its own style sheet)', 'this suite drives the local review page of this tool'],
  ['browser zoom, enlarged text, forced colours and print', 'not part of the plan'],
]

/** One SHA-256 over every file under a folder: relative path, size and content. */
function treeHash(root) {
  const hash = crypto.createHash('sha256')
  let files = 0
  const walk = folder => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const full = path.join(folder, entry.name)
      if (entry.isDirectory()) walk(full)
      else {
        const data = fs.readFileSync(full)
        hash.update(`${path.relative(root, full)}\0${data.length}\0`)
        hash.update(data)
        files++
      }
    }
  }
  walk(root)
  return { files, sha256: hash.digest('hex') }
}

const cell = value => {
  const text = (typeof value === 'string' ? value : JSON.stringify(value) ?? 'undefined').replace(/\|/g, '\\|').replace(/\s+/g, ' ')
  return text.length > 220 ? `${text.slice(0, 220)}…` : text
}

fs.mkdirSync(path.join(EVIDENCE, 'logs'), { recursive: true })
/** The kit scripts as they are on disk for this run, against what RESULTS.md says about them. */
const kitScripts = () => Object.fromEntries(Object.keys(KIT_SHA256).map(name =>
  [name, crypto.createHash('sha256').update(fs.readFileSync(path.join(TOOL, 'kit', name))).digest('hex')]))
const kitBefore = kitScripts()
const before = treeHash(OUT)
const runs = []
for (let run = 1; run <= RUNS; run++) {
  const files = []
  for (const file of FILES) {
    const name = file.replace(/\.browser\.mjs$/, '')
    const resultFile = path.join(EVIDENCE, 'results', `${name}.json`)
    fs.rmSync(resultFile, { force: true }) // a stale result must never stand in for a file that crashed
    const started = Date.now()
    const child = spawnSync(process.execPath, [path.join(HERE, file)], { cwd: TOOL, encoding: 'utf8', maxBuffer: 64 * 2 ** 20 })
    fs.writeFileSync(path.join(EVIDENCE, 'logs', `run${run}-${name}.log`), `${child.stdout ?? ''}${child.stderr ? `\n--- stderr ---\n${child.stderr}` : ''}`)
    let result = null
    try {
      result = JSON.parse(fs.readFileSync(resultFile, 'utf8'))
    } catch {
      // no result file: the file crashed before it could write one
    }
    files.push({ file: `tests/browser/${file}`, exit: child.status, seconds: Math.round((Date.now() - started) / 100) / 10, result })
    console.log(`run ${run}  ${file}: ${result ? `${result.passed} of ${result.total} checks passed` : 'NO RESULT'} (exit ${child.status})`)
  }
  const passed = files.reduce((sum, entry) => sum + (entry.result?.passed ?? 0), 0)
  const total = files.reduce((sum, entry) => sum + (entry.result?.total ?? 0), 0)
  runs.push({ run, passed, total, crashed: files.filter(entry => !entry.result).map(entry => entry.file), files })
  console.log(`run ${run}: ${passed} of ${total} checks passed`)
}
const after = treeHash(OUT)
const kitAfter = kitScripts()
const kitAsStated = kitMatches(kitBefore) && kitMatches(kitAfter)
const verify = spawnSync('python3', ['-B', path.join(TOOL, 'prep.py'), 'verify-output', OUT], { cwd: TOOL, encoding: 'utf8' })

// A check that passed in one run and failed in another does not repeat.
const outcomes = new Map()
for (const run of runs) {
  for (const entry of run.files) {
    for (const check of entry.result?.checks ?? []) {
      const key = `${entry.file} ${check.id}`
      outcomes.set(key, [...(outcomes.get(key) ?? []), check.pass])
    }
  }
}
const unstable = [...outcomes.entries()].filter(([, list]) => list.length !== RUNS || new Set(list).size > 1).map(([key, list]) => ({ check: key, passedPerRun: list }))

const last = runs.at(-1)
const environment = last.files.find(entry => entry.result?.environment)?.result.environment ?? null
const summary = {
  suite: 'cozmc-artwork-prep real-browser tests', kind: 'real-browser tests (Chromium through Playwright, the real tools/serve.py, kit, adapter and review page)',
  writtenAtUtc: new Date().toISOString(), environment, preparedOutput: path.relative(TOOL, OUT),
  runs: runs.map(run => ({ run: run.run, passed: run.passed, total: run.total, crashed: run.crashed,
    files: run.files.map(entry => ({ file: entry.file, exit: entry.exit, seconds: entry.seconds, passed: entry.result?.passed ?? null, total: entry.result?.total ?? null })) })),
  checksThatDidNotRepeat: unstable,
  failures: runs.flatMap(run => run.files.flatMap(entry => (entry.result?.checks ?? []).filter(check => !check.pass).map(check => ({ run: run.run, file: entry.file, ...check })))),
  preparedOutputUnchanged: { before, after, identical: before.sha256 === after.sha256 && before.files === after.files },
  kit: { statement: KIT_STATEMENT, sha256Before: kitBefore, sha256After: kitAfter, asStated: kitAsStated },
  verifyOutput: { exit: verify.status, output: (verify.stdout ?? '').trim().split('\n') },
  notTested: [...NOT_TESTED.map(([what, reason]) => ({ id: 'suite', what, reason })), ...last.files.flatMap(entry => entry.result?.notTested ?? [])],
  notes: last.files.flatMap(entry => (entry.result?.notes ?? []).map(note => ({ file: entry.file, note }))),
  lastRun: last.files.map(entry => entry.result ?? { file: entry.file, crashed: true }),
}
fs.writeFileSync(path.join(EVIDENCE, 'results.json'), `${JSON.stringify(summary, null, 2)}\n`)

const lines = []
const add = (...text) => lines.push(...text)
add('# Real-browser test results', '',
  'These are real-browser tests: headless Chromium driven by Playwright against the real `tools/serve.py`, the renderer scripts in `kit/`, the web adapter and the review page, on a prepared output folder. They are not unit tests with stand-ins. Where a test needs a file to fail or change, the browser\'s request is intercepted; the tests edit no file of the prepared output or of `kit/`.', '',
  `The renderer under test is not the supplied one unchanged: ${KIT_STATEMENT} The three scripts were hashed before and after the runs: ${kitAsStated ? 'they are the files this sentence names' : `THEY ARE NOT the files this sentence names (${JSON.stringify(kitAfter)})`}.`, '',
  `- Written (UTC): ${summary.writtenAtUtc}`,
  `- Prepared output: \`${summary.preparedOutput}\``,
  environment ? `- Chromium ${environment.chromium} (headless), Playwright ${environment.playwright}, Node ${environment.node}, ${environment.os}` : '- Environment: not recorded (no file produced a result)',
  `- Command: \`node tests/browser/run-all.mjs --runs ${RUNS}\``, '',
  '## Runs', '', `| File | ${runs.map(run => `Run ${run.run}`).join(' | ')} | Seconds (last run) |`, `|---|${runs.map(() => '---').join('|')}|---|`)
for (const [index, entry] of last.files.entries()) {
  add(`| \`${entry.file}\` | ${runs.map(run => { const r = run.files[index]; return r.result ? `${r.result.passed} of ${r.result.total}` : `crashed (exit ${r.exit})` }).join(' | ')} | ${entry.seconds} |`)
}
add(`| **All files** | ${runs.map(run => `**${run.passed} of ${run.total}**`).join(' | ')} | |`, '',
  unstable.length ? `Checks that did not give the same result in every run: ${unstable.length} (listed below).` : `Every check gave the same result in all ${RUNS} runs.`, '',
  `Prepared output folder before and after all runs: ${summary.preparedOutputUnchanged.identical ? 'byte-identical' : 'CHANGED'} (${before.files} files, SHA-256 over paths, sizes and contents \`${before.sha256}\` before, \`${after.sha256}\` after).`, '',
  `\`python3 -B prep.py verify-output ${summary.preparedOutput}\` afterwards: exit ${verify.status}.`, '', '```', ...summary.verifyOutput.output, '```', '')
if (unstable.length) {
  add('## Checks that did not repeat', '', '| Check | Passed in run 1, 2, … |', '|---|---|', ...unstable.map(item => `| ${cell(item.check)} | ${item.passedPerRun.join(', ')} |`), '')
}
add('## Failures', '')
if (summary.failures.length === 0) add('None in any run.', '')
for (const failure of summary.failures) {
  add(`### Run ${failure.run}: ${failure.id} (${failure.file})`, '', failure.what, '', '```', `expected: ${JSON.stringify(failure.expected)}`, `actual:   ${JSON.stringify(failure.actual)}`, '```', '')
}
add('## Not tested', '', '| What | Why |', '|---|---|', ...summary.notTested.map(item => `| ${cell(item.what)} | ${cell(item.reason)} |`), '',
  '## Notes from the tests', '', ...summary.notes.map(item => `- \`${item.file}\`: ${item.note}`), '',
  '## Every check of the last run', '', 'Long values are cut here; `results.json` and `results/<file>.json` hold them whole.', '')
for (const entry of last.files) {
  add(`### ${entry.file}`, '')
  if (!entry.result) {
    add(`Crashed without a result (exit ${entry.exit}); see \`logs/\`.`, '')
    continue
  }
  add(entry.result.title, '', '| Result | Check | What | Expected | Actual |', '|---|---|---|---|---|',
    ...entry.result.checks.map(check => `| ${check.pass ? 'pass' : '**FAIL**'} | ${cell(check.id)} | ${cell(check.what)} | ${cell(check.expected)} | ${cell(check.actual)} |`), '')
}
fs.writeFileSync(path.join(EVIDENCE, 'RESULTS.md'), `${lines.join('\n')}\n`)

const allPassed = runs.every(run => run.passed === run.total && run.total > 0 && run.crashed.length === 0)
console.log(`${runs.map(run => `run ${run.run}: ${run.passed} of ${run.total} checks passed`).join('; ')}`)
console.log(`prepared output ${summary.preparedOutputUnchanged.identical ? 'unchanged' : 'CHANGED'}; verify-output exit ${verify.status}; kit scripts ${kitAsStated ? 'as stated' : 'NOT AS STATED'}`)
process.exit(allPassed && summary.preparedOutputUnchanged.identical && verify.status === 0 && unstable.length === 0 && kitAsStated ? 0 : 1)
