/* The Holo Studio (#/holo-studio, or #/holo-studio?artwork=<id> for an artwork): anyone tries looks on the artworks, free and
   without a wallet. It sells nothing, makes no NFT, and calls no wallet and no API.

   Built after Mark's own Studio: the large card under the stars with pause and expand, and the panel with its tabs, sliders and
   glow placement.

   - What a look may be is decided in design.mjs.
   - A look being tried is kept in this browser, one for each artwork, and is never sent. What is kept is checked when it is read.
   - The artworks come from the catalogs in HOLO_CATALOGS (config.ts), joined by id with the list of what is on their cards
     (looks.ts). A new collection is one more catalog there: nothing here counts artworks or expects a zodiac sign.
   - The card is drawn by the supplied renderer, with the card's lettering (lettering.ts). Sparkle over 100 is a second layer of
     sparkles, which design.mjs adds to it here, before the first card is made.
   - Since Holo Studio 1.3 (31 Dec 2026, Mark's call): the foil's finish, angle, sweep and placement, the foil brush (FoilBrush.tsx)
     and the sky (Cosmos), beside the eyes' glow and the placed glows the Studio already had. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'
import { HOLO_CATALOGS } from '../config'
import { galleryHref } from '../gallery/model'
import { loadCatalog, loadKit, signName, useHoloCard, useStillOnly } from './cardStage'
import { CONTROLS, EYES, GLOW, MAX_GLOWS, addSecondLayer, cardSettings, readDesign, sameDesign, secondLayer, startingDesign, stillAt } from './design.mjs'
import type { ControlName, Coverage, Design, EyeGlow, Finish, Glow, SkyMode, Stroke } from './design.mjs'
import { FoilBrush } from './FoilBrush'
import { createPreviewPreset } from './holo-adapter.mjs'
import type { PublicCatalog, PublicCatalogArtwork } from './holo-adapter.mjs'
import { loadLettering, useLettering } from './lettering'
import { eyesOf, listedArtwork } from './looks'
import type { ListedArtwork } from './looks'
import './holo-studio.css'

/** An artwork that can be chosen, with the catalog it is in. */
type Piece = { catalog: PublicCatalog; art: PublicCatalogArtwork }
/** The renderer's card, as far as the Studio needs it (public/holo/kit/cozmc-card.js). */
type Drawn = HTMLElement & { configure(patch: object, seconds?: number): unknown; poseAt(seconds: number, x?: number, y?: number): void }

/* ---------------- the renderer ---------------- */

/** The second layer of sparkles for the next card that is made; the renderer asks for it by itself (addSecondLayer). */
let nextLayer: { seed: number; amount(): number } | null = null
let kit: Promise<boolean> | null = null
/** The renderer with its second layer and its lettering: true when cards can be made. */
const loadStudioKit = () => kit ??= Promise.all([loadKit(), loadLettering()]).then(([loaded]) => {
  if (loaded) addSecondLayer(window, () => nextLayer)
  return loaded
})
/** The second layer's seed for an artwork that isn't in the list: any other seed looks alike. */
const otherSeed = (seed: number) => (seed + 1) % 2 ** 32

/** Everything about a card but its look: the words and the seed in the list, or the catalog's. */
const lookOf = ({ catalog, art }: Piece, listed?: ListedArtwork) => ({ ...createPreviewPreset(catalog, art.id).card,
  ...(listed && { character: listed.title, collection: listed.cardLine, artist: listed.artist, seed: listed.seed }) })

/* ---------------- what is kept in this browser ---------------- */

// (the gallery's buttons read the second: Gallery.tsx, forStudio)
const KEPT = 'cozmc-holo-design:', CHOSEN = 'cozmc-holo-artwork'
const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const keep = (key: string, value: string | null) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value) } catch { /* private window: it lasts as long as the page */ } }
/** The look being tried on an artwork. */
function keptDesign(id: string) {
  try { return readDesign(JSON.parse(read(KEPT + id) ?? 'null')) } catch { return null }
}
/** The artwork the address names (the gallery's links): #/holo-studio?artwork=bex-v31-leo. */
const artworkInAddress = () => /[?&]artwork=([a-z0-9-]{1,80})$/.exec(location.hash)?.[1] ?? null

/* ---------------- icons (from Mark's Studio) ---------------- */

const ICONS = {
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3.5" />, play: <path d="m7 4 13 8-13 8z" />,
  expand: <path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5" />, close: <path d="m5 5 14 14M5 19 19 5" />,
  sliders: <><path d="M3 7h4m5 0h9M3 17h9m5 0h4" /><circle cx="9.5" cy="7" r="2.5" /><circle cx="14.5" cy="17" r="2.5" /></>,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="2" /><path d="M12 1v5m0 12v5M1 12h5m12 0h5" /></>,
  foil: <path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5" />, sparkle: <path d="M10 5q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8Zm9-3v6m-3-3h6m-3 13v4m-2-2h4" />,
  pulse: <path d="M2 12h5l3-9 4 18 3-9h5" />, tilt: <path d="m9 2 10 3-4 15-10-3zM2 11q-3 7 19 2m-3-3 4 3-3 4" />,
  reset: <path d="M4 10a8.5 8.5 0 1 1 1.5 7M4 4v6h6" />,
  angle: <path d="M4 20 20 4M4 20h16M11 20a7 7 0 0 0-2-5" />, sweep: <path d="M3 12h13m-4-5 5 5-5 5M3 6h6M3 18h6" />,
  brush: <path d="M6 14c-3 0-2 5-4 6 7 2 10-2 8-5-1-1-2-1-4-1Zm2 0L18 3a2 2 0 0 1 3 3L10 16" />,
  sky: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m3 17 5-5 4 4 3-3 6 6" /></>,
  flow: <path d="M2 9q5-5 10 0t10 0M2 15q5-5 10 0t10 0" />, comet: <path d="M15 9 3 21m14-10L8 20m6-15L4 15" />,
}
const Icon = ({ name }: { name: keyof typeof ICONS }) => <svg className="holo-icon" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>

