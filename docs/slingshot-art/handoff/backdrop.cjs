// Slingshot starfield. Render at 256 × 192 before scaling.
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')
const dir = process.argv[2] || path.join(__dirname,'../public/assets/slingshot')
fs.mkdirSync(dir, {recursive:true})
const W = 256, H = 192, sky = new Uint32Array(W*H);
const {min,max,abs,exp,round,floor,hypot,cos,sin,atan2} = Math;
function hash(x,y) {
  let h = Math.imul(x,0x1f1f1f1f) + Math.imul(y,0x9e3779b9);
  h = Math.imul(h ^ h >>> 16,0x7feb352d);
  h = Math.imul(h ^ h >>> 15,0x846ca68b);
  return ((h ^ h >>> 16) >>> 0)/4294967296;
}
function clamp(v) { return min(1,max(0,v)) }
function cubic(v) { return v*v*(3-2*v) }
function ease(a,b,v) { return cubic(clamp((v-a)/(b-a))) }
function lerp(a,b,k) { return (1-k)*a+k*b }
function noise(x,y) {
  const u=floor(x),v=floor(y),fx=cubic(x-u),fy=cubic(y-v);
  return lerp(lerp(hash(u,v),hash(u+1,v),fx),lerp(hash(u,v+1),hash(u+1,v+1),fx),fy)*2-1;
}
function gas(x,y) {
  let a=0.65,d=0;
  for(let n=0;n<5;n++) {
    d+=a*noise(x,y); a*=0.53;
    [x,y]=[1.95*x+0.74*y+162.8,-0.74*x+1.95*y+29.6];
  }
  return d;
}
function mix(a,b,t) {
  const channel = shift => round(lerp((a>>shift)&255,(b>>shift)&255,t))<<shift;
  return channel(16) | channel(8) | channel(0);
}
function paint(x,y,c) {
  if(x>=0 && x<W && y>=0 && y<H) sky[y*W+x]=c;
}
function plot(x,y,c) {
  if(x>=0 && x<W && y>=0 && y<H) {
    const a = sky[y*W+x];
    paint(x,y,max(a&0xff,c&0xff) | max(a&0xff00,c&0xff00) | max(a&0xff0000,c&0xff0000));
  }
}
const indigo = [0x020104,0x04030b,0x080619,0x0c0b25,0x141038,0x201650,0x331e6b,0x472888,0x643ca4,0x9165be];
const orchid = [0x020104,0x05030b,0x0b0519,0x160925,0x230d3a,0x33114b,0x501b62,0x762782,0x963a91,0xb64e9f];
const cobalt = [0x020104,0x02050e,0x060a19,0x09132a,0x0d1b3d,0x102650,0x1b3b6b,0x285384,0x4176a6,0x69abcc];
const viridian = [0x020104,0x020609,0x030c12,0x05161f,0x06232f,0x0b3240,0x114953,0x146463,0x1b846c,0x32a987];
const palette = [indigo,orchid,cobalt,viridian];
const bayer4 = [
  [0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]
];
function radial(x,y) { return hypot(x+0.5-148,y+0.5-94) }
function fadePad(x,y) {
  const dx = max(0,abs(x-24)-14), dy = max(0,abs(y-163)-14);
  return ease(0,19,hypot(dx,dy));
}
function square(x) { return x*x }
function bell(x,s) { return exp(-square(x/s)) }

// Four slow, overlapping filaments. The play area attenuates them gradually.
function field(x,y) {
  const r = radial(x,y), a=atan2(y-94,x-148);
  const k = gas(8+x*0.046,y*0.047-13);
  const p = gas(100+x*0.065,y*0.086+22);
  const w = gas(69+x*0.125,y*0.1-49);
  const u = x+15*k+5*p+2*w;
  const v = y+6*p+5*k+1.5*w;
  const t = gas(36+u*0.11,97+v*0.1);
  const ridge = gas(34+u*0.05+v*0.03,37+v*0.11+u*0.13);
  const brush = gas(-15+u*0.033,v*.027+50);
  const cut = gas(28+u*0.029,v*0.030+63);
  const north = v-85+1.3*u-u*u*0.004;
  const south = 184-v-.82*(u-187)-.002*square(u-187);
  const east = v-26+0.7*(u-228)+.002*square(u-228);
  const west = v-175+0.7*(u-60)+.001*square(u-60);
  function thread(d,thickness,light) {
    const z=d/thickness;
    const edge = .26+ease(-0.55,.46,light+ridge*.27)*.8;
    const narrow = bell(z,.13)*0.51 + bell(z-.41,.06)*0.31;
    return (bell(z,1.65)*.34 + bell(z,.65)*.47 + narrow*edge) * edge;
  }
  const one = thread(north,21,brush+.25)*ease(127,50,u);
  const two = thread(south,23,cut+.16)*ease(155,208,u);
  const three = thread(east,13,-cut+.20)*ease(186,231,u);
  const four = thread(west,13,-brush+.18)*ease(125,48,u);

  const haze = .34 * ease(-.83,.70,brush+p*.2+ridge*.4);
  const wash = max(one*.81,two*1.08,three*.92,four*.5);
  const cloud = max(0,wash*6.8+haze*3.9+t*1.05+p*.48+ridge*1.22-.75);
  const mask = ease(69,113,r)*(.2+.8*fadePad(x,y));
  let level = 0.07+mask*(cloud+.13)+.72*ease(35,96,r)*(.76+.49*k+.18*sin(a*4+r*.12));
  if(level>6.2) level = 6.2+(level-6.2)*.6;
  level += (bayer4[x&3][y&3]/16 - .47)*min(1.17,level*.31);
  const l = max(0,min(9,round(level)));
  let hue = 0;
  if (three>one+two && y<81) hue = (y-x*.63+3*k+2*p< -126 ? 3 : 2);
  else if (y>118 && four>two*1.2) hue = 2;
  else if(x<102 ? v-u*.36+3*t<13 : v-.21*(u-200)+8*t<149) hue = 1;
  if (k*.7+t*.2<-.28&&hue===1) hue=0;
  if (k*.7+t*.2>.31&&hue===0) hue=2;
  return palette[hue][l];
}
for(let y=0;y<H;y++) for(let x=0;x<W;x++) paint(x,y,field(x,y));

