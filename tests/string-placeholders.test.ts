import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'

/* A `${…}` placeholder only works inside backticks. In plain quotes it is sent as written: the daily
   #winners post linked to "<${SITE_URL}/#/arcade/prizes>" from the move to cozmc.live until 19 Dec 2026. */
const root = join(import.meta.dirname, '..')
const walk = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? (name === 'node_modules' ? [] : walk(path)) : [path]
})

test('no placeholder is left inside plain quotes in the site, the scripts or the server', () => {
  const files = ['src', 'scripts', 'netlify'].flatMap(dir => walk(join(root, dir))).filter(f => /\.(m?[jt]sx?|mts)$/.test(f))
  assert.ok(files.length > 100, 'the code was found')
  const stray: string[] = []
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : undefined)
    const visit = (node: ts.Node) => {
      if (ts.isStringLiteral(node) && /\$\{\w/.test(node.text))
        stray.push(`${relative(root, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText()}`)
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  assert.deepEqual(stray, [])
})