type Shown = { name: ControlName; label: string; icon: keyof typeof ICONS; text: (n: number) => string }
const pct = (n: number) => `${n}%`
/** The foil's sliders. Tilt and sweep are seen only while the card moves, so it goes on moving while they are set. */
const FOIL: Shown[] = [
  { name: 'foil', label: 'Foil intensity', icon: 'foil', text: pct }, { name: 'sparkle', label: 'Foil sparkle', icon: 'sparkle', text: pct },
  { name: 'angle', label: 'Reflection angle', icon: 'angle', text: n => `${n}°` },
  { name: 'sweep', label: 'Sweep speed', icon: 'sweep', text: n => n ? `${n}×` : 'Off' },
  { name: 'tilt', label: 'Tilt range', icon: 'tilt', text: n => `${n}°` },
]
const MOVING: ControlName[] = ['tilt', 'sweep', 'flow']
/** The sky's sliders (Cosmos). */
const SKY: Shown[] = [
  { name: 'nebula', label: 'Nebula background', icon: 'image', text: pct }, { name: 'twinkle', label: 'Star twinkle', icon: 'sparkle', text: pct },
  { name: 'energy', label: 'Energy currents', icon: 'sky', text: pct }, { name: 'flow', label: 'Flow speed', icon: 'flow', text: pct },
  { name: 'aurora', label: 'Aurora', icon: 'foil', text: pct }, { name: 'stardust', label: 'Stardust', icon: 'sparkle', text: pct },
  { name: 'comets', label: 'Comets', icon: 'comet', text: pct },
]
const SKY_OFF = { nebula: 0, twinkle: 0, energy: 0, aurora: 0, stardust: 0, comets: 0 }
const FINISHES: { id: Finish; label: string }[] = [{ id: 'galaxy', label: 'Galaxy' }, { id: 'gold', label: 'Gold' }, { id: 'prism', label: 'Prism' }, { id: 'ice', label: 'Ice' }]
const PLACES: { id: Coverage; label: string; title: string }[] = [
  { id: 'auto', label: 'Auto', title: 'Soft foil around the portrait’s edges' }, { id: 'frame', label: 'Frame', title: 'Foil only outside the picture' },
  { id: 'full', label: 'Full', title: 'Foil across the whole card' }, { id: 'brush', label: 'Painted', title: 'Foil on the frame and on the details you paint' },
]
const SKY_PLACES: { id: SkyMode; label: string }[] = [{ id: 'behind', label: 'Behind art' }, { id: 'over', label: 'Over art' }]
/** How bright the glows are once the first one is placed, and the eyes once something else about their glow is set. */
const PULSE_ON = 60, EYES_ON = 80
/** How long the card still stands after the last change, in ms. */
const STANDS = 900
/** Where the picture is on a card, in parts of the card's width and height (public/holo/kit/cozmc-card.js, portrait). */
const PICTURE = { left: '5.9%', top: `${100 * 228 / 1400}%`, width: '88.2%' }
/** The look every artwork starts from. */
const START = startingDesign()

const filled = (value: number, { min, max }: { min: number; max: number }) => ({ '--pct': `${100 * (value - min) / (max - min)}%` }) as CSSProperties

/* ---------------- the page ---------------- */

/** How wide the plain picture shows while the card is on its way (holo-studio.css). */
const IMAGE_SIZES = '(max-width: 859px) 72vw, 500px'
type Tab = 'foil' | 'cosmos' | 'glows'
/** A step that Undo takes back: the glows before it, what it was, and whether it turned the pulse on. */
type Step = { glows: Glow[]; what: string; lit: boolean }
/** Numbers the steps, on and on: also after another tab or artwork, no two of them have the same name. */
let stepNumber = 0