// Each translucent star is drawn as a center, four facets and occasional spikes.
function star(x,y,colors,size) {
  const [white,hot,body,rays,halo] = colors;
  if(size>1) {
    for(let dx=-size*2;dx<=size*2;dx++) for(let dy=-size*2;dy<=size*2;dy++) {
      const r=hypot(dx,dy*.84);
      if (r>2*size) continue;
      const strength = round(3*bell(r,size*1.35))/3;
      plot(x+dx,y+dy,mix(0x020104,halo,strength));
    }
  }
  for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const count=size+(size>2 && v!==0 ? 1:0);
    for(let i=1;i<=count;i++) {
      plot(x+u*i,y+v*i,i===1?hot:i===2?body:(i===3&&size>=4)?mix(body,rays,.33):rays);
    }
    if(size>2) {
      plot(x+u-v,y+u+v,rays);
    }
  }
  plot(x,y,white);
}
const lavender = [0xcbccff,0x7e74cd,0x524492,0x382f69,0x1e1655];
const azure = [0xbbf8ff,0x55a6d4,0x2b5e9c,0x233673,0x0f2549];
const gold = [0xfff4c2,0xe99755,0x90513e,0x693949,0x382032];
const mint = [0xf9ffde,0x9cffc2,0x49d9c4,0x237b91,0x0a3749];
const rose = [0xffc1fe,0xb462b6,0x843a94,0x531f62,0x391648];
const twinkles = [[239,15,mint,4],[16,48,lavender,2],[73,10,rose,1],[47,95,azure,1],
                  [11,114,gold,1],[215,165,lavender,2],[247,124,azure,1],[162,185,azure,1],
                  [62,156,lavender,1],[195,11,azure,1]];
const sparkleTints = [0xb06bff,0x648eff,0x6ac9ee,0xff8ad8,0x92a3dd,0xffbc68,0xd8c7ff];
for(let y=1;y<H-1;y++) for(let x=1;x<W-1;x++) {
  const r=radial(x,y);
  const outer = ease(80,101,r);
  if( r<22 || fadePad(x,y)<.12 || (x>66&&x<126&&y>46&&y<87&&abs(y-.68*x)<9) ) continue;
  if([28,42.75,57.25,72,84].some(d=>abs(r-d)<2.0)) continue;
  if(hash(x+138,y+240)>.0038+.0081*outer) continue;
  if(twinkles.some(([u,v,_,n])=>hypot(x-u,y-v)<=n+3)) continue;
  const c = sparkleTints[floor(sparkleTints.length*hash(x+400,y+220))];
  const brightness = (.085+.155*outer+(.117+.48*outer)*square(hash(x+117,y-120)));
  plot(x,y,mix(0x020104,c,round(brightness*24)/24));
}
for(const [x,y,col] of [[47,34,0xc6a1df],[32,53,0xba96e9],[53,31,0xa990b2],[23,65,0x8f57b8],
                         [61,17,0x9f9dee],[63,20,0x4d4084],[237,143,0xab74c7],[232,146,0x8067c1],
                         [193,178,0x8767c1],[240,25,0x79b4b1],[223,29,0x5f9fde]]) plot(x,y,col);
for(const s of twinkles) star(...s);
for(const [x,y,col] of [[92,11,0x7358a7],[86,6,0x44386b],[131,186,0x357794],
                        [206,170,0x9372c5],[242,151,0x8a519d],[204,24,0x4472a6],
                        [55,85,0x4260a5],[26,103,0x673d97],[41,19,0x694b92]]) {
  const dx = 148-x, dy = 94-y, len=max(abs(dx),abs(dy));
  const u=round(dx/len),v=round(dy/len);
  plot(x,y,col);
  plot(x+u,y+v,mix(0x020104,col,.56));
  plot(x+2*u,y+2*v,mix(0x020104,col,.32));
}


const rgb = Buffer.alloc(W*H*3)
sky.forEach((color,i)=>rgb.writeUIntBE(color,i*3,3))
sharp(rgb,{raw:{width:W,height:H,channels:3}})
  .resize(W*4,H*4,{kernel:'nearest'})
  .webp({lossless:true,effort:6})
  .toFile(path.join(dir,'backdrop.webp'))
  .catch(err => { console.error(err); process.exitCode = 1 })
