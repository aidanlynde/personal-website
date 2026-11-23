// Generates the PWA icons in public/training-icons from an inline SVG (run once: node scripts/training/icons.mjs).
import sharp from 'sharp'

const glyph = (scale) => `
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)" fill="#ffffff">
    <rect x="96" y="200" width="44" height="112" rx="10"/>
    <rect x="148" y="168" width="44" height="176" rx="10"/>
    <rect x="320" y="168" width="44" height="176" rx="10"/>
    <rect x="372" y="200" width="44" height="112" rx="10"/>
    <rect x="192" y="240" width="128" height="32" rx="8"/>
  </g>`
const svg = (scale, radius) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="#1a1a1a"/>${glyph(scale)}</svg>`)

const out = 'public/training-icons'
await sharp(svg(1, 0)).resize(512).png().toFile(`${out}/icon-512.png`)
await sharp(svg(1, 0)).resize(192).png().toFile(`${out}/icon-192.png`)
await sharp(svg(0.72, 0)).resize(512).png().toFile(`${out}/icon-maskable-512.png`)
await sharp(svg(1, 0)).resize(180).png().toFile(`${out}/apple-touch-icon.png`)
console.log('icons written')