export function HoloStudio() {
  const [pieces, setPieces] = useState<Piece[] | null | undefined>(undefined)          // undefined: loading; null: not available
  const [kitLoaded, setKitLoaded] = useState<boolean | null>(null)                     // null: loading
  const [chosen, setChosen] = useState('')                                             // the artwork
  const [designs, setDesigns] = useState<Record<string, Design | null>>({})            // changed on this visit; null: reset
  const [before, setBefore] = useState<{ id: string; design: Design } | null>(null)    // what the last reset replaced
  const [tab, setTab] = useState<Tab>('foil')
  const [brushing, setBrushing] = useState(false)                                      // the foil brush is open
  const [paused, setPaused] = useState(false)
  const [large, setLarge] = useState(false)
  const [marks, setMarks] = useState(true)                                             // whether the glows' markers show
  const [held, setHeld] = useState(false)                                              // something is being changed
  const stillOnly = useStillOnly()
  const steps = useRef<Record<string, Step[]>>({})                                     // for Undo, by artwork
  const stage = useRef<HTMLElement>(null), tabs = useRef<HTMLDivElement>(null), known = useRef(pieces)
  known.current = pieces

  useLettering()
  useEffect(() => { document.title = 'Holo Studio | COZMC' }, [])
  useEffect(() => {
    let live = true
    Promise.all(HOLO_CATALOGS.map(loadCatalog)).then(found => {
      if (!live) return
      const all = new Map<string, Piece>()
      for (const catalog of found) for (const art of catalog?.artworks ?? []) if (!all.has(art.id)) all.set(art.id, { catalog: catalog!, art })
      setPieces(all.size ? [...all.values()] : null)
      const named = artworkInAddress(), last = read(CHOSEN)
      setChosen([named, last].find((id): id is string => !!id && all.has(id)) ?? [...all.keys()][0] ?? '')
      if (named && all.has(named)) keep(CHOSEN, named)
    })
    loadStudioKit().then(loaded => { if (live) setKitLoaded(loaded) })
    return () => { live = false }
  }, [])
  useEffect(() => {   // another artwork's link, on this page
    const moved = () => {
      if (!location.hash.startsWith('#/holo-studio')) return
      const named = artworkInAddress()
      if (named && known.current?.some(p => p.art.id === named)) { setChosen(named); keep(CHOSEN, named) }
    }
    addEventListener('hashchange', moved)
    return () => removeEventListener('hashchange', moved)
  }, [])

  const piece = pieces?.find(p => p.art.id === chosen), listed = listedArtwork(chosen)
  const kept = useMemo(() => keptDesign(chosen), [chosen])
  const design = (chosen in designs ? designs[chosen] : kept) ?? START
  /** Keeps a look being tried, for this visit and in this browser. */
  const put = (next: Design | null) => {
    setDesigns(all => ({ ...all, [chosen]: next }))
    keep(KEPT + chosen, next && !sameDesign(next, START) ? JSON.stringify(next) : null)
  }
  /** moving: the card goes on meanwhile (its speed and its tilt can't be seen while it stands). */
  const change = (next: Design | null, moving = false) => {
    const checked = next && readDesign(next)
    if (next && !checked) return
    put(checked)
    if (!moving) hold()
  }
  /** Changes the glows, so that Undo can take it back. what: changes of the same thing in a row are one step, and none if they
      end where they began. Glows light only with the pulse: the first one turns it on if it is off. */
  const setGlows = (glows: Glow[], what: string) => {
    const mine = steps.current[chosen] ??= [], last = mine.at(-1), lights = !design.glows.length && glows.length > 0 && !design.pulse
    if (last?.what !== what) mine.push({ glows: design.glows, what, lit: lights })
    else if (JSON.stringify(glows) === JSON.stringify(last.glows)) mine.pop()
    change({ ...design, glows, ...(lights && { pulse: PULSE_ON }) })
  }
  const undo = () => { const last = steps.current[chosen]?.pop(); if (last) change({ ...design, glows: last.glows, ...(last.lit && design.pulse === PULSE_ON && { pulse: 0 }) }) }

  /* While something is changed the card stands still at the pulse's height, or the page couldn't follow the pointer: the card takes
     long to draw. Its glows then lie over it as a layer of their own (LiveGlows): they show at once and at their brightest, and the
     card isn't drawn again for them. It goes on a moment after the last change, but not while the pointer is down (press). */
  const pressed = useRef(false), release = useRef<ReturnType<typeof setTimeout>>(undefined)
  const hold = () => {
    clearTimeout(release.current)
    setHeld(true)
    if (!pressed.current) release.current = setTimeout(setHeld, STANDS, false)
  }
  const press = () => { pressed.current = true; hold() }
  /** Whoever comes to the card wants to tilt it. */
  const goOn = () => { if (!pressed.current) { clearTimeout(release.current); setHeld(false) } }
  useEffect(() => {
    const letGo = () => { if (pressed.current) { pressed.current = false; hold() } }
    const ENDS = ['pointerup', 'pointercancel', 'blur', 'contextmenu']   // (let go over another window or tab, nothing else says so)
    for (const end of ENDS) addEventListener(end, letGo)
    return () => { clearTimeout(release.current); for (const end of ENDS) removeEventListener(end, letGo) }
  }, [])

  /* the card on the stage */
  const look = useMemo(() => piece && lookOf(piece, listed), [piece, listed])
  const seed2 = listed?.seed2 ?? otherSeed(look?.seed ?? 0)
  const { color, power, size } = design.eyes
  const { glows: _, ...rest } = design, restText = JSON.stringify(rest)
  const bare = useMemo(() => ({ ...design, glows: [] }), [restText])   // (the same one while only the glows change)
  const onCard = held ? bare : design   // (the same one, however the glows change meanwhile: the card isn't drawn again)
  const eyes = eyesOf(chosen)
  /** Sets something about the eyes' glow; what is set while it is off turns it on, or nothing would be seen of it. */
  const setEyes = (more: Partial<EyeGlow>) => change({ ...design, eyes: { ...design.eyes, ...(!power && { power: EYES_ON }), ...more } })
  const now = useRef({ design: onCard, eyes, look, seed2, paused, stillOnly, held })
  now.current = { design: onCard, eyes, look, seed2, paused, stillOnly, held }
  const maker = {
    before() { nextLayer = { seed: now.current.seed2, amount: () => secondLayer(now.current.design) } },
    made: (card: HTMLElement) => dress(card as Drawn),
  }
  function dress(card: Drawn) {
    const { design, eyes, look, paused, stillOnly, held } = now.current
    const still = stillOnly || held, lit = design.pulse > 0 || design.eyes.power > 0
    // at its brightest moment; with no glow at all it just stops where it is
    card.configure({ ...look, ...cardSettings(design, eyes), paused: paused || still }, still && (stillOnly || lit) ? stillAt(design) : undefined)
  }
  const { host, shown, awaitingCard, problem, card, tryAgain } = useHoloCard(piece?.catalog, chosen, kitLoaded, IMAGE_SIZES, maker)
  const drawn = useRef(onCard)
  useLayoutEffect(() => {   // (before the page is painted: the layer of glows comes and goes with it)
    const it = card() as Drawn | null
    if (it) dress(it)
    // paused between two beats, a glow that is being set couldn't be seen
    if (it && paused && !held && (onCard.pulse || onCard.eyes.power) && drawn.current !== onCard) it.poseAt(stillAt(onCard))
    drawn.current = onCard
  }, [onCard, look, paused, stillOnly, held])

  /* the card alone, over the whole window */
  useLayoutEffect(() => {
    const node = stage.current
    if (!large || !node) return
    const top = scrollY, root = document.documentElement, resting: HTMLElement[] = []
    node.setAttribute('popover', 'manual')   // the top layer: above the header, without moving the card in the page (it would load again)
    node.showPopover()
    for (let e: HTMLElement = node; e.parentElement && e !== document.body; e = e.parentElement) {
      for (const other of e.parentElement.children) if (other !== e && other instanceof HTMLElement && !other.inert) { other.inert = true; resting.push(other) }
    }
    root.style.overflow = 'hidden'
    const escape = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setLarge(false) }
    addEventListener('keydown', escape)
    return () => {
      removeEventListener('keydown', escape)
      for (const other of resting) other.inert = false
      root.style.overflow = ''
      node.hidePopover()
      node.removeAttribute('popover')
      if (location.hash.startsWith('#/holo-studio')) scrollTo({ top, behavior: 'instant' })   // (not on the page someone went on to)
    }
  }, [large])

  const status = pieces === undefined ? 'Loading the Studio…' : pieces === null ? 'The Studio isn’t available right now. Reloading the page tries again.'
    : problem ?? (stillOnly ? 'The card stays still, because this device asks for less motion.' : paused ? 'Paused.' : !design.tilt ? 'Tilt is off.'
      : matchMedia('(pointer: coarse)').matches ? 'Drag the card to tilt it.' : 'Move over the card, or click it and use the arrow keys, to tilt it.')
  const collections = [...new Map(pieces?.map(p => [p.catalog.collection.id, p.catalog.collection])).values()]
  const choices = (of: Piece[]) => of.map(({ art: a }) => <option key={a.id} value={a.id}>{a.sign ? `${signName(a.sign)} · ${a.title}` : a.title}</option>)
  /** The address stops naming an artwork: a reload opens the one chosen last. */
  const choose = (id: string) => { setChosen(id); keep(CHOSEN, id); history.replaceState(history.state, '', '#/holo-studio') }
  const untouched = sameDesign(design, START)
  const canGoBack = untouched && before?.id === chosen
  const reset = () => {
    if (canGoBack) { setBefore(null); return change(before!.design) }
    if (!untouched) { setBefore({ id: chosen, design }); steps.current[chosen] = []; change(null) }
  }
  const TABS: { id: Tab; label: string; icon: keyof typeof ICONS }[] = [{ id: 'foil', label: 'Foil', icon: 'foil' }, { id: 'cosmos', label: 'Cosmos', icon: 'sky' }, { id: 'glows', label: 'Glows', icon: 'target' }]
  const slider = ({ name, label, icon, text }: Shown) => <Slider key={name} icon={icon} label={label} value={design[name]} of={CONTROLS[name]} text={text(design[name])}
    set={n => change({ ...design, [name]: n }, MOVING.includes(name))} press={MOVING.includes(name) ? undefined : press} />
  const skyOn = SKY.some(({ name }) => name !== 'flow' && design[name] > 0)
  const goToTab = (id: Tab) => { setTab(id); tabs.current?.querySelectorAll('button')[TABS.findIndex(t => t.id === id)].focus() }
  const moveTab = (e: KeyboardEvent) => {
    const at = TABS.findIndex(t => t.id === tab), to = e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1
      : e.key === 'ArrowRight' ? (at + 1) % TABS.length : e.key === 'ArrowLeft' ? (at + TABS.length - 1) % TABS.length : -1
    if (to < 0) return
    e.preventDefault()
    goToTab(TABS[to].id)
  }

  return (
    <article className="holo-page holo-studio">
      <header className="holo-studio__head">
        <h1>Holo Studio</h1>
        <p>Try a holo look for free. No wallet needed.</p>
        <a className="holo-studio__back" href={galleryHref(piece?.catalog.collection.id)}><span aria-hidden="true">←</span> Back to the gallery</a>
      </header>
      <div className="holo-studio__layout">
        <div className="holo-studio__edit" data-tab={tab}>
          <section className="holo-studio__stage" ref={stage} aria-label="The card">
            <Sky />
            <div className="holo-studio__card" onPointerEnter={goOn}>
              <div className="holo-page__stage" ref={host} data-awaiting-card={awaitingCard ? '' : undefined} />
              {held && shown === 'holo' && piece && <LiveGlows piece={piece} design={design} />}
            </div>
            <div className="holo-studio__transport">
              {piece && <button type="button" className="holo-studio__round" disabled={stillOnly || shown !== 'holo'} title={paused ? 'Resume the card' : 'Pause the card'} aria-label={paused ? 'Resume the card' : 'Pause the card'} onClick={() => setPaused(!paused)}><Icon name={paused ? 'play' : 'pause'} /></button>}
              <div>
                <p className="holo-page__status" role="status">{status}</p>
                {tryAgain}
              </div>
              {piece && 'showPopover' in HTMLElement.prototype && <button type="button" className="holo-studio__round" title={large ? 'Close the large view' : 'Show the card large'} aria-label={large ? 'Close the large view' : 'Show the card large'} onClick={() => setLarge(!large)}><Icon name={large ? 'close' : 'expand'} /></button>}
            </div>
          </section>

          {piece && (
            <section className="holo-studio__panel" aria-labelledby="holo-look-head">
              <div className="holo-studio__intro">
                <h2 id="holo-look-head">Your look</h2>
                <p className="small">Change it as you like. It stays in this browser.</p>
              </div>
              <div className="holo-studio__artwork">
                <label htmlFor="holo-page-artwork">Artwork</label>
                <select id="holo-page-artwork" value={chosen} onChange={event => choose(event.target.value)}>
                  {collections.length < 2 ? choices(pieces!) : collections.map(c => <optgroup key={c.id} label={c.name}>{choices(pieces!.filter(p => p.catalog.collection.id === c.id))}</optgroup>)}
                </select>
              </div>
              <div role="tablist" aria-label="What to change" ref={tabs} onKeyDown={moveTab}>
                {TABS.map(t => <button key={t.id} type="button" role="tab" id={`holo-tab-${t.id}`} aria-selected={t.id === tab} aria-controls="holo-tab-panel" tabIndex={t.id === tab ? 0 : -1} onClick={() => setTab(t.id)}><Icon name={t.icon} />{t.label}{t.id === 'glows' && design.glows.length > 0 && ` (${design.glows.length})`}</button>)}
              </div>
              <div role="tabpanel" id="holo-tab-panel" aria-labelledby={`holo-tab-${tab}`}>
                <fieldset>
                  <legend className="sr-only">{TABS.find(t => t.id === tab)!.label}</legend>
                  {tab === 'foil' ? (
                    <div className="holo-studio__sliders">
                      <Choices label="Foil finish" options={FINISHES} value={design.finish} set={finish => change({ ...design, finish })} swatches />
                      {FOIL.map(slider)}
                      <Choices label="Foil placement" options={PLACES} value={design.coverage} set={coverage => change({ ...design, coverage })} />
                      {design.coverage === 'brush' && !design.strokes.length && <p className="small holo-studio__hint">Paint the details that should shine with the foil brush.</p>}
                      <div className="holo-studio__buttons">
                        <button type="button" onClick={() => setBrushing(true)}><Icon name="brush" />Foil brush{design.strokes.length ? ` (${design.strokes.length})` : ''}</button>
                      </div>
                    </div>
                  ) : tab === 'cosmos' ? (
                    <div className="holo-studio__sliders">
                      <Choices label="Sky placement" options={SKY_PLACES} value={design.skyMode} set={skyMode => change({ ...design, skyMode })} />
                      <p className="small holo-studio__hint">{design.skyMode === 'over' ? 'Over art: use it sparingly, for artwork without a see-through background.' : 'Behind art: the sky shows where the artwork is see-through.'}</p>
                      {SKY.map(slider)}
                      <div className="holo-studio__buttons">
                        <button type="button" aria-disabled={!skyOn} onClick={() => { if (skyOn) change({ ...design, ...SKY_OFF }) }}>Turn sky off</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {eyes && (
                        <div className="holo-studio__eyes" role="group" aria-labelledby="holo-eyes">
                          <h3 id="holo-eyes"><Icon name="pulse" />Eye glow</h3>
                          <p className="small">The eyes light up and fade in an even beat.</p>
                          <Slider label="Brightness" name="Eye glow brightness" value={power} of={EYES.power} text={power ? `${power}%` : 'Off'} set={n => setEyes({ power: n })} press={press} />
                          <Slider label="Size" name="Eye glow size" value={size} of={EYES.size} text={`${size}%`} set={n => setEyes({ size: n })} press={press} />
                          {/* (the card goes on moving while this one is set: the beat is what there is to see) */}
                          <Slider label="Pulse speed" value={design.speed} of={CONTROLS.speed} text={beat(design.speed)} set={n => change({ ...design, speed: n, ...(!power && { eyes: { ...design.eyes, power: EYES_ON } }) }, true)} />
                          <label className="holo-studio__color">Color<input type="color" value={color} aria-label="Eye glow color" onChange={e => setEyes({ color: e.target.value })} /></label>
                        </div>
                      )}
                      <Glows key={chosen} piece={piece} design={design} set={setGlows} press={press} pulse={design.pulse} setPulse={n => change({ ...design, pulse: n })} marks={marks} setMarks={setMarks} undo={undo} canUndo={!!steps.current[chosen]?.length} />
                    </>
                  )}
                  <div className="holo-studio__actions">
                    <button type="button" className="holo-studio__text" aria-disabled={untouched && !canGoBack} onClick={reset}><Icon name="reset" />{canGoBack ? 'Bring my look back' : 'Reset to the starting look'}</button>
                  </div>
                </fieldset>
              </div>
            </section>
          )}
          {brushing && piece && (
            <FoilBrush art={{ src: piece.art.image.src, srcSet: [...piece.art.image.smaller, piece.art.image].map(i => `${i.src} ${i.width}w`).join(', '), alt: piece.art.image.alt }}
              strokes={design.strokes} close={() => setBrushing(false)}
              apply={(strokes: Stroke[]) => change({ ...design, strokes, coverage: strokes.length ? 'brush' : design.coverage === 'brush' ? 'auto' : design.coverage })} />
          )}
        </div>
      </div>
    </article>
  )
}

