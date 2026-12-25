// Format and size the five artwork masters for web use.
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')
const root = process.argv[2] || path.join(__dirname,'..')
const dest = path.join(root,'public/assets/slingshot')
const alt = path.join(root,'optional')
fs.mkdirSync(dest,{recursive:true})
fs.mkdirSync(alt,{recursive:true})
function master(name){
  return sharp(path.join(__dirname,'masters',name+'.png'))
}
async function main(){
  await master('cover').resize(1280,960).webp({quality:95,smartSubsample:true,effort:6}).toFile(path.join(dest,'cover.webp'))
  for(const id of ['escaped','swallowed']){
    // Discard sub-1% alpha residue from resampling, keeping the rest of the cutout's alpha.
    const pixels = await master(id).resize(480,480).ensureAlpha().raw().toBuffer()
    for(let i=3;i<pixels.length;i+=4) if(pixels[i]<3) pixels[i]=0
    await sharp(pixels,{raw:{width:480,height:480,channels:4}})
      .webp({lossless:true,effort:6}).toFile(path.join(dest,id+'.webp'))
  }
  for(const [id,dir] of [['share',dest],['share-titled',alt]]){
    await master(id).resize(1200,630,{fit:'cover',position:'centre'})
      .jpeg({quality:94,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile(path.join(dir,id+'.jpg'))
  }
}
main().catch(err => { console.error(err); process.exitCode=1 })
