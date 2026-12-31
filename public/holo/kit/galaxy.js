/* COZMC • Galaxy foil. All distances are in 1000 × 1400 card units. */
;(function () {
  'use strict'

  const TAU = Math.PI * 2
  const pitch = 810
  const colors = ['#82edff', '#73aeff', '#b597ff', '#ff99de', '#ffe59a', '#81ffda', '#dcf5ff']
  const palettes = {
    galaxy: colors,
    gold: ['#ffbf52','#ffedaf','#ffa14f','#ffe69b','#fff8db','#ffdb81','#f7ab4d'],
    ice: ['#a4eaff','#95beff','#d4ffff','#a0ceea','#b5d1ff','#a9efff','#f4f9ff'],
    prism: ['#00fbdc','#54ceff','#8977ff','#fa74ff','#ff9993','#fff783','#67ffbb']
  }
  const tile = 128
  const textures = new Map()

  function surface(w, h) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    return canvas.getContext('2d')
  }

  // Bake a translucent strip once. Offset orders of blue, green and red
  // light form narrow spectral ridges within a broader, curved reflection.
  function diffraction() {
    const w = 704, h = 320
    const ctx = surface(w, h)
    const image = ctx.createImageData(w, h)
    const bell = (d, width) => Math.exp(-((d / width) ** 2))
    for (let j = 0; j < h; j++) {
      const v = 2 * j / (h - 1) - 1
      const bend = 34 * Math.sin(3.6 * v) + 32 * v * v
      for (let i = 0; i < w; i++) {
        const u = (i / w - .5) * pitch
        const d = (u + bend) * (1 + .18 * v)
        const peak = bell(d + 6, 24) * .62 + bell(d + 38, 3) * .31
        const violet = bell(d + 174, 68)
        const cyan = bell(d + 68, 56)
        const gold = bell(d - 57, 48)
        const rose = bell(d - 122, 42)
        const red = peak + .63 * violet + gold + .92 * rose
        const green = peak + cyan + .74 * gold
        const blue = peak + violet + cyan + .55 * rose + .48 * bell(d - 167, 56)
        const power = Math.max(red, green, blue, .001)
        // Fine irregular gaps keep the reflection from becoming a solid band.
        const scatter = Math.sin(i*12.9898 + j*78.233)*43758.5453
        const grain = scatter - Math.floor(scatter)
        const detail = (.63 + .22*grain + .3*grain**9) * (.86 + .08 * Math.sin(.27 * d) + .06 * Math.sin(.83 * d))
        const k = (j * w + i) * 4
        image.data[k] = 255 * red / power
        image.data[k + 1] = 255 * green / power
        image.data[k + 2] = 255 * blue / power
        image.data[k + 3] = 165 * power * detail * Math.min(1, (pitch / 2 - Math.abs(u)) / 90)
      }
    }
    ctx.putImageData(image, 0, 0)
    return ctx.canvas
  }

  // Each finish has its own reflection profile. The start and end are clear
  // so adjacent repetitions of the moving light do not leave a seam.
  function sheen(finish) {
    const strip = surface(pitch, 2)
    const gradient = strip.createLinearGradient(0, 0, pitch, 0)
    const stops = finish === 'gold' ? [
      [0,'#ffc42300'], [.13,'#ff8a1622'], [.27,'#fc9e2138'], [.36,'#ffda5899'],
      [.375,'#ffefa5ca'], [.4,'#ffba3658'], [.444,'#fab61e91'], [.488,'#ffdf75e6'],
      [.5,'#fffcdaff'], [.521,'#ffee98e6'], [.57,'#ffb31882'], [.6,'#ffb31829'],
      [.67,'#ffb63a5b'], [.683,'#fff6beaa'], [.7,'#ffd77574'], [.8,'#ff92051c'], [1,'#f76b1200']
    ] : finish === 'ice' ? [
      [0,'#69a8ff00'], [.15,'#4089d842'], [.22,'#70deff9b'], [.23,'#f6ffffac'],
      [.31,'#4498ff28'], [.41,'#9abff785'], [.48,'#dcfefff1'], [.5,'#fffffffe'],
      [.53,'#d7f6ffd9'], [.553,'#5cb7ff50'], [.66,'#63d9ffa0'], [.686,'#fffefeeb'],
      [.705,'#a6c4ff88'], [.86,'#82abf92b'], [1,'#648be900']
    ] : [
      [0,'#804aff00'], [.11,'#b242ff67'], [.28,'#503dffd9'], [.402,'#05ebf7e8'],
      [.47,'#76ffa4e5'], [.5,'#f4ffe9ff'], [.55,'#ffe139ee'], [.625,'#ff724ddd'],
      [.7,'#fa43f6c9'], [.84,'#5e4cf892'], [1,'#654fff00']
    ]
    for (const [at, color] of stops) gradient.addColorStop(at, color)
    strip.fillStyle = gradient
    strip.fillRect(0, 0, pitch, 2)
    return strip.canvas
  }

  // A fixed engraving under the moving reflection. Cut glass uses a shared
  // triangular mesh. The metal finishes use directional hairline scratches.
  function engraving(finish) {
    const g = surface(1000, 1400)
    const palette = palettes[finish]
    let n = 90302
    const random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296)
    if (finish === 'prism') {
      const vertex = (i, j) => [i * 73 + (j % 2) * 36 + 40 * random(), j * 85 + 64 * random()]
      const triangle = (a, b, c) => {
        g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.closePath()
        g.fillStyle = palette[Math.floor(random() * palette.length)]
        g.globalAlpha = .18 + random() * .6
        g.fill()
        g.globalAlpha = .12 + random() * .35
        g.strokeStyle = '#fff'
        g.stroke()
      }
      let row
      for (let y = -1; y < 18; y++) {
        const next = Array.from({length:19}, (_, i) => vertex(i-2, y))
        if (row) for (let i = 1; i < next.length; i++) {
          const a = y % 2 ? row : next, b = a === row ? next : row
          triangle(a[i-1], a[i], b[i-1]); triangle(a[i], b[i-1], b[i])
        }
        row = next
      }
    } else {
      const ice = finish === 'ice'
      g.translate(500, 700)
      g.rotate(ice ? -.58 : -.08)
      for (let i = 0; i < 11000; i++) {
        g.globalAlpha = .045 + .55 * random() ** 3
        g.fillStyle = ice ? (i % 3 ? '#082354' : '#eaffff') : (i % 3 ? '#301806' : '#fffae3')
        g.fillRect(random() * 2100 - 1200, random() * 1800 - 900, (ice ? 180 : 75) * random() + 8, .5 + random())
      }
    }
    return g.canvas
  }

  // One atlas per finish for the entire binder. The two rows are grains and cut stars.
  function glints(colors) {
    const ctx = surface(colors.length * tile, tile * 2)
    for (let row = 0; row < 2; row++) {
      colors.forEach((color, i) => {
        ctx.save()
        ctx.translate(tile * (i + .5), tile * (row + .5))
        const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 63)
        light.addColorStop(0, '#ffffff')
        light.addColorStop(row ? .055 : .18, color)
        light.addColorStop(row ? .19 : .31, color + (row ? '78' : 'd0'))
        light.addColorStop(.54, color + '29')
        light.addColorStop(1, color + '00')
        ctx.fillStyle = light
        ctx.fillRect(-64, -64, 128, 128)
        if (row) {
          ctx.rotate((i % 3 - 1) * .19)
          for (let ray = 0; ray < 4; ray++) {
            ctx.rotate(TAU / 4)
            ctx.beginPath()
            ctx.moveTo(-9, 0)
            ctx.quadraticCurveTo(-1.8, -6, 0, ray % 2 ? -63 : -47)
            ctx.quadraticCurveTo(1.8, -6, 9, 0)
            ctx.fillStyle = '#fff'
            ctx.fill()
          }
        }
        ctx.restore()
      })
    }
    return ctx.canvas
  }

  function reflection(work, tex, art, angle, shift, coverage) {
    work.save()
    // Keep a little material visible between highlights in painted areas.
    if (coverage === 'brush') {
      work.fillStyle = tex.base
      work.fillRect(art.x, art.y, art.size, art.size)
    }
    work.save()
    work.translate(500, 700)
    work.rotate(angle)
    for (let i = -2; i <= 2; i++) {
      const left = (i - .5) * pitch + shift
      if (left < 865 && left + pitch > -865) {
        work.drawImage(tex.strip, left, -875, pitch, 1750)
      }
    }
    work.restore()
    if (tex.detail) {
      work.globalCompositeOperation = 'source-atop'
      work.globalAlpha = .84
      work.drawImage(tex.detail, 0, 0)
      work.globalAlpha = 1
    }
    if (coverage === 'auto') {
      const r = art.size / 2, cx = art.x + r, cy = art.y + r
      const mask = work.createRadialGradient(cx, cy, 0, cx, cy, r * 1.42)
      mask.addColorStop(0, 'rgba(0,0,0,.98)')
      mask.addColorStop(.52, 'rgba(0,0,0,.95)')
      mask.addColorStop(.73, 'rgba(0,0,0,.78)')
      mask.addColorStop(1, 'rgba(0,0,0,.47)')
      work.globalCompositeOperation = 'destination-out'
      work.fillStyle = mask
      work.fillRect(art.x, art.y, art.size, art.size)
    }
    work.restore()
  }

  // Opaque pixels in this mask remove foil. Build it only on a stroke edit
  // or resize, then apply once to the combined shine and sparkle layer.
  function protection(strokes, size, previous) {
    const p = previous?.size === size ? previous.context : surface(size, size)
    p.setTransform(size, 0, 0, size, 0, 0)
    p.globalCompositeOperation = 'source-over'
    p.fillRect(0, 0, 1, 1)
    p.lineCap = p.lineJoin = 'round'
    for (const stroke of strokes) {
      const {path, erase} = stroke
      p.globalCompositeOperation = erase ? 'source-over' : 'destination-out'
      p.lineWidth = stroke.size / 100
      p.beginPath()
      p.moveTo(path[0], path[1])
      if (path.length === 2) {
        p.arc(path[0], path[1], p.lineWidth / 2, 0, TAU)
        p.fill()
      } else {
        for (let i = 2; i < path.length; i += 2) p.lineTo(path[i], path[i+1])
        p.stroke()
      }
    }
    return {strokes, size, context:p}
  }

  // The specks sit in the foil, so moving the card changes which ones
  // catch the light without displacing the pattern relative to the art.
  function field(seed, art, coverage) {
    let n = 2166136261
    for (const c of String(seed)) n = Math.imul(n ^ c.charCodeAt(0), 16777619)
    const rand = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296)
    const points = new Float32Array(3140 * 8)
    const r = art.size / 2
    let k = 0
    for (let i = 0; i < 3140; i++) {
      let x = rand() * 1000, y = rand() * 1400
      const star = i >= 2160 && i < 2380, large = star && i >= 2368
      if (large) {
        // Distribute the largest flashes along the four edges.
        const edge = i % 4, inset = 20 + 30 * rand()
        const t = .065 + .29 * Math.floor((i - 2368) / 4) + .19 * rand()
        x = edge < 2 ? (edge ? inset : 1000 - inset) : 1000 * t
        y = edge < 2 ? 1400 * t : (edge === 2 ? inset : 1400 - inset)
      }
      const dx = Math.abs(x - art.x - r) / r, dy = Math.abs(y - art.y - r) / r
      const distance = Math.max(dx, dy)
      const weight = distance > 1 ? 1 : coverage === 'brush' ? 1 :
        coverage === 'full' ? .56 : coverage === 'frame' ? 0 : .7 * distance ** 5
      const size = large ? 66 + rand() * 59 : star ? 14 + rand() ** 2 * 36 : 3 + rand() ** 3 * 12
      const color = Math.floor(rand() * colors.length)
      const phase = rand() * TAU, speed = 1 + Math.floor(rand() * 4)
      if (weight < .08 || (star && distance < .8 && coverage === 'auto')) continue
      points[k++] = x
      points[k++] = y
      points[k++] = size
      points[k++] = color * tile
      points[k++] = star ? tile : 0
      points[k++] = weight
      points[k++] = phase
      points[k++] = speed
    }
    return points.subarray(0, k)
  }

  window.CozmcGalaxy = function createGalaxy(seed = 8087) {
    let points, region, work, mask
    function draw(ctx, { x = 0, y = 0, time = 0, foil = .65, stars = .65, art,
      finish = 'galaxy', angle = 30, sweep = 0, coverage = 'auto', strokes = [] }) {
      if (foil <= 0 && stars <= 0) return
      if (!textures.has(finish)) textures.set(finish, {
        strip: finish === 'galaxy' ? diffraction() : sheen(finish),
        detail: finish === 'galaxy' ? null : engraving(finish),
        atlas: glints(palettes[finish]),
        base: { galaxy:'#5da6ff60', gold:'#ffa62372', prism:'#9848ff5b', ice:'#6fcaff58' }[finish]
      })
      const tex = textures.get(finish)
      const tilt = angle * TAU / 360 + .17 * y - .09 * x
      const cycle = (time % 8) / 8
      const shift = -350 + x * 490 + y * 340 + pitch * sweep * cycle
      const width = ctx.canvas.width, height = ctx.canvas.height
      if (!work) work = surface(width, height)
      else if (work.canvas.width !== width || work.canvas.height !== height) {
        work.canvas.width = width
        work.canvas.height = height
      }
      work.setTransform(width / 1000, 0, 0, height / 1400, 0, 0)
      work.clearRect(0, 0, 1000, 1400)
      work.save()
      const angleGain = .68 + .5 * Math.min(1,Math.hypot(x,y))
      if (foil > 0) {
        work.globalAlpha = Math.min(1, foil * angleGain)
        reflection(work, tex, art, tilt, shift % pitch, coverage)
      }
      work.globalCompositeOperation = 'screen'
      if (stars > 0) {
        if (!points || art.x !== region.x || art.y !== region.y || art.size !== region.size || coverage !== region.coverage) {
          region = { ...art, coverage }
          points = field(seed, art, coverage)
        }
        const nx = Math.cos(tilt), ny = Math.sin(tilt)
        const phase = TAU * cycle
        for (let i = 0; i < points.length; i += 8) {
          const px = points[i], py = points[i + 1], size = points[i + 2]
          const u = ((px - 500) * nx + (py - 700) * ny - shift) / pitch
          const light = .5 + .5 * Math.cos(TAU * u)
          const twinkle = .5 + .5 * Math.cos(phase * points[i + 7] + points[i + 6] - TAU * u)
          const flash = twinkle ** 4
          const strength = (.24 + .83 * light ** 3 + 1.13 * flash) * points[i + 5] * stars
          if (strength < .045) continue
          const side = size * (.74 + .26 * flash)
          work.globalAlpha = Math.min(1, strength)
          work.drawImage(tex.atlas, points[i + 3], points[i + 4], tile, tile,
            px - side / 2, py - side / 2, side, side)
        }
      }
      work.globalCompositeOperation = 'destination-out'
      work.globalAlpha = 1
      if (coverage === 'brush' && strokes.length) {
        const size = Math.round(art.size * width / 1000)
        if (mask?.strokes !== strokes || mask.size !== size) mask = protection(strokes, size, mask)
        work.drawImage(mask.context.canvas, art.x, art.y, art.size, art.size)
      } else {
        mask = null
        if (coverage === 'frame' || coverage === 'brush') work.clearRect(art.x, art.y, art.size, art.size)
      }
      // Leave room for the credit under the brightest reflection.
      const quiet = work.createRadialGradient(685, 1288, 35, 685, 1288, 163)
      quiet.addColorStop(0, '#000000d9')
      quiet.addColorStop(.65, '#000000a6')
      quiet.addColorStop(1, '#00000000')
      work.fillStyle = quiet
      work.fillRect(520, 1120, 330, 280)
      work.restore()
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      ctx.drawImage(work.canvas, 0, 0, 1000, 1400)
      ctx.restore()
    }
    return { draw, destroy() {
      if (work) work.canvas.width = 0
      if (mask) mask.context.canvas.width = 0
      points = region = work = mask = null
    } }
  }
})()