/** A slider with its name and its value. A finger that lands on it to scroll the page moves it first; the browser then cancels the
    touch, and the slider goes back. press: the card stands still while it is pulled. */
function Slider({ icon, label, name = label, value, of, text, set, press }: { icon?: keyof typeof ICONS; label: string; name?: string; value: number; of: { min: number; max: number }; text: string; set: (n: number) => void; press?: () => void }) {
  const before = useRef(value)
  return (
    <label className="holo-studio__slider">
      {icon && <Icon name={icon} />}<span>{label}</span><output>{text}</output>
      <input type="range" min={of.min} max={of.max} step={1} value={value} aria-label={name} aria-valuetext={text} style={filled(value, of)}
        onChange={e => set(Number(e.target.value))} onPointerDown={e => { before.current = value; if (!e.button) press?.() }} onPointerCancel={() => set(before.current)} />
    </label>
  )
}
/** A row of buttons of which one is chosen (the foil's finish and placement, the sky's placement). swatches: each has a little
    sample of its colours. */
function Choices<T extends string>({ label, options, value, set, swatches }: { label: string; options: { id: T; label: string; title?: string }[]; value: T; set: (v: T) => void; swatches?: boolean }) {
  return (
    <div className="holo-studio__choices" role="group" aria-label={label}>
      <h3>{label}</h3>
      <div data-swatches={swatches || undefined}>
        {options.map(o => <button key={o.id} type="button" aria-pressed={o.id === value} title={o.title} onClick={() => set(o.id)}>{swatches && <span className={`holo-studio__swatch holo-studio__swatch--${o.id}`} aria-hidden="true" />}{o.label}</button>)}
      </div>
    </div>
  )
}
/** How often there is a beat, in words. */
const beat = (speed: number) => `every ${Number((8 / speed).toFixed(1))} s`

