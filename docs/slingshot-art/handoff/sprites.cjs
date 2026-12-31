// Slingshot • native-resolution sprite source. Rebuild with Node 22+.
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const exportPath = process.argv[2] || path.join(__dirname, '../public/assets/slingshot')
fs.mkdirSync(exportPath, {recursive:true})
function block(name,bytes){
  const data = Buffer.concat([Buffer.from(name),bytes])
  const length = Buffer.alloc(4), crc = Buffer.alloc(4)
  length.writeUInt32BE(bytes.length)
  crc.writeUInt32BE(zlib.crc32(data))
  return Buffer.concat([length,data,crc])
}
function png(file,w,h,sample,zoom = 4,back = ''){
  const wide = w*zoom, high = h*zoom, stride = 1+wide*4
  const header = Buffer.alloc(13)
  header.writeUInt32BE(wide)
  header.writeUInt32BE(high,4)
  header[8]=8; header[9]=6
  const pixels = Buffer.alloc(stride*high)
  for(let y=0;y<h;y++)
    for(let x=0;x<w;x++){
      const color = sample(x,y) || back
      if(!color)continue
      const rgba = parseInt(color+'ff',16)
      for(let i=0;i<zoom;i++)
      for(let j=0;j<zoom;j++)pixels.writeUInt32BE(rgba, 1+4*(x*zoom+i)+stride*(y*zoom+j))
    }
  fs.writeFileSync(file,Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),block('IHDR',header),
    block('IDAT',zlib.deflateSync(pixels,{level:9})),block('IEND',Buffer.alloc(0))
  ]))
}

// Half-width hull with chamfered legs, safety rail, turbine and inlay.
const hull = [
  '................',
  '................',
  '..GG............',
  '..Bg............',
  '..scWWWWWWWWWWWW',
  '.cMbbbcMmmmmmmmm',
  '.MsssDDsssDDssss',
  '.MgggBsGGsGGsGGs',
  '.dgGgBssssssssss',
  '..sMbMMMbbbbbbbb',
  '..dcsMbs....sgGG',
  '..BGdsMb.....dBg',
  '.mdgs.sM......ss',
  '.Mbbd...........',
  '.dMMs...........',
  '................',
]
const palette = {
 '.':'',s:'131229',d:'27244b',b:'41406b',m:'605e8c',M:'8584ac',c:'b1b7d8',W:'e4e7f3',
 B:'154144',g:'328653',G:'8dff6a'
}
function pad(x,y){
   return palette[hull[y][Math.min(x,31-x)]]
}

const ink = [
 '', '230e4d','421779','5d21a1','8732d8','a153f1','b06bff','ee67c4',
 'ff8ad8','ff9354','ffd13a','fff4c2'
]
const {hypot, atan2, cos, sin, PI, max, min, floor} = Math
function hole(x,y,f){
  // Sample each logical pixel at its centre. The horizon stays fixed in every frame.
  const u=x-23.5, v=y-23.5, r=hypot(u,v)
  if(r>20)return ''
  if(r<10)return '000000'
  const a = atan2(v,u), t = ((f+3)%8)*PI/4
  const d = r-10
  // Three logarithmic arms with a faster filament layer. All phases are periodic in t.
  const phase = 3*a -t+12.5*Math.log(r/10)
  const spiral = cos(phase) - 0.36*sin(phase*2)
  const doppler = cos(a+0.7)*0.7 - 0.7*cos(2*a-1.6)
  const lamp = 11-d*1.3 +doppler
  const tendrils = 3.8*spiral + 1.45*cos(7*a+2.75*d-t) + 0.65*cos(2.3*d-2*t)
  let i = floor(lamp+tendrils)
  if(d<0.85)i=min(6,max(5,i-3))
  if(d<2 && d>=0.85)i=max(10,i)
  if(d>=2 && d<3.5)i=max(4,i)
  if(d>=3.5 && d<5)i=max(2,i)
  if(d>=5 && d<7)i=max(1,i)
  return ink[min(11,max(0,i))]
}
png(path.join(exportPath,'pad.png'),32,16,pad)
png(path.join(exportPath,'hole.png'),48,48,(x,y)=>hole(x,y,0))
png(path.join(exportPath,'hole-strip.png'),384,48,(x,y)=>hole(x%48,y,floor(x/48)))

