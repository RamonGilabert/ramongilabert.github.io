// Export the existing photographs and gallery layout for link-preview clients.
// No crops, retouching, or generated photography: only file-format conversion.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let sharp;
try { sharp = require('sharp'); }
catch { sharp = require(path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'sharp')); }
const gallery = new URL('../public/fotografia/', import.meta.url);
const photos = JSON.parse(await fs.readFile(new URL('photos.json', gallery), 'utf8'));
const directory = new URL('share/', gallery);
await fs.mkdir(directory, { recursive: true });
for (const photo of photos) {
  await sharp(await fs.readFile(new URL(photo.src, gallery)))
    .jpeg({ quality: 88, mozjpeg: true }).toFile(new URL(photo.id + '.jpg', directory).pathname);
}

// A compact export of the first two prints on the site's thirteen-column grid.
// Keep the paper, generous empty columns, and staggered vertical alignment.
const paper = '#f7f7f5', width = 1200, height = 630;
const edge = width * .046, gap = width * .0145;
const room = width - edge * 2, unit = (room - gap * 12) / 13;
const placements = [{ number: 1, column: 0, span: 5, top: 175 },
  { number: 2, column: 7, span: 5, top: 65 }];
const prints = [];
for (const placement of placements) {
  const photo = photos.find(photo => photo.number === placement.number);
  const printWidth = unit * placement.span + gap * (placement.span - 1);
  const printHeight = printWidth * photo.height / photo.width;
  const data = (await fs.readFile(new URL(photo.id + '.jpg', directory))).toString('base64');
  prints.push(`<image x="${edge + placement.column * (unit + gap)}" y="${placement.top}" width="${printWidth}" height="${printHeight}" href="data:image/jpeg;base64,${data}"/>`);
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${paper}"/>${prints.join('')}</svg>`;
await sharp(Buffer.from(svg)).jpeg({ quality: 92, mozjpeg: true }).toFile(new URL('gallery.jpg', directory).pathname);
console.log(`Exported ${photos.length} original photo previews and the 1200×630 gallery grid preview.`);