/* ---------------- placing glows ---------------- */

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const percent = (n: number) => `${Math.round(n * 100)}%`
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/** The glows over the card's picture, as the renderer draws them at the pulse's height (glow, public/holo/kit/cozmc-card.js). */
function LiveGlows({ piece: { art }, design: { glows, pulse } }: { piece: Piece; design: Design }) {
  const { height, width } = art.variants[art.variants.length - 1], side = Math.max(width, height)
  const at = (n: number, length: number) => `${50 + 100 * (n - .5) * length / side}%`
  return (
    <div className="holo-studio__live" style={PICTURE} aria-hidden="true">
      {glows.map((g, i) => <span key={i} className="holo-studio__glow" style={{ left: at(g.x, width), top: at(g.y, height), width: `${200 * g.radius}%`, opacity: .94 * pulse / 100, '--glow': g.color } as CSSProperties} />)}
    </div>
  )
}

type GlowsProps = {
  piece: Piece; design: Design; set: (glows: Glow[], what: string) => void; undo: () => void; canUndo: boolean
  /** a glow is being changed for as long as the pointer is down */
  press: () => void
  /** how bright all of them get */
  pulse: number; setPulse: (n: number) => void
  marks: boolean; setMarks: (on: boolean) => void
}
/** The artwork with its glows: tap it to add one, tap a glow to choose it (then its color and size can be changed), drag it or
    use the arrow keys to move it. Each has a marker, open in the middle so that it hides nothing of the glow; without the markers
    everything works the same. */
