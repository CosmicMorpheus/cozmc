// Read-only checks for the three Slingshot Live Burns images. Pass a directory to test other exports.
const sharp=require('sharp')
const path=require('node:path')
const assert=require('node:assert/strict')
const dir=process.argv[2]||path.join(__dirname,'../public/assets/slingshot')
async function read(name,fmt,w,h,alpha){
 const img=sharp(path.join(dir,name),{failOn:'warning'})
 const m=await img.metadata()
 assert.deepEqual([m.format,m.width,m.height,m.hasAlpha],[fmt,w,h,alpha],name)
 const bytes=await img.ensureAlpha().raw().toBuffer()
 const px=(x,y)=>bytes.readUInt32BE((x+y*w)*4)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const v=px(x,y)
  assert.equal(v,px(x&~3,y&~3),'4x grid '+name)
  assert.ok((v&255)===255||(alpha&&(v&255)===0),'alpha '+name)
 }
 console.log(name,w+' x '+h,'grid and channels verified')
 return px
}
async function main(){
 const still=await read('flame.png','png',64,64,true)
 const strip=await read('flame-4frames.png','png',256,64,true)
 const states=new Set()
 for(let f=0;f<4;f++){
   const cells=[]
   for(let y=0;y<64;y+=4)for(let x=0;x<64;x+=4){
     const v=strip(f*64+x,y)
     if(!f)assert.equal(still(x,y),v,'first frame')
     if(x===0||y===0||x===60||y===60)assert.equal(v&255,0,'frame padding')
     cells.push(v)
   }
   for(const c of [0xff5a1fff,0xffb020ff,0xffd13aff,0xfff4c2ff])assert.ok(cells.includes(c),'missing fire color')
   states.add(cells.join(','))
 }
 assert.equal(states.size,4)
 const bg=await read('burn-banner.webp','webp',1200,160,false)
 let zones=[0,0,0],top=0,base=0
 const palette=new Set()
 for(let y=0;y<160;y++)for(let x=0;x<1200;x++){
   const c=bg(x,y)>>>8
   if(x<480)assert.equal(c,0x0a0806,'text area')
   palette.add(c)
   const value=.2126*(c>>>16)+.7152*((c>>>8)&255)+.0722*(c&255)
   zones[Math.floor(x/400)]+=value
   if(y<80)top+=value
   else base+=value
 }
 for(const c of [0xff5a1f,0xffb020,0xffd13a,0xfff4c2,0xb06bff])assert.ok(palette.has(c),'missing palette color')
 assert.ok(zones[2]>zones[1]&&zones[1]>=zones[0]&&base>top,'banner lighting')
 console.log('All 76,800 text-area pixels are #0a0806. The right third and the lower half are brightest.')
 console.log('All frames are distinct, have clear padding, and match the still on frame zero.')
}
main().catch(e=>{console.error(e);process.exitCode=1})
