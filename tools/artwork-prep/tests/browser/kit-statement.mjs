/** What kit/ holds, said in one place for the browser suite's evidence (run-all.mjs) and checked against the
 *  files by tests/js/kit-provenance.test.mjs. Not a test file: nothing here runs a browser.
 *
 *  kit/cozmc-card.js is NOT the supplied renderer unchanged: it is the supplied renderer plus one local repair.
 */
export const KIT_SHA256 = Object.freeze({
  'cozmc-card.js': '987e85b6bf07b7e04992ec3966579e29ed266be3fe48c1964515acd9f10df8a1',
  'galaxy.js': '0361b63000cdc41ab7ffa98c69f620009ea2e7df7b0af5500c29e78f93f4c5e5',
  'nebula.js': '272416b18d58d80bf686f5882a9a41ffefd94e8f3a8575db72ad574e7c946a2e',
})
/** The reviewed original of cozmc-card.js, before the repair (docs/SPEC.md, A7). */
export const CARD_ORIGINAL_SHA256 = 'f8e3e8b883f623ca11795370c24a94d79bb58789a6a5293167e46bbea870f91a'

/** The sentence, in Markdown. */
export const KIT_STATEMENT = '`kit/cozmc-card.js` is the supplied renderer plus one local repair (four `.catch` handlers; '
  + `SHA-256 \`${KIT_SHA256['cozmc-card.js']}\`, from the reviewed original \`${CARD_ORIGINAL_SHA256}\`; `
  + '`kit/RETRY-PATCH.patch` reverses it). `kit/galaxy.js` and `kit/nebula.js` are byte-identical to the supplied ones.'

/** Compares measured hashes ({ name: sha256 }) with the ones the sentence names. */
export function kitMatches(measured) {
  return Object.entries(KIT_SHA256).every(([name, sha256]) => measured[name] === sha256)
}
