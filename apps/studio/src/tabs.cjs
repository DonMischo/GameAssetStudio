'use strict';
// The tabs of the window, in order. `csp` is sent as a header for apps whose page has no CSP of its own.
// `perms` are the only permission requests a tab may get (everything else is refused).
const path = require('node:path');

const TABS = [
  { id: 'pixelweave', title: 'PixelWeave', hint: 'Pixel art and sprites', scheme: 'pixelweave', preload: true, perms: [] },
  { id: 'palettekit', title: 'PaletteKit', hint: '3D model palettes', scheme: 'palettekit', preload: true, perms: [],
    csp: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'" },
  { id: 'wondervfx', title: 'WonderVFX', hint: 'Visual effects', scheme: 'wondervfx', preload: true, perms: ['clipboard-sanitized-write'] },
  { id: 'synthforge', title: 'SynthForge', hint: 'Sound and music', scheme: 'synthforge', preload: false, autoplay: true, perms: ['clipboard-sanitized-write'],
    csp: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'" },
];

/** Maps a request path to a file below `root`, or null if it would leave the folder. */
function resolveInside(root, urlPathname) {
  let rel;
  try { rel = decodeURIComponent(urlPathname); } catch { return null; }
  if (rel.includes('\0')) return null;
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(root, rel));
  return file.startsWith(root + path.sep) ? file : null;
}

module.exports = { TABS, resolveInside };
