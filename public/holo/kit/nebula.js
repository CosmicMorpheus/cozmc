/* COZMC • Animated sky. Coordinates refer to the original 900 × 870 nebula. */
;(() => {
  'use strict'
  const tau=Math.PI*2
  const {sin,cos}=Math
  let atlas, paths, stars

  // The main knots follow the luminous ridges of the supplied image.
  // Extra filaments run in the opposite direction along their outer edges.
  const ridges=[
    ['green',1,0.6, [182,-14,178,42,161,92,112,141,84,201,68,258,87,321,74,380,40,438,60,512,59,573,75,605,115,615,168,597,205,664,235,685,254,749,311,779,354,798,387,880]],
    ['blue',-1,1.8, [223,-16,211,45,196,80,161,111,130,155,101,223,75,260,111,323,91,403,65,441,112,532,113,578,180,596,220,644,256,705,297,724,356,758,429,792,481,868]],
    ['blue',1,0.1, [26,114,86,133,130,154,202,178,250,210,317,241,356,268,436,297,518,354,614,392,680,371,743,405,816,505]],
    ['green',-1,3.6, [566,68,619,94,650,117,666,153,689,193,723,199,760,180,790,172,809,210,837,240,888,289,918,319]],
    ['blue',1,2.7, [540,37,600,83,625,124,646,183,677,217,723,220,775,196,835,242,871,280,895,331,889,402,852,461,815,513,786,554,731,575,651,584,601,605,540,550]],
    ['green',1,1.3, [829,-12,828,26,858,57,874,97,904,114]],
    ['blue',-1,4, [807,-14,809,30,839,55,854,86,868,138,912,168]],
    ['green',1,4.8, [226,164,265,225,247,298,262,382,299,420,382,410,416,451,428,504,488,512,509,554,580,575,625,612,704,589,746,617,802,580,852,520,882,469,899,415]],
    ['green',-1,1.2, [685,581,712,619,744,673,735,727,774,791,794,827,778,891]],
    ['blue',1,0.9, [716,885,751,841,740,791,723,758,718,714,715,666,670,637,607,652,577,601,534,592,439,556]],
    ['blue',-1,3.2, [923,620,887,655,869,698,848,733,866,773,833,806,814,880]],
    ['green',-1,4.5, [3,449,24,475,44,492,67,567,115,634,119,699,172,751,212,790,246,792,295,786,318,816,349,878]],
    ['blue',1,3, [-5,590,65,640,110,650,111,715,160,759,194,806,256,830,281,884]],
    ['green',1,1, [313,233,324,281,311,353,354,404,411,413,436,497,493,546,550,556,630,604,702,554,767,516]]
  ]
  // Bright stars already in the plate, including the warm sun at upper left.
  const anchors=[
    [41,119,91,1],[357,103,30,1],[591,228,49,1],[568,53,24,0],
    [532,409,65,1],[560,493,32,0],[682,512,28,1],[343,478,42,1],
    [146,502,28,0],[241,550,56,1],[304,648,38,1],[85,754,55,1],
    [159,816,40,1],[348,744,40,0],[485,782,29,1],[569,854,22,0],
    [413,831,32,0],[686,717,30,1],[734,809,28,0],[779,340,27,0],
    [473,362,32,0],[166,326,30,0],[418,90,18,0],[129,49,18,0],
    [368,62,17,0],[755,694,26,0],[108,571,19,0],[14,671,36,1]
  ]

  function brush(color,star) {
    const surface=document.createElement('canvas')
    surface.width=surface.height=112
    const c=surface.getContext('2d')
    c.translate(56,56)
    const g=c.createRadialGradient(0,0,0,0,0,56)
    g.addColorStop(0,star?'#ffffff':color)
    g.addColorStop(.11,color+'dd')
    g.addColorStop(.28,color+'72')
    g.addColorStop(.56,color+'24')
    g.addColorStop(1,color+'00')
    c.fillStyle=g
    c.fillRect(-56,-56,112,112)
    if(star) {
      c.fillStyle='#ffffff'
      for(let i=0;i<4;i++) {
        c.rotate(tau/4); c.beginPath(); c.moveTo(-6,0)
        c.quadraticCurveTo(-1.6,-6,0,i%2 ? -54 : -45)
        c.quadraticCurveTo(1.6,-6,6,0); c.fill()
      }
    }
    return surface
  }
  function spline(a,b,c,d,t){
    return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*b-a-3*c+d)))
  }
  function strand([hue,dir,offset,xy]) {
    // Sample by distance so movement stays even through tightly spaced bends.
    const pts=[]
    let distance=0, px=xy[0],py=xy[1]
    for(let i=0;i<xy.length-2;i+=2) {
      const a=Math.max(0,i-2),d=Math.min(i+4,xy.length-2)
      const steps=Math.ceil(Math.hypot(xy[i+2]-xy[i],xy[i+3]-xy[i+1])/4)
      for(let n=0;n<steps;n++) {
        const t=n/steps
        const x=spline(xy[a],xy[i],xy[i+2],xy[d],t)
        const y=spline(xy[a+1],xy[i+1],xy[i+3],xy[d+1],t)
        distance+=Math.hypot(x-px,y-py)
        pts.push({ x,y,s:distance })
        px=x; py=y
      }
    }
    for(let i=0;i<pts.length;i++){
      const a=pts[Math.max(i-1,0)],b=pts[Math.min(i+1,pts.length-1)]
      const l=Math.hypot(b.x-a.x,b.y-a.y)||1
      const p=pts[i]
      p.nx=(a.y-b.y)/l; p.ny=(b.x-a.x)/l
      p.fade=Math.min(1,p.s/38,(distance-p.s)/38)
      p.wave=p.s*tau/(hue==='green'?283:354)+offset
      p.grain=sin(p.s*.38+offset)+.56*cos(p.s*.75)
    }
    return {pts,hue,dir,offset}
  }
  function prepare() {
    atlas={blue:brush('#0089ff'),green:brush('#6aff14'),
      cool:brush('#58c6ff',true),warm:brush('#ffd99c',true),ice:brush('#a9faff',true)}
    paths=ridges.map(strand)
    let seed=21365
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
    stars=anchors.map(([x,y,size,warm])=>({x,y,size,brush:warm?atlas.warm:atlas.cool}))
    for(let i=0;i<308;i++) {
      const size=4+random()**3*22
      stars.push({x:15+870*random(),y:870*random(),size,
        brush:random()>.7?atlas.ice:random()>.3?atlas.cool:atlas.warm})
    }
    for(const p of stars) {
      p.phase=tau*random()
      p.rate=1+Math.floor(random()*3)
    }
  }
  function starlight(c,phase,level) {
    for(const p of stars){
      const sparkle=.5+.5*cos(p.phase+p.rate*phase+.6*sin(phase+p.phase))
      const light=sparkle**5
      if(light<.025) continue
      const size=p.size*(.36+1.06*light)
      c.globalAlpha=Math.min(1,level*light*1.42)
      c.drawImage(p.brush,p.x-size/2,p.y-size/2,size,size)
    }
  }
  // Two nested waves drive lateral ripple and light transport separately. The
  // fine strands wrap around a broader moving reflection instead of shifting the sky.
  function current(c,path,phase,level) {
    const {pts,hue,dir,offset}=path
    const t=phase*dir
    for(let i=0;i<pts.length;i++){
      const p=pts[i]
      const a=p.wave-t
      const crest=.5+.5*cos(a+.27*sin(p.s*.042-t+offset))
      const center=6*sin(a+.7)+3.6*sin(p.s*.064-2*t+offset)+1.9*cos(p.s*.127-t)
      p.light=crest**3*p.fade
      const ripple=2.2*sin(p.s*.18-t*3)+p.grain*1.8
      const across=center+ripple
      p.u=p.x+p.nx*across
      p.v=p.y+p.ny*across
      p.braid=10*sin(.028*p.s-t+offset)+3*cos(.21*p.s-2*t)-p.grain*2
      if(i%3===0 && p.fade>0) {
        c.globalAlpha=level*(.022*p.fade+.25*p.light)
        const size=62+40*crest
        c.drawImage(atlas[hue],p.u-size/2,p.v-size/2,size,size)
      }
    }
    const green=hue==='green'
    // Paint in short runs so the core can brighten locally as each crest passes.
    c.lineCap='round';c.lineJoin='round'
    for(let i=0;i<pts.length-1;i+=5) {
      const end=Math.min(i+5,pts.length-1)
      const mid=pts[(i+end)>>1]
      if(mid.fade<.01) continue
      for(let strand=0;strand<2;strand++) {
        c.beginPath()
        for(let j=i;j<=end;j++){
          const p=pts[j],offset=strand?p.braid:0
          c.lineTo(p.u+p.nx*offset,p.v+p.ny*offset)
        }
        const light=level*(.095*mid.fade+.86*mid.light)
        c.globalAlpha=light*(strand?.22:.38)
        c.strokeStyle=green?'#89ff20':'#028bff'
        c.lineWidth=strand?3.2:6
        c.stroke()
        c.globalAlpha=light*(strand?.52:.94)
        c.strokeStyle=green?'#c9ff72':'#68e8ff'
        c.lineWidth=strand?1.25:2
        c.stroke()
      }
    }
  }
  // The additional Cosmos layers use the same eight-second clock as the foil.
  // Pre-render curtain folds once. Bending and sliding the strips does not
  // require a new gradient or texture for each animation frame.
  let curtains
  function makeCurtain(color, phase) {
    const canvas=document.createElement('canvas')
    canvas.width=720; canvas.height=236
    const c=canvas.getContext('2d')
    const g=c.createLinearGradient(0,0,0,1)
    g.addColorStop(0,color+'00'); g.addColorStop(.5,color+'38')
    g.addColorStop(.84,color+'bb'); g.addColorStop(.91,'#efffffba')
    g.addColorStop(1,color+'00')
    c.fillStyle=g
    for(let x=0;x<720;x++) {
      const t=x/720*tau
      const hem=167+30*sin(t*1.65+phase)+14*sin(t*3.2+phase)+4*sin(t*7.6)
      const height=128+31*cos(t*2+phase)+14*sin(t*6.2)
      const fold=.27+.5*(.5+.5*cos(t*13+phase+2*sin(t*6)))**2+.17*(.5+.5*sin(t*54))
      c.globalAlpha=fold*Math.min(1,x/100,(720-x)/100)
      c.setTransform(1,0,0,height,x,hem-height)
      c.fillRect(0,0,1,1)
    }
    return canvas
  }
  function aurora(c,phase,level,tilt) {
    curtains??=['#39ff94','#2acfe8','#ac7aff'].map((color,i)=>makeCurtain(color,i*2.3))
    curtains.forEach((image,i)=>{
      const t=phase*(i===1?-1:1)+i*2.1
      c.save()
      c.translate(435+122*sin(t)-tilt.x*18,145+102*i+33*cos(t)-tilt.y*12)
      c.rotate(-.16+.06*cos(t))
      c.globalAlpha=level*(.72+.24*cos(t))
      const h=432+56*sin(t)
      c.drawImage(image,-670,-h/2,1340,h)
      c.restore()
    })
  }
  function dust(c,phase,level,tilt) {
    // Reuse the star atlas and stationary positions. Each grain traces a closed orbit.
    for(let i=24;i<stars.length;i+=2) {
      const p=stars[i], t=p.phase+p.rate*phase
      const x=p.x+sin(t)*(12+2*p.size)-tilt.x*18
      const y=p.y+cos(t+p.phase)*(20+p.size)-tilt.y*18
      const flash=(.5+.5*cos(t*2+p.phase))**3
      const size=(4+p.size)*(.75+.75*flash)
      c.globalAlpha=level*(.32+.68*flash)
      c.drawImage(p.brush,x-size/2,y-size/2,size,size)
    }
  }
  const flights=[[815,42,2.56,590,0],[50,100,.67,546,2],[850,240,2.35,460,4.25],
    [298,0,1.03,508,5.6],[871,517,2.61,495,7]]
  let tail
  function comets(c,time,level) {
    if (!tail) {
      tail=document.createElement('canvas')
      tail.width=384;tail.height=24
      const t=tail.getContext('2d'),g=t.createLinearGradient(0,0,384,0)
      g.addColorStop(0,'#406bff00');g.addColorStop(.66,'#57cdff77');g.addColorStop(1,'#ffffff')
      t.fillStyle=g
      for(const width of [11,3]){
        t.globalAlpha=width>3?.28:.98
        t.beginPath();t.moveTo(0,12);t.lineTo(384,12-width);t.lineTo(384,12+width);t.fill()
      }
    }
    for(let i=0;i<Math.ceil(level*flights.length);i++) {
      const [x,y,angle,distance,mid]=flights[i], t=(((time-mid+20)%8)-4)/1.65+.5
      if(t<=0 || t>=1) continue
      const p=sin(t*Math.PI), length=310*p
      c.save()
      c.translate(x,y);c.rotate(angle);c.translate(distance*t*t*(3-2*t),0)
      c.globalAlpha=p*(.4+.6*level)
      c.drawImage(tail,-length,-7,length,14)
      c.drawImage(atlas.ice,-43,-43,86,86)
      c.restore()
    }
  }
  window.CozmcSky = function(c,art,cfg,time,flowTime,tilt={x:0,y:0}) {
    if(!atlas) prepare()
    const light=cfg.nebula/100,phase=tau*((time%8)/8)
    c.save()
    c.translate(art.x,art.y)
    c.scale(art.size/870,art.size/870)
    c.beginPath(); c.rect(0,0,870,870);c.clip()
    c.imageSmoothingQuality='low'
    c.globalCompositeOperation='screen'
    if(cfg.aurora) aurora(c,phase,cfg.aurora/100,tilt)
    c.translate(-15,0)
    if(light && cfg.flow && cfg.energy) {
      const currentPhase=tau*((flowTime%8)/8)
      for(const path of paths) current(c,path,currentPhase,light*cfg.energy/100)
    }
    if(light && cfg.twinkle) starlight(c,phase,light*cfg.twinkle/100)
    if(cfg.stardust) dust(c,phase,cfg.stardust/100,tilt)
    c.translate(15,0)
    if(cfg.comets) comets(c,time,cfg.comets/100)
    c.restore()
  }
})()
