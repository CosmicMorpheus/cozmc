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
   - The Cosmos tab's moving light over the picture (nebula, currents, starlight, aurora, stardust, comets) is the sky of sky.mjs,
     drawn with the sparkles in the same way. */
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'
import { HOLO_CATALOGS } from '../config'
import { galleryHref } from '../gallery/model'
import { loadCatalog, loadKit, signName, useHoloCard, useStillOnly } from './cardStage'
import { CONTROLS, EYES, FINISH, GLOW, MAX_GLOWS, addSecondLayer, cardSettings, comesAndGoes, firstLayer, leanDesign, readDesign, sameDesign, secondLayer, skyLevels, startingDesign, stillAt } from './design.mjs'
import type { Design, EyeGlow, Finish, FinishName, FoilPlace, Glow, Layer, Stroke } from './design.mjs'
import { FoilBrush } from './FoilBrush'
import { HOLO_MINT } from './flags'
import { SKY, createSky } from './sky.mjs'
import type { SkyName } from './sky.mjs'
import { createPreviewPreset } from './holo-adapter.mjs'
import type { PublicCatalog, PublicCatalogArtwork } from './holo-adapter.mjs'
import { loadLettering, useLettering } from './lettering'
import { eyesOf, listedArtwork } from './looks'
import type { ListedArtwork } from './looks'
import './holo-studio.css'

/** An artwork that can be chosen, with the catalog it is in. */
type Piece = { catalog: PublicCatalog; art: PublicCatalogArtwork }
/** The renderer's card, as far as the Studio needs it (public/holo/kit/cozmc-card.js). */
type Drawn = HTMLElement & { readonly settings: { paused: boolean }; configure(patch: object, seconds?: number): unknown; poseAt(seconds: number, x?: number, y?: number): void }

/* ---------------- the renderer ---------------- */

/** The second layer of sparkles, and the sky, for the next card that is made; the renderer asks for them by itself (addSecondLayer). */
/** Minting a look as an NFT, for who holds the artwork's own: loaded only in a build made for it. */
const HoloMint = HOLO_MINT ? lazy(() => import('./HoloMint').then(m => ({ default: m.HoloMint }))) : null
let nextLayer: Layer | null = null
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
  nebula: <path d="M6.5 19a4.5 4.5 0 0 1-.4-9 6 6 0 0 1 11.6 1.2A4 4 0 0 1 17.5 19z" />, currents: <path d="M2 8q5-5 10 0t10 0M2 16q5-5 10 0t10 0" />,
  starlight: <path d="M12 2q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z" />, aurora: <path d="M3 6q3 3 6 0t6 0 6 0M5 10v8m5-9v12m5-11v9m4-9v6" />,
  stardust: <><circle cx="6" cy="7" r="1.6" /><circle cx="16" cy="5" r="1" /><circle cx="12" cy="13" r="2.2" /><circle cx="19" cy="16" r="1.4" /><circle cx="6" cy="18" r="1" /></>,
  comets: <><circle cx="7" cy="17" r="3.5" /><path d="M10 14.5 21 3M13 17l6-6M7 11l6-6" /></>,
  angle: <path d="M4 20h16M4 20 17 5M11 20a8 8 0 0 0-2-5.6" />, sweep: <><path d="M3 16a9 9 0 1 1 18 0M12 15l5-6M4 19h16" /><circle cx="12" cy="15" r="1.5" /></>,
  brush: <path d="M6 14c-3 0-2 5-4 6 7 2 10-2 8-5-1-1-2-1-4-1Zm2 0L18 3a2 2 0 0 1 3 3L10 16" />,
  pulse: <path d="M2 12h5l3-9 4 18 3-9h5" />, tilt: <path d="m9 2 10 3-4 15-10-3zM2 11q-3 7 19 2m-3-3 4 3-3 4" />,
  reset: <path d="M4 10a8.5 8.5 0 1 1 1.5 7M4 4v6h6" />,
}
const Icon = ({ name }: { name: keyof typeof ICONS }) => <svg className="holo-icon" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>

