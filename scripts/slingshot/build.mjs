/* Recompile Slingshot's contracts and refresh what the site reads from them.
     npm run slingshot:build
   Needs PuyaPy (pip install puyapy). The compiled contracts in contracts/slingshot/artifacts are
   committed, so nobody needs this unless they change contracts/slingshot/*.py. */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

execFileSync(process.platform === 'win32' ? 'puyapy.exe' : 'puyapy', ['contracts/slingshot', '--out-dir', 'artifacts', '--no-output-source-map'], { stdio: 'inherit' })

// the contract's own words for each check that can fail, by program counter (the site shows them to players)
const spec = JSON.parse(readFileSync('contracts/slingshot/artifacts/Slingshot.arc56.json', 'utf8'))
const errors = {}
for (const e of spec.sourceInfo.approval.sourceInfo) {
  if (!e.errorMessage || /^check self\.|^invalid |^index access|^application log|^account opted/.test(e.errorMessage)) continue
  for (const pc of e.pc) errors[pc] = e.errorMessage
}
writeFileSync('src/slingshot/errors.json', JSON.stringify(errors, null, 1) + '\n')
console.log(`src/slingshot/errors.json: ${Object.keys(errors).length} messages`)
