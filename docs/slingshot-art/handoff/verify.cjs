// Run with node source/verify.cjs [optional asset directory]
// Read-only. Exit 1 on a file or geometry error. Composition metrics are informative.
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const dir = process.argv[2] || path.resolve(__dirname, '../public/assets/slingshot');

const specs = [
  // file, decoder format, width, height, transparent, playfield grid
  ['cover.webp',     'webp', 1280, 960, false, false],
  ['backdrop.webp',  'webp', 1024, 768, false, true],
  ['hole.png',       'png',   192, 192, true,  true],
  ['hole-strip.png', 'png',  1536, 192, true,  true],
  ['pad.png',        'png',   128,  64, true,  true],
  ['escaped.webp',   'webp',  480, 480, true,  false],
  ['swallowed.webp', 'webp',  480, 480, true,  false],
  ['share.jpg',      'jpeg', 1200, 630, false, false]
];
const images = new Map();
const failures = [];
const notes = [];
const check = (test, msg) => { if (!test) failures.push(msg); };
const off = (im,x,y) => 4 * (y * im.width + x);
const alpha = (im,x,y) => im.data[off(im,x,y)+3];
const black = (im,x,y) => im.data.readUInt32BE(off(im,x,y)) === 0x000000ff;
const pct = (n,den) => (100*n/den).toFixed(2) + '%';

function validatePixels(im,cutout,grid) {
  const {name,data,width:w,height:h} = im;
  let clear=0, solid=0, mixed=0;
  let left=w, top=h, right=-1, bottom=-1;
  let firstBad;
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const i=off(im,x,y), a=data[i+3];
    if (a===0) clear++;
    else {
      if (a===255) solid++;
      else mixed++;
      left=Math.min(left,x); top=Math.min(top,y);
      right=Math.max(right,x); bottom=Math.max(bottom,y);
    }
    if (grid && !firstBad) {
      const j=off(im,x&~3,y&~3);
      if (data.readUInt32BE(i)!==data.readUInt32BE(j) && (a || data[j+3])) firstBad=[x,y];
    }
  }
  check(!firstBad, name+' breaks the 4x4 grid at '+firstBad);
  if (cutout) {
    check(clear>0 && solid>0, name+' requires clear pixels and opaque artwork');
    check([[0,0],[0,h-1],[w-1,0],[w-1,h-1]].every(([x,y])=>alpha(im,x,y)===0), name+' has a nontransparent corner');
  } else check(clear+mixed===0, name+' has nonopaque pixels');
  return cutout ? '  clear '+pct(clear,w*h)+'  visible bounds ('+[left,top]+')–('+[right,bottom]+')' : '  opaque';
}

function checkBlackHole(im) {
  const count=im.width/192;
  const frames=[];
  for (let f=0; f<count; f++) {
    const base=192*f, label=im.name+' frame '+f;
    // Check both axes across the center at full output size, then every game cell center.
    for (const axis of ['x','y']) {
      const isBlack = (v)=>axis==='x' ? black(im,base+v,96) : black(im,base+96,v);
      let a=96,b=96;
      while (a>0 && isBlack(a-1)) a--;
      while (b<192 && isBlack(b)) b++;
      check(a===56 && b===136,label+' expected a centered 80 px black '+axis+' span, got ['+a+','+b+')');
    }
    let missing=0, excess=0, outside=0, radius=0;
    const frame=Buffer.alloc(48*48*4);
    for (let y=2; y<192; y+=4) for (let x=2; x<192; x+=4) {
      const r=Math.hypot(x-96,y-96);
      const inHorizon = black(im,base+x,y);
      if (r<40 && !inHorizon) missing++;
      if (r>=40 && inHorizon) excess++;
      if (alpha(im,base+x,y)) {
        radius=Math.max(r,radius);
        if (r>80) outside++;
        const i=off(im,base+x,y);
        im.data.copy(frame,4*((y>>2)*48+(x>>2)),i,i+4);
      }
    }
    check(!missing,label+' contains '+missing+' nonblack game cells within the horizon');
    check(!excess,label+' contains '+excess+' pure black game cells outside the horizon');
    check(!outside,label+' contains '+outside+' visible game cells outside the 160 px disc');
    check(radius>=76,label+' disc falls short of the expected outer radius, got '+radius.toFixed(1));
    check(!frames.some(previous=>frame.equals(previous)),label+' duplicates an earlier frame');
    frames.push(frame);
  }
  return frames;
}

