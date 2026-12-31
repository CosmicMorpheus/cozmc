/* COZMC Galaxy • v1.3 • load galaxy.js and nebula.js before this classic script */
(() => {
  'use strict'
  if (customElements.get('cozmc-card')) return
  const base = new URL('.', document.currentScript?.src || document.baseURI)
  const asset = name => window.COZMC_ASSETS?.[name] || new URL('assets/' + name, base).href
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  const defaults = Object.freeze({
    character: 'RYZE', collection: 'COZMC', artist: 'BEX', signature: '', art: '',
    foil: 72, stars: 68, pulse: 58, tilt: 12, nebula: 0, seed: 8087, paused: false,
    finish: 'galaxy', angle: 30, sweep: 1, coverage: 'auto', strokes: Object.freeze([]),
    twinkle: 78, energy: 70, flow: 50, speed: 2, skyMode: 'behind', aurora: 0, stardust: 0, comets: 0
  })
  const limits = { foil: 100, stars: 100, pulse: 100, angle: 180, sweep: 2, tilt: 18, nebula: 100,
    twinkle: 100, energy: 100, flow: 100, seed: 4294967295, speed: 8, aurora: 100, stardust: 100, comets: 100 }
  // v1.3's choices (foil finish, where the foil goes, and whether the sky is behind or over the art)
  const modes = {
    finish: ['galaxy','gold','prism','ice'],
    coverage: ['auto','frame','full','brush'],
    skyMode: ['behind','over']
  }
  // v1.3's foil brush: keep a stable reference for the renderer and never share mutable arrays with callers.
  function copyStrokes(strokes) {
    if (!Array.isArray(strokes) || strokes.length > 200) throw Error('Use up to 200 foil strokes.')
    let remaining = 40000
    return strokes.map(stroke => {
      const {erase,size,path} = stroke || {}
      if (typeof erase !== 'boolean' || !Number.isFinite(size) || size < 1 || size > 40 ||
          !Array.isArray(path) || path.length < 2 || path.length % 2 || path.length > remaining ||
          !path.every(v=>Number.isFinite(v) && v>=0 && v<=1)) throw Error('Invalid foil brush data.')
      remaining -= path.length
      return {erase,size,path:path.slice()}
    })
  }
  const portrait = Object.freeze({ x: 59, y: 228, size: 882 })
  const points8087 = [
    [768,542,'#149aff',82], [939,610,'#149aff',63],
    [919,444,'#80ff32',108], [935,340,'#7dff23',58],
    [700,372,'#80ff32',56], [665,691,'#62ff2b',55], [799,830,'#83ff39',52]
  ].map(([x,y,color,r]) => ({x:x/1439, y:y/1440, color, radius:r/1440}))
  const checkPoints = points => {
    if (!Array.isArray(points) || points.length > 32) throw Error('Use up to 32 glow points.')
    return points.map(({x, y, color, radius}) => {
      if (![x,y,radius].every(Number.isFinite) || x<0 || x>1 || y<0 || y>1 ||
          radius < .005 || radius > .25 || !/^#[0-9a-f]{6}$/i.test(color)) throw Error('Invalid glow point.')
      return {x,y,color,radius}
    })
  }
  /* The artwork's eyes, which glow with the pulse: { at, color, size, power }. at has one [x, y, a, b, turn] for each eye, its
     middle, its two half axes (all in parts of the picture's longer side, from its top left) and how it is turned; size and
     power are percentages. null: the eyes stay as they are painted. */
  const checkEyes = eyes => {
    if (eyes === null || eyes === undefined) return null
    const {at, color, size, power} = eyes
    if (!Array.isArray(at) || at.length > 8 || !at.every(e => Array.isArray(e) && e.length === 5 && e.every(Number.isFinite) &&
        e[0]>=0 && e[0]<=1 && e[1]>=0 && e[1]<=1 && e[2]>0 && e[2]<=.2 && e[3]>0 && e[3]<=.2) || !/^#[0-9a-f]{6}$/i.test(color) ||
        !(size>=0 && size<=200) || !(power>=0 && power<=100)) throw Error('Invalid eyes.')
    return {at: at.map(e => [...e]), color, size, power}
  }
  const clean = patch => {
    const settings = {}
    for (const [key,value] of Object.entries(patch)) {
      if (key === 'points') settings.points = checkPoints(value)
      else if (key === 'eyes') settings.eyes = checkEyes(value)
      else if (key === 'strokes') settings.strokes = copyStrokes(value)
      else if (Object.hasOwn(modes,key)) {
        if (!modes[key].includes(value)) throw Error('Invalid '+key)
        settings[key] = value
      }
      else if (Object.hasOwn(limits, key)) {
        if (!Number.isFinite(+value)) throw Error('Invalid ' + key)
        settings[key] = clamp(Math.round(+value), key === 'speed' ? 1 : 0, limits[key])
      } else if (key === 'paused') settings.paused = !!value
      else if (key === 'art' || key === 'signature') settings[key] = String(value || '')
      else if (Object.hasOwn(defaults,key)) settings[key] = String(value ?? '').trim().slice(0,48)
    }
    return settings
  }
  const load = async src => {
    const img = new Image()
    if (/^https?:/.test(new URL(src, document.baseURI).protocol)) img.crossOrigin = 'anonymous'
    img.src = src
    await img.decode()
    return img
  }
  let frame, logo, sample, sky
  const gold = (c,y,h) => {
    const g = c.createLinearGradient(0,y,0,y+h)
    ;['#f9df9c','#fffae1','#eab962','#fff3d1','#c8924b'].forEach((s,i)=>g.addColorStop(i/4,s))
    return g
  }
  const label = (c, text, x, y, size, width, spacing, fill, face='Georgia, "Times New Roman", serif') => {
    c.save()
    c.fillStyle = fill
    c.textAlign = 'center'
    c.textBaseline = 'alphabetic'
    c.font = '500 ' + size + 'px ' + face
    if ('letterSpacing' in c) c.letterSpacing = spacing + 'px'
    const w = Math.min(width, c.measureText(text).width)
    c.fillText(text,x + spacing/2,y,width)
    c.restore()
    return w
  }
  // Paint the supplied trim in sections so the complete, uncropped portrait fits.
  // The type, credit and medallion are outside the art rectangle.
  function paintBase(c, cfg, images) {
    const {frame, logo, art, signature} = images
    const cut = (...rect) => c.drawImage(frame,...rect)
    c.fillStyle = '#050710'
    c.fillRect(0,0,1000,1400)
    cut(49,56,961,290,0,0,1000,229)
    cut(49,346,961,819,0,228,1000,882)
    cut(49,1165,961,259,0,1109,1000,291)
    // Soft black inlay under the original puzzle wordmark.
    c.save()
    c.translate(500,130)
    c.scale(1,.31)
    const inset = c.createRadialGradient(0,0,0,0,0,405)
    inset.addColorStop(0,'#070910')
    inset.addColorStop(.85,'#06080e')
    inset.addColorStop(1,'#05081100')
    c.fillStyle=inset
    c.fillRect(-410,-410,820,820)
    c.restore()
    c.drawImage(logo,211,48,578,578*logo.height/logo.width)
    // Obscure the old serial and create a dedicated plaque for the name.
    c.save()
    c.beginPath()
    c.moveTo(57,1120); c.lineTo(943,1120); c.lineTo(825,1333)
    c.lineTo(640,1365); c.lineTo(360,1365); c.lineTo(175,1333); c.closePath()
    const plaque = c.createLinearGradient(0,1119,0,1364)
    plaque.addColorStop(0,'#10151e'); plaque.addColorStop(.36,'#050910')
    plaque.addColorStop(1,'#0d121a')
    c.fillStyle=plaque; c.fill()
    c.strokeStyle='#b59b65'; c.lineWidth=1.8; c.stroke()
    c.restore()
    const titleWidth = label(c,cfg.character.toUpperCase(),500,1214,92,674,11,gold(c,1140,83))
    for (const sign of [-1,1]) {
      c.save()
      c.translate(500,1179); c.scale(sign,1)
      const k = titleWidth / 2 + 34
      if (k < 335) {
        const g = c.createLinearGradient(k,0,368,0)
        g.addColorStop(0,'#ffe3a5'); g.addColorStop(1,'#bb8a3444')
        c.fillStyle=g; c.fillRect(k,-1,368-k,2)
        c.beginPath(); c.moveTo(k-6,0); c.lineTo(k,-9); c.lineTo(k+6,0); c.lineTo(k,9); c.fill()
      }
      c.restore()
    }
    c.save()
    c.beginPath(); c.arc(500,1295,57,0,2*Math.PI); c.clip()
    cut(450,1174,160,160,438,1233,124,124)
    c.restore()
    c.beginPath(); c.arc(500,1295,57,0,2*Math.PI)
    c.strokeStyle=gold(c,1238,114); c.lineWidth=2; c.stroke()
    label(c,cfg.collection.toUpperCase(),315,1303,32,211,4,'#f3e4c5')
    if (signature) {
      // Fit tall marks between the name baseline and the lower gold rule.
      const scale = Math.min(202/signature.width,106/signature.height)
      const w=signature.width*scale, h=signature.height*scale
      c.drawImage(signature,685-w/2,Math.min(1293-h/2,1339-h),w,h)
    } else if (cfg.artist) {
      label(c,'ART BY',685,1277,20,168,4,'#eee1ce','Arial, sans-serif')
      label(c,cfg.artist,685,1319,39,200,4,'#fff2d8')
    }
    const {x,y,size}=portrait
    // Cache the whole foreground including the portrait's original transparency.
    c.clearRect(x,y,size,size)
    const scale=Math.min(size/art.width,size/art.height)
    const w=art.width*scale,h=art.height*scale
    c.drawImage(art,x+(size-w)/2,y+(size-h)/2,w,h)
    c.strokeStyle='#f8dda5'; c.lineWidth=2
    c.strokeRect(x-1,y-1,size+2,size+2)
    c.strokeStyle='#fff3c1bb'; c.lineWidth=2
    c.beginPath(); c.roundRect(3,3,994,1394,49); c.stroke()
  }
  function glow(c,x,y,r,color,power) {
    const g=c.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,color); g.addColorStop(.24,color+'bc')
    g.addColorStop(.55,color+'48'); g.addColorStop(1,color+'00')
    c.fillStyle=g; c.globalAlpha=power; c.fillRect(x-r,y-r,r*2,r*2)
  }
  /* The eyes' light, inside the clip of the portrait. They keep the chosen color the whole time (as far as it differs from the
     painted blue). With the beat they dim a little and then blaze up: a bright middle in the shape of each eye, and a soft
     light around it. */
  const rgb = color => [1,3,5].map(i => parseInt(color.slice(i,i+2),16))
  const painted = rgb('#149aff')
  function lightEyes(c,{at,color,size,power},left,top,side,beat) {
    const k=rgb(color), ink=(a,white=0)=>'rgba('+k.map(v=>Math.round(v+(255-v)*white)).join()+','+a+')'
    const other=clamp(Math.hypot(...k.map((v,i)=>v-painted[i]))/115,0,1), s=size/100
    const spot=([x,y,a,b,turn],rx,ry,stops)=>{
      c.save()
      c.translate(left+x*side,top+y*side); c.rotate(turn); c.scale(a*side*rx,b*side*ry)
      const g=c.createRadialGradient(0,0,0,0,0,1)
      for (const [o,ink] of stops) g.addColorStop(o,ink)
      c.fillStyle=g; c.fillRect(-1,-1,2,2)
      c.restore()
    }
    for (const eye of at) {
      const mean=(eye[2]+eye[3])/2, round=[eye[0],eye[1],eye[2]*.55+mean*.45,eye[3]*.45+mean*.55,eye[4]]
      if (other) {
        c.globalCompositeOperation='color'; c.globalAlpha=other*clamp(power/25,0,1)
        spot(eye,2.15,2.5,[[0,ink(1)],[.5,ink(.96)],[.75,ink(.6)],[1,ink(0)]])
      }
      c.globalCompositeOperation='multiply'; c.globalAlpha=(1-beat)*power/100*.55
      spot(eye,1.9,2.1,[[0,'#101018ff'],[.5,'#101018e0'],[1,'#10101800']])
      c.globalCompositeOperation='screen'; c.globalAlpha=beat*power/100
      spot(round,5.4*s,6*s,[[0,ink(.95)],[.15,ink(.72)],[.36,ink(.34)],[.65,ink(.1)],[1,ink(0)]])
      spot(eye,1+.75*s,1.15+.85*s,[[0,ink(1,.92)],[.32,ink(1,.7)],[.62,ink(.75,.15)],[1,ink(0)]])
    }
  }
  function cacheForeground(canvas,cfg,images,exporting=false) {
    const c=canvas.getContext('2d',{willReadFrequently:exporting})
    c.setTransform(canvas.width/1000,0,0,canvas.height/1400,0,0)
    c.imageSmoothingQuality='high'
    paintBase(c,cfg,images)
  }
  function render(c, cfg, images, galaxy, pos, time, backing, flowTime) {
    c.save()
    c.setTransform(c.canvas.width/1000,0,0,c.canvas.height/1400,0,0)
    c.imageSmoothingQuality='high'
    c.clearRect(0,0,1000,1400)
    c.beginPath(); c.roundRect(0,0,1000,1400,51); c.clip()
    const {x,y,size}=portrait
    c.fillStyle='#05070d'; c.fillRect(x,y,size,size)
    // Cut-outs use a true background. The optional overlay works with opaque gallery art (v1.3).
    const overlay=cfg.skyMode==='over'
    if (overlay) c.drawImage(backing,0,0,1000,1400)
    if ((cfg.nebula && images.sky) || cfg.aurora || cfg.stardust || cfg.comets) {
      c.save()
      c.beginPath(); c.rect(x,y,size,size); c.clip()
      if (overlay) c.globalCompositeOperation='screen'
      if (cfg.nebula && images.sky) {
        const sky=images.sky, side=Math.min(sky.width,sky.height)
        c.globalAlpha=cfg.nebula/100 * (overlay ? .42 : 1)
        c.drawImage(sky,(sky.width-side)/2,(sky.height-side)/2,side,side,x,y,size,size)
        c.globalAlpha=1
      }
      window.CozmcSky(c,portrait,cfg,time,flowTime,pos)
      c.restore()
    }
    // Otherwise the character goes on last, so sky light cannot spill onto the artwork.
    if (!overlay) c.drawImage(backing,0,0,1000,1400)
    if (cfg.foil || cfg.stars) galaxy.draw(c, {
      x:pos.x, y:pos.y, time, foil:cfg.foil/100, stars:cfg.stars/100, art:portrait,
      angle:cfg.angle, sweep:cfg.sweep, finish:cfg.finish, coverage:cfg.coverage, strokes:cfg.strokes
    })
    const lit=cfg.eyes && cfg.eyes.size>0 && cfg.eyes.power>0
    if (cfg.pulse || lit) {
      c.save()
      c.globalCompositeOperation='screen'
      const wave=.5-.5*Math.cos(time*Math.PI/4*cfg.speed), breath=wave**2*cfg.pulse/100   // (speed: beats in 8 seconds)
      glow(c,500,1295,79,'#99ff38',Math.max(breath,lit?wave**2*cfg.eyes.power/100:0)*.5)
      const {x,y,size} = portrait
      c.beginPath(); c.rect(x,y,size,size); c.clip()
      const w=images.art.width, h=images.art.height, s=size/Math.max(w,h)
      for (const p of cfg.points) {
        glow(c,x+size/2+(p.x-.5)*w*s,y+size/2+(p.y-.5)*h*s,p.radius*size,p.color,breath*.94)
      }
      if (lit) lightEyes(c,cfg.eyes,x+(size-w*s)/2,y+(size-h*s)/2,size,wave**1.4)
      c.restore()
    }
    c.restore()
  }

  class CozmcCard extends HTMLElement {
    static defaults = defaults
    static get samplePoints() { return checkPoints(points8087) }
    static get observedAttributes() { return Object.keys(defaults).filter(k=>k!=='strokes') }
    constructor() {
      super()
      this._cfg={...defaults,points:CozmcCard.samplePoints,eyes:null}
      this._pos={x:0,y:0}
      this._aim={x:0,y:0}
      this._time=0
      this._flowTime=0
      this._drawn=this._took=this._before=0
      this._ticket=0
      this._reduced=matchMedia('(prefers-reduced-motion: reduce)')
      this.attachShadow({mode:'open'}).innerHTML = `
        <style>
          :host{display:block;width:100%;aspect-ratio:5/7;perspective:1450px;outline-offset:7px;
            border-radius:5%/3.57%;user-select:none;-webkit-user-select:none;touch-action:var(--card-touch,pan-y pinch-zoom)}
          canvas{display:block;width:100%;height:100%;border-radius:inherit;pointer-events:none;
            box-shadow:0 2px 1px #f8dfb0a6,0 4px 0 #564937,0 16px 42px #0009,0 32px 74px #0006}
          :host(:focus-visible){outline:2px solid #98f6dc}
          :host([data-error]) canvas{display:none}
          span{display:none}
          :host([data-error]) span{display:block;padding:1em;color:#fff;background:#1c1927}
        </style><canvas aria-hidden="true"></canvas><span>Card artwork unavailable</span>`
      this._canvas=this.shadowRoot.querySelector('canvas')
      this._back=document.createElement('canvas')
      this._ctx=this._canvas.getContext('2d',{alpha:true})
    }
    get points() { return checkPoints(this._cfg.points) }
    set points(value) { this.configure({points:value}) }
    get strokes() { return copyStrokes(this._cfg.strokes) }
    set strokes(value) { this.configure({strokes:value}) }
    get settings() { return {...this._cfg,points:this.points,strokes:this.strokes} }
    get ready() { return this._ready || Promise.resolve() }
    attributeChangedCallback(k,old,v) {
      if (old!==v) this.configure({[k]:k==='paused'?v!==null:v??defaults[k]})
    }
    /** seconds: the moment a paused card shows. */
    configure(patch, seconds) {
      const config=clean(patch)
      const changed=k=>k in config && config[k]!==this._cfg[k]
      const refresh=changed('art') || changed('signature') ||
        (changed('nebula') && config.nebula>0 && !this._cfg.nebula && !this._images?.sky)
      if (changed('art') && !config.points) config.points=config.art?[]:CozmcCard.samplePoints
      // painted foil belongs to one picture: a new picture starts without strokes (v1.3)
      if (changed('art') && !config.strokes) {
        config.strokes=[]
        if (!config.coverage && this._cfg.coverage==='brush') config.coverage='auto'
      }
      const seedChanged=changed('seed')
      const rebuild=['character','artist','collection'].some(changed)
      Object.assign(this._cfg,config)
      if (!this._connected) return this
      if (seedChanged) this._resetGalaxy()
      if (this._cfg.paused || !this._cfg.tilt) this._resetPose()
      if (this._cfg.paused && seconds!==undefined) { this._stop(); this._time=seconds%8; this._flowTime=(seconds*this._cfg.flow/50)%8 }
      this._describe()
      if (refresh) this._load()
      else {
        if (rebuild && this._images) this._cache()
        // While it moves, the next picture shows the change: several changes at once are one picture, not one each.
        if (this._raf && !this._cfg.paused && !this._reduced.matches) this._fresh=true
        else this._paint()
      }
      return this
    }
    _describe() {
      const {character,collection,artist}=this._cfg
      this.setAttribute('aria-label',[collection,character,artist && 'art by '+artist,'Holographic card. Arrow keys tilt. Escape centers.'].filter(Boolean).join('. '))
    }
    connectedCallback() {
      if (this._connected) return
      this._connected=true
      if (!this.hasAttribute('tabindex')) this.tabIndex=0
      this.setAttribute('role','img')
      this._describe()
      this._visible=true
      this._resetGalaxy()
      this._load()
      this._events=new AbortController()
      const on=(target,type,fn)=>target.addEventListener(type,fn,{signal:this._events.signal})
      const move=e=>{
        if (!e.isPrimary || this._cfg.paused || this._reduced.matches || !this._cfg.tilt) return
        const b=this.getBoundingClientRect()
        this._aim={x:clamp((e.clientX-b.left)/b.width*2-1,-1,1),y:clamp((e.clientY-b.top)/b.height*2-1,-1,1)}
        this._wake()
      }
      const center=()=>{this._aim={x:0,y:0};this._wake()}
      on(this,'pointerdown',e=>{if(e.pointerType!=='mouse' && e.isPrimary && this.hasPointerCapture(e.pointerId)===false && e.buttons) {
        try { this.setPointerCapture(e.pointerId) } catch {}
      } move(e)})
      on(this,'pointermove',move)
      on(this,'pointerup',e=>{if (e.pointerType!=='mouse') center()})
      for (const key of ['blur','pointercancel','pointerleave','lostpointercapture']) on(this,key,center)
      on(this,'keydown',e=>{
        const key={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1],Escape:[0,0]}[e.key]
        if (!key || this._cfg.paused || this._reduced.matches || !this._cfg.tilt) return
        e.preventDefault()
        this._aim={x:key[0]*.8,y:key[1]*.8}; this._wake()
      })
      on(this._reduced,'change',()=>{this._resetPose();this._paint()})
      on(document,'visibilitychange',()=>this._visibility())
      this._resizeObserver=new ResizeObserver(()=>this._resize())
      this._resizeObserver.observe(this)
      this._observer=new IntersectionObserver(([entry])=>{
        this._visible=entry.isIntersecting
        this._visibility()
      })
      this._observer.observe(this)
    }
    disconnectedCallback() {
      this._connected=false
      this._ticket++
      this._events.abort()
      this._observer.disconnect()
      this._resizeObserver.disconnect()
      this._stop()
      this._galaxy?.destroy()
      this._galaxy=this._images=null
      this._canvas.width=this._back.width=0
      this._resetPose()
    }
    _resetGalaxy() {
      this._galaxy?.destroy()
      this._galaxy=window.CozmcGalaxy(this._cfg.seed)
    }
    _load() {
      const ticket=++this._ticket
      const {art,signature}=this._cfg
      this.removeAttribute('data-error')
      this._images=null
      this._stop()
      this._ready=Promise.all([
        frame??=load(asset('cozmc-holographic-card.png')).catch(error=>{frame=null;throw error}),
        logo??=load(asset('cozmc-logo-seamed.png')).catch(error=>{logo=null;throw error}),
        art?load(art):(sample??=load(asset('8087.jpg')).catch(error=>{sample=null;throw error})),
        signature?load(signature):null,
        this._cfg.nebula ? (sky??=load(asset('nebula.webp')).catch(error=>{sky=null;throw error})) : null
      ]).then(([frame,logo,art,signature,sky])=>{
        if (ticket!==this._ticket) return
        this._images={frame,logo,art,signature,sky}
        this._resize(true)
        this.dispatchEvent(new Event('cardready'))
      })
      this._ready.catch(error=>{
        if(ticket!==this._ticket) return
        this.setAttribute('data-error','')
        this.dispatchEvent(new CustomEvent('carderror',{detail:error}))
      })
    }
    _resize(force=false) {
      if (!this._images || !this.clientWidth) return
      const w=Math.min(2160,5*Math.ceil(this.clientWidth*Math.max(1.5,devicePixelRatio)/5))
      if (!force && this._canvas.width===w) return
      this._canvas.width=this._back.width=w
      this._canvas.height=this._back.height=w*7/5
      this._cache()
      this._paint()
    }
    _cache() {
      cacheForeground(this._back,this._cfg,this._images)
    }
    _resetPose() {
      this._aim={x:0,y:0}; this._pos={x:0,y:0}
      this._canvas.style.transform='none'
    }
    _visibility() {
      if (!this._visible || document.hidden) { this._stop(); this._resetPose() }
      else this._paint()
    }
    _stop() {
      cancelAnimationFrame(this._raf)
      this._raf=0; this._last=0
      this._drawn=this._took=this._before=0; this._fresh=false
    }
    _wake() {
      if (this._connected && this._images && !this._raf && !document.hidden && this._visible &&
          !this._cfg.paused && !this._reduced.matches) this._raf=requestAnimationFrame(this._tick)
    }
    _tick=now=>{
      this._raf=0
      if (!this._images || this._cfg.paused || this._reduced.matches) return
      // How long the device took for the last two pictures: until the page had its next turn. Where that is long, each is
      // followed by a rest of the same length, so that the page keeps half of its time for taps and scrolling.
      if (this._drawn) { this._before=this._took; this._took=now-this._drawn; this._drawn=0 }
      const long=Math.min(this._before,this._took,400), slow=long>40
      if (slow && now-this._last<2*long) {this._wake();return}
      const dt=this._last?Math.min((now-this._last)/1000,slow?.8:.065):.016
      const moving=Math.abs(this._aim.x-this._pos.x)+Math.abs(this._aim.y-this._pos.y)>.0005
      if (!moving && !this._fresh && dt<.032 && this._last) {this._wake();return}
      this._fresh=false
      this._last=now; this._time=(this._time+dt)%8
      // Keep a separate clock so dragging Flow speed never jumps to a new position.
      this._flowTime=(this._flowTime+dt*this._cfg.flow/50)%8
      const f=1-Math.exp(-dt*15)
      for(const k of ['x','y']) this._pos[k]=moving?this._pos[k]+(this._aim[k]-this._pos[k])*f:this._aim[k]
      const {stars,pulse,foil,sweep,nebula,twinkle,energy,flow,eyes,aurora,comets,stardust}=this._cfg
      this._paint(moving || stars>0 || pulse>0 || eyes?.power>0 || (foil>0 && sweep>0) || aurora>0 || comets>0 || stardust>0 ||
        (nebula>0 && (twinkle>0 || (energy>0 && flow>0))))
      this._drawn=now
    }
    _paint(animate=true) {
      if (!this._images || !this._canvas.width || !this._visible || document.hidden) return
      const {x,y}=this._pos,t=this._cfg.tilt
      this._canvas.style.transform=(x||y)?'rotateX('+(-y*t*.82)+'deg) rotateY('+(x*t)+'deg)':'none'
      render(this._ctx,this._cfg,this._images,this._galaxy,this._pos,this._time,this._back,this._flowTime)
      if (animate) this._wake()
    }
    /** Deterministic still for a turntable preview. Resume with configure({paused:false}). */
    poseAt(seconds,x=0,y=0) {
      if (![seconds,x,y].every(Number.isFinite)) throw Error('Invalid pose.')
      this._cfg.paused=true
      this._stop()
      this._time=seconds%8
      this._flowTime=(seconds*this._cfg.flow/50)%8
      this._pos={x:clamp(x,-1,1),y:clamp(y,-1,1)}
      this._aim={x:0,y:0}
      this._paint(false)
    }
    /** Render a flat, transparent-corner PNG from source assets, independent of display size. */
    async toPNG(width=2160, time) {
      await this.ready
      if (!this._images) throw Error('Wait for the artwork to load.')
      const flowTime=time===undefined?this._flowTime:(time*this._cfg.flow/50)%8
      if(time===undefined) time=this._time
      if (!Number.isInteger(width) || width<100 || width>4320 || !Number.isFinite(time)) throw Error('Invalid export size or time.')
      const canvas=document.createElement('canvas')
      canvas.width=width; canvas.height=Math.round(width*1.4)
      const layer=document.createElement('canvas')
      layer.width=canvas.width; layer.height=canvas.height
      // Use a readback canvas for reproducible PNG pixels at any display scale.
      cacheForeground(layer,this._cfg,this._images,true)
      render(canvas.getContext('2d',{willReadFrequently:true}),this._cfg,this._images,this._galaxy,{x:0,y:0},time%8,layer,flowTime)
      layer.width=0
      return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Could not encode PNG.'))))
    }
  }
  customElements.define('cozmc-card',CozmcCard)
})()
