/* COZMC • Galaxy foil. All distances are in 1000 × 1400 card units. */
;(function () {
  'use strict'

  const TAU = Math.PI * 2
  const pitch = 810
  const colors = ['#82edff', '#73aeff', '#b597ff', '#ff99de', '#ffe59a', '#81ffda', '#dcf5ff']
  const tile = 128
  let textures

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

  // One atlas for the entire binder. The two rows are grains and cut stars.
  function glints() {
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

  // Only the softly varying reflection needs a work surface. All flecks and
  // four-point stars are drawn at the destination's native resolution.
  function reflection(ctx, tex, art, angle, shift, opacity) {
    const work = tex.work
    work.clearRect(0, 0, 400, 560)
    work.save()
    work.scale(.4, .4)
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
    const r = art.size / 2, cx = art.x + r, cy = art.y + r
    const mask = work.createRadialGradient(cx, cy, 0, cx, cy, r * 1.42)
    mask.addColorStop(0, 'rgba(0,0,0,.98)')
    mask.addColorStop(.52, 'rgba(0,0,0,.95)')
    mask.addColorStop(.73, 'rgba(0,0,0,.78)')
    mask.addColorStop(1, 'rgba(0,0,0,.47)')
    work.globalCompositeOperation = 'destination-out'
    work.fillStyle = mask
    work.fillRect(art.x, art.y, art.size, art.size)
    work.restore()
    ctx.globalAlpha = opacity
    ctx.drawImage(work.canvas, 0, 0, 1000, 1400)
  }

  // The specks sit in the foil, so moving the card changes which ones
  // catch the light without displacing the pattern relative to the art.
  function field(seed, art) {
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
      const weight = distance > 1 ? 1 : .7 * distance ** 5
      const size = large ? 66 + rand() * 59 : star ? 14 + rand() ** 2 * 36 : 3 + rand() ** 3 * 12
      const color = Math.floor(rand() * colors.length)
      const phase = rand() * TAU, speed = 1 + Math.floor(rand() * 4)
      if (weight < .08 || (star && distance < .8)) continue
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
    let points, region
    function draw(ctx, { x = 0, y = 0, time = 0, foil = .65, stars = .65, art }) {
      if (foil <= 0 && stars <= 0) return
      if (!textures) textures = { strip: diffraction(), atlas: glints(), work: surface(400, 560) }
      const angle = .52 + .17 * y - .09 * x
      const shift = -350 + x * 490 + y * 340
      const alpha = ctx.globalAlpha
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      const angleGain = .68 + .5 * Math.min(1,Math.hypot(x,y))
      if (foil > 0) reflection(ctx, textures, art, angle, shift % pitch, alpha * foil * angleGain)
      if (stars > 0) {
        if (!points || art.x !== region.x || art.y !== region.y || art.size !== region.size) {
          region = { ...art }
          points = field(seed, art)
        }
        const nx = Math.cos(angle), ny = Math.sin(angle)
        const phase = TAU * (time % 8) / 8
        for (let i = 0; i < points.length; i += 8) {
          const px = points[i], py = points[i + 1], size = points[i + 2]
          const u = ((px - 500) * nx + (py - 700) * ny - shift) / pitch
          const light = .5 + .5 * Math.cos(TAU * u)
          const twinkle = .5 + .5 * Math.cos(phase * points[i + 7] + points[i + 6] + 8 * u)
          const flash = twinkle ** 4
          const strength = (.24 + .83 * light ** 3 + 1.13 * flash) * points[i + 5] * stars
          if (strength < .045) continue
          const side = size * (.74 + .26 * flash)
          ctx.globalAlpha = alpha * Math.min(1, strength)
          ctx.drawImage(textures.atlas, points[i + 3], points[i + 4], tile, tile,
            px - side / 2, py - side / 2, side, side)
        }
      }
      ctx.restore()
    }
    return { draw, destroy() { points = region = null } }
  }
})()
