'use strict';
// Draws the GameAssetStudio app icon and PaletteKit's icon (SVG), and writes the small tab icons.
//   npx electron scripts/render-icons.cjs
// Outputs: build/icon.png (512, the app icon), ui/shell/icons/<tab>.png (128) and studio.png (128, the logo in the tab bar).
// The PixelWeave, WonderVFX and SynthForge tab icons are those apps' own icons (apps/<name>/build/icon.png), scaled down.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const studio = path.resolve(__dirname, '..'), apps = path.resolve(studio, '..');

const PINK = '#ff6ec7', VIOLET = '#9d7bff', CYAN = '#7df9ff';
const defs = `
  <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1f6b"/><stop offset="1" stop-color="#0c0820"/></linearGradient>
  <linearGradient id="wave" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#ff3ea5"/><stop offset="1" stop-color="#27e1ff"/></linearGradient>
  <linearGradient id="moss" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2f4a35"/><stop offset="1" stop-color="#9bd25c"/></linearGradient>
  <linearGradient id="gem" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8fd8"/><stop offset="1" stop-color="#8f6bff"/></linearGradient>
  <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff9a8" stop-opacity=".95"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/></radialGradient>
  <filter id="blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter>`;

const star = (cx, cy, r, fill) => `<path d="M${cx} ${cy - r} Q${cx + r * .09} ${cy - r * .09} ${cx + r} ${cy} Q${cx + r * .09} ${cy + r * .09} ${cx} ${cy + r} Q${cx - r * .09} ${cy + r * .09} ${cx - r} ${cy} Q${cx - r * .09} ${cy - r * .09} ${cx} ${cy - r}Z" fill="${fill}"/>`;

function studioSvg() {
  const T = 388, R = 72, at = [[116, 116], [520, 116], [116, 520], [520, 520]];
  const clip = at.map(([x, y], i) => `<clipPath id="t${i}"><rect x="${x}" y="${y}" width="${T}" height="${T}" rx="${R}"/></clipPath>`).join('');
  // top left: PixelWeave's woven pixel pattern
  const n = 6, c = T / n; let px = '';
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const col = (i + j) % 4 === 0 ? CYAN : (((i >> 1) + (j >> 1)) % 2 ? PINK : VIOLET);
    px += `<rect x="${116 + i * c}" y="${116 + j * c}" width="${c + .5}" height="${c + .5}" fill="${col}"/>`;
  }
  // top right: PaletteKit's palette strips, one of them a gradient
  const strips = ['#c98a4b', 'url(#moss)', '#9aa3b5', '#f2c14e', '#e4572e', '#4aa3df'];
  const pk = strips.map((f, i) => `<rect x="${520 + i * (T / 6)}" y="116" width="${T / 6 + .5}" height="${T}" fill="${f}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>${defs}${clip}</defs>
  <rect width="1024" height="1024" rx="224" fill="url(#bg)"/>
  <g clip-path="url(#t0)">${px}</g>
  <g clip-path="url(#t1)">${pk}</g>
  <g clip-path="url(#t2)"><rect x="116" y="520" width="${T}" height="${T}" fill="#2a1070"/><circle cx="310" cy="714" r="200" fill="url(#glow)"/>${star(310, 714, 150, '#fff58a')}${star(206, 608, 36, '#fff')}${star(414, 836, 28, '#fff')}</g>
  <g clip-path="url(#t3)"><rect x="520" y="520" width="${T}" height="${T}" fill="#201460"/>
    <path d="M566 730 C606 590 656 590 696 724 S786 860 862 690" fill="none" stroke="url(#wave)" stroke-width="64" stroke-linecap="round" filter="url(#blur)" opacity=".7"/>
    <path d="M566 730 C606 590 656 590 696 724 S786 860 862 690" fill="none" stroke="url(#wave)" stroke-width="46" stroke-linecap="round"/></g>
  <rect x="116" y="116" width="${T}" height="${T}" rx="${R}" fill="url(#gloss)"/><rect x="520" y="116" width="${T}" height="${T}" rx="${R}" fill="url(#gloss)"/>
  <g transform="translate(512 512) rotate(45)"><rect x="-58" y="-58" width="116" height="116" rx="30" fill="url(#gem)" stroke="#0c0820" stroke-width="30" paint-order="stroke"/></g>
  <path d="M512 466 Q518 506 558 512 Q518 518 512 558 Q506 518 466 512 Q506 506 512 466Z" fill="#fff" opacity=".92"/>
</svg>`;
}

function palettekitSvg() {
  const fills = ['#c98a4b', 'url(#moss)', '#9aa3b5', '#f2c14e', '#e4572e', '#4aa3df', '#f4ead2'];
  const w = 92, gap = 24, x0 = (1024 - (7 * w + 6 * gap)) / 2;
  const bars = fills.map((f, i) => `<rect x="${x0 + i * (w + gap)}" y="176" width="${w}" height="672" rx="46" fill="${f}"/>`).join('');
  const gloss = fills.map((_, i) => `<rect x="${x0 + i * (w + gap)}" y="176" width="${w}" height="672" rx="46" fill="url(#gloss)"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>${defs}</defs>
  <rect width="1024" height="1024" rx="224" fill="url(#bg)"/>${bars}${gloss}</svg>`;
}

const SIZES = { svg: [], png: [] };
async function render(win, src, size, smooth = true) {
  return win.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${size}; const g = c.getContext('2d'); g.imageSmoothingEnabled = ${smooth}; g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, ${size}, ${size}); resolve(c.toDataURL('image/png').split(',')[1]); };
    img.onerror = () => reject(new Error('image failed'));
    img.src = ${JSON.stringify(src)};
  })`).then((b64) => Buffer.from(b64, 'base64'));
}
const svgUrl = (svg) => 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
const fileUrl = (p) => 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: false } });
  await win.loadURL('data:text/html,<html></html>');
  const icons = path.join(studio, 'ui', 'shell', 'icons');
  fs.mkdirSync(icons, { recursive: true }); fs.mkdirSync(path.join(studio, 'build'), { recursive: true });
  const out = (f, buf) => { fs.writeFileSync(f, buf); console.log(path.relative(studio, f), buf.length, 'bytes'); };
  out(path.join(studio, 'build', 'icon.png'), await render(win, svgUrl(studioSvg()), 512));
  out(path.join(icons, 'studio.png'), await render(win, svgUrl(studioSvg()), 128));
  out(path.join(icons, 'palettekit.png'), await render(win, svgUrl(palettekitSvg()), 128));
  out(path.join(icons, 'pixelweave.png'), await render(win, fileUrl(path.join(apps, 'pixelweave', 'build', 'icon.png')), 128, false));   // pixel art: no smoothing
  out(path.join(icons, 'wondervfx.png'), await render(win, fileUrl(path.join(apps, 'wondervfx', 'build', 'icon.png')), 128));
  out(path.join(icons, 'synthforge.png'), await render(win, fileUrl(path.join(apps, 'synthforge', 'build', 'icon.png')), 128));
  fs.writeFileSync(path.join(studio, 'build', 'icon.svg'), studioSvg());
  fs.writeFileSync(path.join(icons, 'palettekit.svg'), palettekitSvg());
  app.quit();
});