const EFFECTS: { name: 'foil' | 'sparkle' | 'tilt'; label: string; unit: string }[] = [
  { name: 'foil', label: 'Foil intensity', unit: '%' }, { name: 'sparkle', label: 'Foil sparkle', unit: '%' },
  { name: 'tilt', label: 'Tilt range', unit: '°' },
]
/** The foil's finishes and where it lies, in the Studio's words. */
const FINISHES: Record<FinishName, string> = { galaxy: 'Galaxy', gold: 'Gold', prism: 'Prism', ice: 'Ice' }
const PLACES: Record<FoilPlace, { label: string; about: string }> = {
  auto: { label: 'Auto', about: 'Soft reflections around the edges of the picture.' }, frame: { label: 'Frame', about: 'Only the frame catches the light.' },
  full: { label: 'Full', about: 'Foil covers both the frame and the artwork.' }, painted: { label: 'Painted', about: 'Foil covers the frame and your painted areas.' },
}
const SWEEPS = ['Off', '1 pass / 8 s', '2 passes / 8 s']
/** The Cosmos tab: light that moves over the picture (sky.mjs). Each starts at 0, which is off. */
const COSMOS: { name: SkyName; label: string }[] = [
  { name: 'nebula', label: 'Nebula clouds' }, { name: 'currents', label: 'Energy currents' }, { name: 'starlight', label: 'Starlight' },
  { name: 'aurora', label: 'Aurora' }, { name: 'stardust', label: 'Stardust' }, { name: 'comets', label: 'Comets' },
]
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
type Tab = 'effects' | 'cosmos' | 'glows'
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
  const [tab, setTab] = useState<Tab>('effects')
  const [brush, setBrush] = useState(false)                                            // the foil brush is open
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
    // (a look without a sky or a finish of its own is kept as it was before there were any: leanDesign)
    keep(KEPT + chosen, next && !sameDesign(next, START) ? JSON.stringify(leanDesign(next)) : null)
  }
  /** moving: the card goes on meanwhile (its speed and its tilt can't be seen while it stands). */
  const change = (next: Design | null, moving = false) => {
    const checked = next && readDesign(next)
    if (checked && next!.finish === design.finish) checked.finish = design.finish   // (the same finish stays the same thing: the card isn't told of its strokes again)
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
  const bare = useMemo(() => ({ ...design, glows: [] }), [design.foil, design.sparkle, design.pulse, design.tilt, design.speed, color, power, size, design.finish, ...SKY.map(name => design[name])])
  const onCard = held ? bare : design   // (the same one, however the glows change meanwhile: the card isn't drawn again)
  const eyes = eyesOf(chosen)
  const { finish } = design
  const setFinish = (more: Partial<Finish>, moving = false) => change({ ...design, finish: { ...finish, ...more } }, moving)
  /** What the brush painted goes onto this artwork's look, and shows: Painted with strokes, the frame alone without any; and with
      neither foil nor sparkle there would be nothing to see of it. */
  const applyBrush = (strokes: Stroke[]) => {
    setBrush(false)
    change({ ...design, finish: { ...finish, strokes, place: strokes.length ? 'painted' : finish.place === 'painted' ? 'frame' : finish.place }, ...(strokes.length && !design.foil && !design.sparkle && { foil: CONTROLS.foil.start }) })
  }
  /** Sets something about the eyes' glow; what is set while it is off turns it on, or nothing would be seen of it. */
  const setEyes = (more: Partial<EyeGlow>) => change({ ...design, eyes: { ...design.eyes, ...(!power && { power: EYES_ON }), ...more } })
  const now = useRef({ design: onCard, eyes, look, seed2, paused, stillOnly, held })
  now.current = { design: onCard, eyes, look, seed2, paused, stillOnly, held }
  const maker = {
    before() {
      const sky = createSky(window, now.current.seed2)
      nextLayer = { seed: now.current.seed2, amount: () => secondLayer(now.current.design), stars: () => firstLayer(now.current.design),
        under: (c, o) => sky.see(c, o, skyLevels(now.current.design)),
        // (only a card that moves on the page may show its soft light again for a few pictures; a picture that is taken of it is exact)
        over: (c, o) => sky.draw(c, o, skyLevels(now.current.design), stillAt(now.current.design), c.canvas.isConnected && !(card() as Drawn | null)?.settings.paused),
        destroy: () => sky.destroy() }
    },
    made: (card: HTMLElement) => dress(card as Drawn),
  }
  function dress(card: Drawn) {
    const { design, eyes, look, paused, stillOnly, held } = now.current
    const still = stillOnly || held, lit = comesAndGoes(design)
    // at its brightest moment; with no glow at all it just stops where it is
    card.configure({ ...look, ...cardSettings(design, eyes), paused: paused || still }, still && (stillOnly || lit) ? stillAt(design) : undefined)
  }
  const { host, shown, awaitingCard, problem, card, tryAgain } = useHoloCard(piece?.catalog, chosen, kitLoaded, IMAGE_SIZES, maker)
  const drawn = useRef(onCard)
  useLayoutEffect(() => {   // (before the page is painted: the layer of glows comes and goes with it)
    const it = card() as Drawn | null
    if (it) dress(it)
    // paused between two beats, a glow that is being set couldn't be seen
    if (it && paused && !held && comesAndGoes(onCard) && drawn.current !== onCard) it.poseAt(stillAt(onCard))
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
  const TABS: { id: Tab; label: string; icon: keyof typeof ICONS }[] = [{ id: 'effects', label: 'Effects', icon: 'sliders' }, { id: 'cosmos', label: 'Cosmos', icon: 'nebula' }, { id: 'glows', label: 'Glows', icon: 'target' }]
  const cosmosOn = COSMOS.filter(({ name }) => design[name] > 0).length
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
                {TABS.map(t => <button key={t.id} type="button" role="tab" id={`holo-tab-${t.id}`} aria-selected={t.id === tab} aria-controls="holo-tab-panel" tabIndex={t.id === tab ? 0 : -1} onClick={() => setTab(t.id)}><Icon name={t.icon} />{t.label}{t.id === 'glows' && design.glows.length > 0 && ` (${design.glows.length})`}{t.id === 'cosmos' && cosmosOn > 0 && ` (${cosmosOn})`}</button>)}
              </div>
              <div role="tabpanel" id="holo-tab-panel" aria-labelledby={`holo-tab-${tab}`}>
                <fieldset>
                  <legend className="sr-only">{TABS.find(t => t.id === tab)!.label}</legend>
                  {tab === 'cosmos' && <p className="small holo-studio__about" id="holo-cosmos-help">Light that moves over the picture, like a nebula. Each one starts off: raise it to add it. The picture’s bright parts stay clear.</p>}
                  {tab !== 'glows' ? (
                    <div className="holo-studio__sliders">
                      {/* (the card goes on moving while the sky is set: how it moves is what there is to see) */}
                      {tab === 'cosmos' && COSMOS.map(({ name, label }) => <Slider key={name} icon={name} label={label} value={design[name]} of={CONTROLS[name]} text={design[name] ? `${design[name]}%` : 'Off'} set={n => change({ ...design, [name]: n }, true)} />)}
                      {tab === 'effects' && (
                        <div className="holo-studio__finishes" role="group" aria-label="Foil finish">
                          {FINISH.names.map(name => <button key={name} type="button" data-finish={name} aria-pressed={finish.name === name} onClick={() => setFinish({ name })}><span aria-hidden="true" />{FINISHES[name]}</button>)}
                        </div>
                      )}
                      {tab === 'effects' && EFFECTS.map(({ name, label, unit }) => <Slider key={name} icon={name} label={label} value={design[name]} of={CONTROLS[name]} text={`${design[name]}${unit}`} set={n => change({ ...design, [name]: n }, name === 'tilt')} press={name === 'tilt' ? undefined : press} />)}
                      {tab === 'effects' && (
                        <div className="holo-studio__foil" role="group" aria-labelledby="holo-place">
                          {/* (the card goes on moving while these two are set: the reflection's way and its sweep are what there is to see) */}
                          <Slider icon="angle" label="Reflection angle" value={finish.angle} of={FINISH.angle} text={`${finish.angle}°`} set={n => setFinish({ angle: n }, true)} />
                          <Slider icon="sweep" label="Sweep speed" value={finish.sweep} of={FINISH.sweep} text={SWEEPS[finish.sweep]} set={n => setFinish({ sweep: n }, true)} />
                          <h3 id="holo-place">Foil placement</h3>
                          <div className="holo-studio__places">
                            {FINISH.places.map(place => <button key={place} type="button" aria-pressed={finish.place === place} title={PLACES[place].about}
                              onClick={() => { if (place === 'painted' && !finish.strokes.length) setBrush(true); else setFinish({ place }) }}>{PLACES[place].label}</button>)}
                          </div>
                          <p className="small" role="status">{PLACES[finish.place].about}</p>
                          <button type="button" className="holo-studio__brush" onClick={() => setBrush(true)}><Icon name="brush" />Foil brush{finish.strokes.length > 0 && ` (${finish.strokes.length})`}</button>
                        </div>
                      )}
                      {tab === 'effects' && eyes && (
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
                    </div>
                  ) : <Glows key={chosen} piece={piece} design={design} set={setGlows} press={press} pulse={design.pulse} setPulse={n => change({ ...design, pulse: n })} marks={marks} setMarks={setMarks} undo={undo} canUndo={!!steps.current[chosen]?.length} />}
                  <div className="holo-studio__actions">
                    <button type="button" className="holo-studio__text" aria-disabled={untouched && !canGoBack} onClick={reset}><Icon name="reset" />{canGoBack ? 'Bring my look back' : 'Reset to the starting look'}</button>
                  </div>
                </fieldset>
              </div>
            </section>
          )}
          {HoloMint && piece?.art.sign && <Suspense fallback={null}><HoloMint artworkId={chosen} sign={piece.art.sign} design={design} /></Suspense>}
        </div>
      </div>
      {brush && piece && <FoilBrush key={chosen} picture={{ src: piece.art.image.src, srcSet: [...piece.art.image.smaller, piece.art.image].map(i => `${i.src} ${i.width}w`).join(', '), alt: piece.art.image.alt }}
        strokes={finish.strokes} apply={applyBrush} close={() => setBrush(false)} />}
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