function Glows({ piece: { art }, design: { glows }, set, press, pulse, setPulse, marks, setMarks, undo, canUndo }: GlowsProps) {
  const [chosen, setChosen] = useState(-1)
  const [next, setNext] = useState({ color: GLOW.startColor, radius: GLOW.startRadius })   // the next glow's
  const map = useRef<HTMLDivElement>(null), add = useRef<HTMLButtonElement>(null)
  const goTo = useRef<number | null>(null)                 // the glow the keyboard goes to once it is there; -1: the button that adds one
  /** the finger or the mouse that drags a glow: which one, where it is, and how far beside the glow's middle it took it */
  const finger = useRef<{ i: number; x: number; y: number; dx: number; dy: number } | null>(null), picked = useRef(-1)
  const [moving, setMoving] = useState(false)
  const glow: Glow | undefined = glows[chosen], full = glows.length >= MAX_GLOWS
  const { height, width } = art.variants[art.variants.length - 1], side = Math.max(width, height)

  useEffect(() => {
    if (goTo.current === null) return
    if (goTo.current < 0) add.current?.focus()
    else map.current?.querySelectorAll<HTMLElement>('button')[goTo.current]?.focus()
    goTo.current = null
  })
  const place = (x: number, y: number) => {
    if (full) return
    set([...glows, { x, y, ...next }], `add ${++stepNumber}`)
    setChosen(glows.length)
  }
  const at = (e: MouseEvent, dx = 0, dy = 0) => { const r = map.current!.getBoundingClientRect(); return [clamp((e.clientX - dx - r.left) / r.width), clamp((e.clientY - dy - r.top) / r.height)] as const }
  const alter = (i: number, patch: Partial<Glow>, what: string) => set(glows.map((g, n) => n === i ? { ...g, ...patch } : g), `${what} ${i}`)
  const remove = (i: number, keyboard: boolean) => {
    set(glows.filter((_, n) => n !== i), `remove ${++stepNumber}`)
    setChosen(-1)
    if (keyboard) goTo.current = glows.length > 1 ? Math.min(i, glows.length - 2) : -1
  }
  const paint = (patch: Partial<typeof next>, what: string) => {
    setNext({ ...next, ...(glow && { color: glow.color, radius: glow.radius }), ...patch })
    if (glow) alter(chosen, patch, what)
  }
  const { color, radius } = glow ?? next
  /** The glow whose middle is nearest to the pointer: where several lie close together, their markers cover each other. */
  const nearest = (e: MouseEvent) => { const [x, y] = at(e), far = (g: Glow) => Math.hypot((g.x - x) * width, (g.y - y) * height); return glows.reduce((best, g, i) => far(g) < far(glows[best]) ? i : best, 0) }
  const take = (e: PointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || e.button) return
    const i = picked.current = nearest(e), r = map.current!.getBoundingClientRect(), g = glows[i]
    // by finger only the chosen one is dragged: else nobody could scroll the page over the picture
    if (e.pointerType !== 'touch' || i === chosen) {
      e.currentTarget.setPointerCapture(e.pointerId)
      finger.current = { i, x: e.clientX, y: e.clientY, dx: e.clientX - r.left - g.x * r.width, dy: e.clientY - r.top - g.y * r.height }
      stepNumber++
      press()
    }
    setChosen(i)
  }
  const drag = (e: PointerEvent<HTMLButtonElement>) => {
    const was = finger.current
    if (!was || !e.currentTarget.hasPointerCapture(e.pointerId) || (e.clientX === was.x && e.clientY === was.y)) return
    finger.current = { ...was, x: e.clientX, y: e.clientY }
    setMoving(true)
    const [x, y] = at(e, was.dx, was.dy)
    alter(was.i, { x, y }, `drag ${stepNumber}`)
  }
  return (
    <div className="holo-studio__glows">
      <p className="small" id="holo-glow-help">Tap the artwork to add a glow. Tap a glow to choose it, then drag it or use the arrow keys to move it.</p>
      <div className="holo-studio__map" ref={map} data-full={full || undefined} data-bare={!marks || undefined} data-moving={moving || undefined} onClick={e => place(...at(e))}>
        <img src={art.image.src} srcSet={[...art.image.smaller, art.image].map(i => `${i.src} ${i.width}w`).join(', ')} sizes="(max-width: 859px) 86vw, 340px" width={width} height={height} alt={art.image.alt} draggable={false} />
        {glows.map((g, i) => (
          <span key={i} className="holo-studio__glow" style={{ left: `${g.x * 100}%`, top: `${g.y * 100}%`, width: `${200 * g.radius * side / width}%`, opacity: .94 * pulse / 100, '--glow': g.color } as CSSProperties} aria-hidden="true" />
        ))}
        {glows.map((g, i) => (
          <button key={i} type="button" className="holo-studio__mark" aria-pressed={i === chosen} aria-describedby="holo-glow-help" style={{ left: `${g.x * 100}%`, top: `${g.y * 100}%` }}
            aria-label={`Glow ${i + 1}: ${percent(g.x)} across, ${percent(g.y)} down`}
            onFocus={() => setChosen(finger.current?.i ?? i)} onClick={e => { e.stopPropagation(); setChosen(e.detail ? picked.current : i) }}
            onPointerDown={take} onPointerMove={drag} onLostPointerCapture={() => { finger.current = null; setMoving(false) }}
            onKeyDown={e => {
              const way = KEYS[e.key], far = e.shiftKey ? .05 : .01
              if (way) { e.preventDefault(); alter(i, { x: clamp(g.x + way[0] * far), y: clamp(g.y + way[1] * far) }, 'move') }
              else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(i, true) }
            }}><Mark chosen={i === chosen} /></button>
        ))}
      </div>
      <div className="holo-studio__tools">
        <p className="holo-studio__which">{glow ? `Glow ${chosen + 1} of ${glows.length}` : 'Next glow'}</p>
        <label>Color<input type="color" value={color} onPointerDown={() => { stepNumber++ }} aria-label={glow ? `Color of glow ${chosen + 1}` : 'Color of the next glow'} onChange={e => paint({ color: e.target.value }, `color ${stepNumber}`)} /></label>
        <Slider label="Size" name={glow ? `Size of glow ${chosen + 1}` : 'Size of the next glow'} value={Math.round(radius * 100)} of={{ min: GLOW.minRadius * 100, max: GLOW.maxRadius * 100 }} text={percent(radius)}
          set={n => paint({ radius: n / 100 }, `size ${stepNumber}`)} press={() => { stepNumber++; if (glow) press() }} />
        <Slider label="Brightness of all glows" value={pulse} of={CONTROLS.pulse} text={`${pulse}%`} set={setPulse} press={press} />
        <label className="holo-studio__marks"><input type="checkbox" checked={marks} onChange={e => setMarks(e.target.checked)} />Show markers</label>
      </div>
      <div className="holo-studio__buttons">
        <button type="button" ref={add} aria-disabled={full} onClick={() => {
          if (full) return
          goTo.current = glows.length
          const step = glows.filter(g => g.x === g.y).length * .04   // beside the last one added like this, not on top of it
          place(clamp(.5 + step), clamp(.5 + step))
        }}>Add a glow</button>
        <button type="button" aria-disabled={!glow} onClick={() => { if (glow) remove(chosen, true) }}>Remove</button>
        <button type="button" aria-disabled={!canUndo} onClick={() => { setChosen(-1); undo() }}>Undo</button>
        <button type="button" aria-disabled={!glows.length} onClick={() => { if (!glows.length) return; setChosen(-1); set([], `clear ${++stepNumber}`) }}>Clear</button>
      </div>
      <p className="small holo-studio__count" role="status">{full ? `${MAX_GLOWS} glows: a card takes no more.` : glows.length ? `${glows.length} of ${MAX_GLOWS} glows` : ''}</p>
    </div>
  )
}

