/* Keeps the site standing while the visitor's browser translates it (Chrome and Edge do it by themselves, or when asked).
   For every text on the page the translation puts <font><font>…</font></font> in front of it and takes the text itself out.
   React goes on using the texts it made. When it next removed one of them, or put something in front of one, the browser
   refused ("not a child of this node"), and the whole site gave way to the recovery screen. That took seconds, on almost any
   page: until the strip on top had its number of wishes. And a text that changed stayed on the screen as it was before.
   So this remembers what stands in the place of each text taken out:
     - React removes the text: what stands in its place goes
     - React puts something in front of the text: it goes in front of what stands in its place
     - React changes the text: its new words take that place, and the browser translates them in turn
   What an extension moved, wrapped or took away can't stop the page any more either.
   tests/translated.browser.mjs translates every page the way Chrome does. */

const standIn = new WeakMap<Node, ChildNode>()   // a text of React's that was taken out → what is on the page for it: a <font>, or its new words
const wordsOf = new WeakMap<Node, Node>()        // new words put on the page here → React's text
const taken = new WeakSet<Node>()                // every <font> that stands in for a text

/** What React left in `parent` as `node`, as it is now: the node, what stands in its place, or what was put around it. Null: it is gone. */
function now(parent: Node, node: Node): Node | null {
  let at: Node | null = standIn.get(node) ?? node
  while (at && at.parentNode !== parent) at = at.parentNode
  return at
}

export function surviveTranslation() {
  if (typeof MutationObserver !== 'function') return
  const { removeChild, insertBefore, appendChild } = Node.prototype

  const changed = new MutationObserver(records => {
    for (const text of new Set(records.map(r => r.target as Text))) {
      const old = standIn.get(text)
      if (!old?.parentNode || text.parentNode) continue
      // a new text, not React's own: the translation passes over one it has had. The space it put beside a word stays.
      const was = old.textContent ?? '', end = /\s$/.test(was) && !/\s$/.test(text.data) ? ' ' : '', start = /^\s/.test(was) && !/^\s/.test(text.data) ? ' ' : ''
      const words = document.createTextNode(text.data && start + text.data + end)
      wordsOf.set(words, text); standIn.set(text, words)
      old.replaceWith(words)
    }
  })
  new MutationObserver(records => {
    for (const { removedNodes: [out], previousSibling: font } of records) {
      if (out?.nodeType !== Node.TEXT_NODE || out.parentNode || font?.nodeName !== 'FONT' || taken.has(font)) continue
      const text = wordsOf.get(out) ?? out
      taken.add(font)
      standIn.set(text, font as ChildNode)
      changed.observe(text, { characterData: true })
    }
  }).observe(document.documentElement, { childList: true, subtree: true })

  /** A text that React itself puts somewhere leaves nothing behind where it was. */
  const lift = (node: Node) => { const old = standIn.get(node); if (old) { standIn.delete(node); old.remove() } }

  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (!(child instanceof Node) || child.parentNode === this) return removeChild.call(this, child) as T
    const at = now(this, child)
    if (at) removeChild.call(this, at)
    return child
  }
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, before: Node | null): T {
    if (node instanceof Node) lift(node)
    return insertBefore.call(this, node, before instanceof Node && before.parentNode !== this ? now(this, before) : before) as T
  }
  Node.prototype.appendChild = function <T extends Node>(this: Node, node: T): T {
    if (node instanceof Node) lift(node)
    return appendChild.call(this, node) as T
  }
}
