#!/usr/bin/env node
/* Builds the Starprints birthplace search files (public/places/g1/) from GeoNames: every postal code GeoNames has
   (about 1.5 million, around 100 countries) and every town of 500 people or more (about 200,000, every country).
   Not part of the site build: run it by hand when the data needs remaking, then commit the result.

     mkdir geonames && cd geonames
     curl -O https://download.geonames.org/export/zip/allCountries.zip && unzip allCountries.zip && mv allCountries.txt postal.txt
     curl -O https://download.geonames.org/export/dump/cities500.zip && unzip cities500.zip
     curl -O https://download.geonames.org/export/dump/admin1CodesASCII.txt
     curl -O https://download.geonames.org/export/dump/countryInfo.txt
     cd .. && node scripts/build-geonames-places.mjs geonames

   The data: GeoNames (geonames.org), CC BY 4.0: the page credits it next to the search.
   - Towns carry GeoNames' own IANA time zone. A postal code has none, so it takes the time zone of the nearest town
     in the same country (and the same state or province where GeoNames gives both), which is how the clock is set
     on the ground everywhere but right on a time-zone line.
   - Kept only: coordinates on the globe, rounded to 3 decimals (about 110 m: a birth chart changes by far less
     than a second of clock time over that); a time zone this Node's Intl knows;
     the zone's standard offset within 4 hours of the place's solar time (catches a swapped sign or a wrong zone).
   - Postal codes are filed by their first 3 letters or digits (postal/SW1.json holds SW1A, SW1E...), towns by the
     first 3 letters of each word of their name (towns/yor.json holds York and New York; a 2-letter word has its own), so the page loads one
     small file per search. Some countries list only the first part of a code (the UK's SW1A, Canada's K1A); the
     page matches a full code to it.
   Output (all JSON):
     meta.json        { source, version, countries: [[code, name, people]], zones: [...], credit, postalKeys, townKeys }
     postal/<KEY>.json [[code, place, region, country#, lat, lon, zone#], ...]
     towns/<key>.json  [[name, region, country#, lat, lon, zone#, population, geonameid, asciiName?, otherNames?], ...]
                       (otherNames: a big city's names in other languages, joined by |)        */
import { mkdirSync, readFileSync, rmSync, writeFileSync, createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { join, resolve } from 'node:path'

const dir = process.argv[2]
if (!dir) { console.error('usage: node scripts/build-geonames-places.mjs <folder with postal.txt, cities500.txt, admin1CodesASCII.txt, countryInfo.txt>'); process.exit(1) }
const out = resolve(process.env.PLACES_OUT ?? resolve(import.meta.dirname, '../public/places/g1'))
const VERSION = Number(process.env.PLACES_VERSION ?? new Date().toISOString().slice(0, 10).replace(/-/g, ''))

const lines = async function* (file) {
  for await (const line of createInterface({ input: createReadStream(join(dir, file), 'utf8'), crlfDelay: Infinity })) if (line && !line.startsWith('#')) yield line.split('\t')
}
const zoneOk = new Map()
const knownZone = tz => {
  if (!zoneOk.has(tz)) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); zoneOk.set(tz, true) } catch { zoneOk.set(tz, false) } }
  return zoneOk.get(tz)
}
const stdOffset = new Map()
const offsetH = (tz, iso) => {
  const t = Date.parse(iso)
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(t)).map(x => [x.type, Number(x.value)]))
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t) / 3_600_000
}
const sane = (tz, lon) => {
  if (!stdOffset.has(tz)) stdOffset.set(tz, Math.min(offsetH(tz, '2026-01-15T12:00:00Z'), offsetH(tz, '2026-07-15T12:00:00Z')))
  return Math.abs((((stdOffset.get(tz) - lon / 15) % 24) + 36) % 24 - 12) <= 4
}
const r3 = x => Math.round(x * 1e3) / 1e3
const onGlobe = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)
/** Lower case, accents off, punctuation to spaces (the same as the page's fold in celestial/places/places.ts). */
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const codeKey = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

// countries and states
const countryName = new Map()
const countryPeople = new Map()
for await (const c of lines('countryInfo.txt')) if (c[0]?.length === 2) { countryName.set(c[0], c[4]); countryPeople.set(c[0], Number(c[7]) || 0) }
const admin1 = new Map()
for await (const a of lines('admin1CodesASCII.txt')) admin1.set(a[0], a[1])
const countries = [...countryName.keys()].sort()
const countryIx = new Map(countries.map((c, i) => [c, i]))
const zones = [], zoneIx = new Map()
const zone = tz => { if (!zoneIx.has(tz)) { zoneIx.set(tz, zones.length); zones.push(tz) } return zoneIx.get(tz) }

/** Other names a city of 100,000 or more is known by in the Latin alphabet (München, Wien, Bombay), so typing
    them finds it: all of them (GeoNames lists them alphabetically, not by use), none a repeat of its own name. Smaller towns are found by their own name. */
