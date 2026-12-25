// Live Burns • a 16 × 16 flame. Frame zero is also the still.
// For a quiet looping flicker, show the frames left to right at 160 ms per frame.
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')
const out = process.argv[2] || path.resolve(__dirname, '../public/assets/slingshot')
const colors = {
  '.': 0,
  r: 0xdc301cFF,  // ember red
  o: 0xff5a1fFF,  // orange
  g: 0xffb020FF,  // gold
  y: 0xffd13aFF,  // yellow
  h: 0xfff4c2FF   // hot center
}
const frames = [
  [
    '................',
    '......oo........',
    '.......oor......',
    '.......ogor.....',
    '...g...rogo.....',
    '.......oggor....',
    '......ogggor.o..',
    '..o..rogygoroo..',
    '..oo.oggyggogo..',
    '..ogoogyhggggor.',
    '.roggggyhhyggor.',
    '.rogygyyhhygoor.',
    '..rogyhhhhygo...',
    '...rogghhhgor...',
    '....rroooorr....',
    '................'
  ],
  [
    '................',
    '.......oo.......',
    '........oo......',
    '...o....ror.....',
    '........ogo.....',
    '.......rogor....',
    '...o...oggo.....',
    '...o..oggyo..o..',
    '..roo.oggygooo..',
    '..oggoggyhggoor.',
    '.roggggyyhhygor.',
    '.rogggyyhhhygor.',
    '..rogyhhhhygo...',
    '...rogghhhgor...',
    '....rroooorr....',
    '................'
  ],
  [
    '................',
    '.........o......',
    '........oo......',
    '.......ogo......',
    '......rogo...g..',
    '......oggo......',
    '......oggor.....',
    '...o.rogggor....',
    '...orogyggor.o..',
    '..rogggyyggroo..',
    '.rogyggyhhggoor.',
    '.rogyyghhhyggor.',
    '..rogyhhhhygo...',
    '...rogghhhgor...',
    '....rroooorr....',
    '................'
  ],
  [
    '................',
    '........o.......',
    '.......oo....o..',
    '......roo.......',
    '......ogo.......',
    '.....roggo......',
    '.....ogggor.....',
    '..o..ogyygor.o..',
    '..or.ogyygoroo..',
    '..ogrogyhggogo..',
    '.rogggyyhhyggor.',
    '.rogygyhhhyggor.',
    '..rogyhhhhygo...',
    '...rogghhhgor...',
    '....rroooorr....',
    '................'
  ]
]

async function save(name, cells) {
  const width = 16 * cells.length
  const rgba = Buffer.alloc(width * 16 * 4)
  cells.forEach((cell, f) => {
    if (cell.length !== 16) throw Error('Height of frame ' + f)
    cell.forEach((row, y) => {
      if (row.length !== 16 || [...row].some(ch => !Object.hasOwn(colors, ch)))
        throw Error('Invalid frame ' + f + ' row ' + y + ' ' + row)
      for (let x = 0; x < 16; x++)
        rgba.writeUInt32BE(colors[row[x]], 4 * (y * width + f * 16 + x))
    })
  })
  await sharp(rgba, {raw:{width, height:16, channels:4}})
    .resize(width*4, 64, {kernel:'nearest'})
    .png({compressionLevel:9})
    .toFile(path.join(out, name))
}

fs.mkdirSync(out, {recursive:true})
Promise.all([save('flame.png', frames.slice(0,1)), save('flame-4frames.png', frames)])
  .catch(error => { console.error(error); process.exitCode = 1 })
