// Draws the PNG app icons (same design as public/icon.svg) without any image tools.
//   node frontend/scripts/make-icons.mjs
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const BG = [0x4a, 0x7b, 0x5c]
const FG = [0xf6, 0xf3, 0xee]
const DOTS = [[20, 24, 1], [32, 24, .45], [44, 24, .45], [20, 40, .45], [32, 40, .45], [44, 40, 1]]

function crc32(buf) {
  let c, crc = 0xffffffff
  for (const b of buf) {
    c = (crc ^ b) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function icon(size) {
  const s = size / 64
  const rows = []
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 3) // filter byte 0, then RGB
    for (let x = 0; x < size; x++) {
      // 4×4 supersampling for smooth edges; full-bleed square so it also works as "maskable".
      let acc = [0, 0, 0]
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const px = (x + (sx + .5) / 4) / s, py = (y + (sy + .5) / 4) / s
        let col = BG
        for (const [cx, cy, a] of DOTS) {
          if ((px - cx) ** 2 + (py - cy) ** 2 <= 25) col = BG.map((b, i) => b + (FG[i] - b) * a)
        }
        acc = acc.map((v, i) => v + col[i] / 16)
      }
      acc.forEach((v, i) => { row[1 + x * 3 + i] = Math.round(v) })
    }
    rows.push(row)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 2 // 8-bit RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

for (const size of [192, 512]) {
  writeFileSync(new URL(`../public/icon-${size}.png`, import.meta.url), icon(size))
}
console.log('wrote icon-192.png and icon-512.png')