function otherNames(name, ascii, alternates, population) {
  if (population < 100_000 || !alternates) return []
  const own = new Set([fold(name), fold(ascii)])
  const out = []
  for (const a of alternates.split(',')) {
    const f = fold(a)
    if (!f || own.has(f) || !/^[\p{Script=Latin}\s.'’-]+$/u.test(a) || a.length > 40) continue
    own.add(f); out.push(a)
  }
  return out
}

// towns (cities500): also the time zones postal codes are given
const towns = [], dropped = { towns: 0, postal: 0, postalNoZone: 0 }
const grid = new Map()                                     // "CC|lat|lon" (1° cells) → towns, for the nearest town
for await (const c of lines('cities500.txt')) {
  const [id, name, ascii, alternates, latS, lonS, , , cc, , a1, , , , popS, , , tz] = c
  const lat = Number(latS), lon = Number(lonS)
  if (!name || !countryIx.has(cc) || !tz || !knownZone(tz) || !onGlobe(lat, lon) || !sane(tz, lon)) { dropped.towns++; continue }
  const t = { id: Number(id), name, ascii: ascii && ascii !== name ? ascii : '', also: otherNames(name, ascii, alternates, Number(popS) || 0), region: admin1.get(`${cc}.${a1}`) ?? '', cc, a1, lat: r3(lat), lon: r3(lon), tz, pop: Number(popS) || 0 }
  towns.push(t)
  const k = `${cc}|${Math.floor(lat)}|${Math.floor(lon)}`
  if (!grid.has(k)) grid.set(k, [])
  grid.get(k).push(t)
}
const dist2 = (a, lat, lon) => { const dx = (a.lon - lon) * Math.cos(lat * Math.PI / 180), dy = a.lat - lat; return dx * dx + dy * dy }
/** The nearest town in the country (in the same state when `a1` is given and one is within reach). */
function nearestTown(cc, lat, lon, a1) {
  let best = null, bestSame = null
  for (let ring = 0; ring <= 6; ring++) {
    for (let y = Math.floor(lat) - ring; y <= Math.floor(lat) + ring; y++) {
      for (let x = Math.floor(lon) - ring; x <= Math.floor(lon) + ring; x++) {
        if (Math.max(Math.abs(y - Math.floor(lat)), Math.abs(x - Math.floor(lon))) !== ring) continue
        for (const t of grid.get(`${cc}|${y}|${((x + 180) % 360 + 360) % 360 - 180}`) ?? []) {
          const d = dist2(t, lat, lon)
          if (!best || d < best.d) best = { t, d }
          if (a1 && t.a1 === a1 && (!bestSame || d < bestSame.d)) bestSame = { t, d }
        }
      }
    }
    if (best && ring >= 1) break                            // one ring past the first find: nothing nearer is left out
  }
  return (bestSame && best && bestSame.d <= best.d * 4 ? bestSame : best)?.t ?? null
}

// postal codes
const postal = []
const seenPostal = new Set()
for await (const p of lines('postal.txt')) {
  const [cc, code, place, region, a1, , , , , latS, lonS] = p
  const lat = Number(latS), lon = Number(lonS)
  if (!code || !place || !countryIx.has(cc) || !onGlobe(lat, lon) || !codeKey(code)) { dropped.postal++; continue }
  const near = nearestTown(cc, lat, lon, a1)
  if (!near || !sane(near.tz, lon)) { dropped.postalNoZone++; continue }
  const k = `${cc}|${code}|${place}`
  if (seenPostal.has(k)) continue
  seenPostal.add(k)
  postal.push([code.trim(), place.trim(), (region ?? '').trim(), countryIx.get(cc), r3(lat), r3(lon), zone(near.tz)])
}

// the files
rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'postal'), { recursive: true }); mkdirSync(join(out, 'towns'), { recursive: true })
const shards = (rows, keysOf) => {
  const m = new Map()
  for (const r of rows) for (const k of keysOf(r)) { if (!m.has(k)) m.set(k, []); m.get(k).push(r) }
  return m
}
const postalShards = shards(postal, r => [codeKey(r[0]).slice(0, 3)])
for (const [k, rows] of postalShards) writeFileSync(join(out, 'postal', `${k}.json`), JSON.stringify(rows.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))))
towns.sort((a, b) => b.pop - a.pop)
const townRows = towns.map(t => { const row = [t.name, t.region, countryIx.get(t.cc), t.lat, t.lon, zone(t.tz), t.pop, t.id]; if (t.ascii || t.also.length) row.push(t.ascii); if (t.also.length) row.push(t.also.join('|')); return row })
const townShards = shards(townRows, r => new Set(`${fold(r[0])} ${r[8] ? fold(r[8]) : ''} ${r[9] ? fold(r[9]) : ''}`.split(' ').filter(Boolean).map(w => w.slice(0, 3))))
for (const [k, rows] of townShards) writeFileSync(join(out, 'towns', `${k}.json`), JSON.stringify(rows))
writeFileSync(join(out, 'meta.json'), JSON.stringify({
  source: `GeoNames ${VERSION} (geonames.org, CC BY 4.0)`, version: VERSION, credit: 'Places: GeoNames (CC BY 4.0).',
  countries: countries.map(c => [c, countryName.get(c), countryPeople.get(c)]), zones,
  postalKeys: [...postalShards.keys()].sort(), townKeys: [...townShards.keys()].sort(),
}))
console.log(`towns ${towns.length} (${townShards.size} files), postal codes ${postal.length} (${postalShards.size} files), zones ${zones.length}`)
console.log(`dropped: ${dropped.towns} towns, ${dropped.postal} postal codes without a place, ${dropped.postalNoZone} without a town near enough for a time zone`)
