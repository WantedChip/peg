import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const outputDir = path.resolve('public/icons');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// 1. Standard icon SVG (192x192, 512x512)
const getStandardSvg = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
  <rect width="64" height="64" rx="14" fill="#d7ff58"/>
  <path d="M19 47V17h15c9 0 14 5 14 13S43 43 34 43h-6v4z" fill="#11140f"/>
</svg>
`;

// 2. Maskable icon SVG (full-bleed background, safe-zone padding)
const getMaskableSvg = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
  <rect width="64" height="64" fill="#d7ff58"/>
  <g transform="translate(6.4, 6.4) scale(0.8)">
    <path d="M19 47V17h15c9 0 14 5 14 13S43 43 34 43h-6v4z" fill="#11140f"/>
  </g>
</svg>
`;

// 3. Apple Touch Icon SVG (square full-bleed background, iOS handles rounding)
const getAppleTouchSvg = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
  <rect width="64" height="64" fill="#d7ff58"/>
  <path d="M19 47V17h15c9 0 14 5 14 13S43 43 34 43h-6v4z" fill="#11140f"/>
</svg>
`;

async function generate() {
  // 192x192 standard icon
  await sharp(Buffer.from(getStandardSvg(192)))
    .png()
    .toFile(path.join(outputDir, 'icon-192x192.png'));
  console.log('Generated public/icons/icon-192x192.png');

  // 512x512 standard icon
  await sharp(Buffer.from(getStandardSvg(512)))
    .png()
    .toFile(path.join(outputDir, 'icon-512x512.png'));
  console.log('Generated public/icons/icon-512x512.png');

  // 512x512 maskable icon
  await sharp(Buffer.from(getMaskableSvg(512)))
    .png()
    .toFile(path.join(outputDir, 'maskable-icon-512x512.png'));
  console.log('Generated public/icons/maskable-icon-512x512.png');

  // 180x180 Apple touch icon
  await sharp(Buffer.from(getAppleTouchSvg(180)))
    .png()
    .toFile(path.join(outputDir, 'apple-touch-icon.png'));
  console.log('Generated public/icons/apple-touch-icon.png');
}

generate().catch((err) => {
  console.error('Failed to generate icons:', err);
  process.exit(1);
});