// Report sRGB luma on a 0..255 scale. No arbitrary pass/fail threshold for subjective contrast.
function region(im,label,contains) {
  const histogram=new Uint32Array(256);
  let n=0,sum=0,bright=0;
  for (let y=0; y<im.height; y++) for (let x=0; x<im.width; x++) {
    if (!contains(x+0.5,y+0.5)) continue;
    const i=off(im,x,y);
    const luma=Math.round(.2126*im.data[i]+.7152*im.data[i+1]+.0722*im.data[i+2]);
    histogram[luma]++; sum+=luma; n++;
    if (luma>=64) bright++;
  }
  function percentile(q) {
    let goal=Math.ceil(n*q);
    for (let i=0; i<256; i++) if ((goal-=histogram[i])<=0) return i;
  }
  notes.push(label+'  mean '+(sum/n).toFixed(1)+'  p95 '+percentile(.95)+'  p99 '+percentile(.99)+'  ≥64 '+pct(bright,n));
}

async function main() {
  console.log('Checking '+dir);
  for (const [name,fmt,w,h,cutout,grid] of specs) {
    try {
      const raw=await fs.readFile(path.join(dir,name));
      const image=sharp(raw,{failOn:'warning'});
      const meta=await image.metadata();
      check(meta.format===fmt,name+' expected '+fmt+' bytes, got '+meta.format);
      check((meta.pages || 1)===1,name+' must be a single image');
      check(!meta.orientation || meta.orientation===1,name+' has a nonstandard orientation');
      check(!cutout || meta.hasAlpha,name+' missing alpha channel');
      if (meta.width!==w || meta.height!==h) {
        failures.push(name+' expected '+w+'×'+h+', got '+meta.width+'×'+meta.height);
        continue;
      }
      const data=await image.toColourspace('srgb').ensureAlpha().raw().toBuffer();
      const im={name,width:w,height:h,data};
      images.set(name,im);
      const detail=validatePixels(im,cutout,grid);
      console.log(name+'  '+meta.format+'  '+w+'×'+h+'  '+raw.length+' B'+detail);
    } catch (err) { failures.push(name+'  '+err.message); }
  }
  const hole=images.get('hole.png'), strip=images.get('hole-strip.png');
  const still=hole && checkBlackHole(hole), frames=strip && checkBlackHole(strip);
  if (still && frames) {
    check(still[0].equals(frames[0]),'hole-strip.png frame 0 differs visually from hole.png');
  }
  const pad=images.get('pad.png');
  if (pad) {
    check(alpha(pad,64,16)===255,'pad.png lacks opaque deck at (64,16)');
    check(alpha(pad,64,15)===0,'pad.png extends above the contact point in the center');
    let green=0;
    for (let i=0;i<pad.data.length;i+=4) {
      const g=pad.data[i+1];
      if (pad.data[i+3] && g>180 && g>pad.data[i]+40 && g>pad.data[i+2]+40) green++;
    }
    check(green>0,'pad.png has no bright green lights');
  }
  const escaped=images.get('escaped.webp'),swallowed=images.get('swallowed.webp');
  if (escaped && swallowed) check(!escaped.data.equals(swallowed.data),'Result pictures are identical');
  const bg=images.get('backdrop.webp');
  if (bg) {
    const quiet=(x,y)=>(x-592)**2+(y-376)**2<=340**2;
    region(bg,'Orbit zone r≤340',quiet);
    region(bg,'Outside orbit',(x,y)=>!quiet(x,y));
    region(bg,'Pad footprint',(x,y)=>x>=32 && x<160 && y>=664 && y<728);
  }
  const share=images.get('share.jpg');
  if (share) {
    region(share,'Title rectangle',(x,y)=>x>=60 && x<520 && y>=180 && y<450);
    region(share,'Artwork zone',(x,y)=>(x-850)**2+(y-315)**2<=200**2);
  }
  if (notes.length) console.log('\nVisual review only, luma 0–255\n'+notes.join('\n'));
  if (failures.length) {
    console.error('\nFAILED\n'+failures.join('\n'));
    process.exitCode=1;
  } else {
    console.log('\nPASS  All 8 files decode with the expected geometry and transparency.');
    console.log('Play layers use 4×4 blocks. The pad anchor is clear above (64,16).');
    console.log('All 8 unique frames have a centered 80 px horizon and match the disc bounds. Frame 0 matches the still.');
  }
}
main().catch(err=>{ console.error(err); process.exitCode=1; });