/** A glow's marker: four short lines around an open middle, and a thin ring around the one that is chosen. */
const Mark = ({ chosen }: { chosen: boolean }) => (
  <svg viewBox="-16 -16 32 32" aria-hidden="true">{['back', 'front'].map(layer => (
    <g key={layer} className={layer}><path d="M0-9v-5.5M0 9v5.5M-9 0h-5.5M9 0h5.5" />{chosen && <circle r="14.5" />}</g>
  ))}</svg>
)

/* ---------------- the stars behind the card ---------------- */

/** The still star chart of Mark's Studio. It is only behind the card on this page, never part of it. */
function Sky(): ReactNode {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const chart = () => {
      const scale = Math.min(devicePixelRatio, 2), w = canvas.clientWidth, h = canvas.clientHeight, c = canvas.getContext('2d')
      if (!w || !h || !c) return
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale)
      c.scale(scale, scale)
      let state = 8901
      const rand = () => ((state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296)
      for (let i = 0; i < w * h / 770; i++) {
        const x = rand() * w, y = rand() * h, r = .35 + 1.05 * rand() ** 5
        c.globalAlpha = (.22 + .75 * rand()) * Math.max(0, 1 - Math.hypot(x / w - .5, y / h - .5) * 1.8)
        c.fillStyle = rand() > .73 ? '#85cfff' : '#fff4db'
        c.beginPath(); c.arc(x, y, r, 0, 7); c.fill()
        if (r > 1.28) {
          const g = c.createRadialGradient(x, y, 0, x, y, 10)
          g.addColorStop(0, '#a8d6ffae'); g.addColorStop(1, '#91c3ff00')
          c.fillStyle = g; c.fillRect(x - 10, y - 10, 20, 20)
          c.fillStyle = '#d4f1ff'; c.fillRect(x - .5, y - 5, 1, 10); c.fillRect(x - 4, y - .5, 8, 1)
        }
      }
      const card = canvas.parentElement!.querySelector<HTMLElement>('.holo-preview')
      const r = (card?.clientWidth ?? w / 2) * .77
      c.translate(w / 2, h / 2)
      c.strokeStyle = '#9bbfeb'; c.lineWidth = .8
      for (const [factor, a] of [[.87, .1], [1, .21], [1.038, .12], [1.3, .07]]) { c.globalAlpha = a; c.beginPath(); c.arc(0, 0, r * factor, 0, 2 * Math.PI); c.stroke() }
      c.fillStyle = '#adc8ec'
      for (let i = 0; i < 240; i++) {
        c.rotate(Math.PI / 120)
        c.globalAlpha = i % 10 === 0 ? .37 : .17
        c.fillRect(r, 0, r * (i % 10 === 0 ? .038 : .014), .9)
        if (i % 40 === 0) { c.globalAlpha = .7; c.beginPath(); c.arc(r, 0, 2.1, 0, Math.PI * 2); c.fill() }
      }
    }
    const watch = new ResizeObserver(chart)
    watch.observe(canvas)
    watch.observe(canvas.parentElement!)
    return () => watch.disconnect()
  }, [])
  return <canvas className="holo-studio__sky" ref={ref} aria-hidden="true" />
}
