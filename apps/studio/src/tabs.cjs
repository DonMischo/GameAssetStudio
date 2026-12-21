'use strict';
// The tabs of the window, in order. `csp` is sent as a header for apps whose page has no CSP of its own.
// `perms` are the only permission requests a tab may get (everything else is refused).
const path = require('node:path');

const TABS = [
  { id: 'pixelweave', title: 'PixelWeave', hint: 'Pixel art and sprites', scheme: 'pixelweave', preload: true, perms: [] },
  { id: 'palettekit', title: 'PaletteKit', hint: '3D model palettes', scheme: 'palettekit', preload: true, perms: [],
    csp: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'" },
  { id: 'wondervfx', title: 'WonderVFX', hint: 'Visual effects', scheme: 'wondervfx', preload: true, perms: ['clipboard-sanitized-write'] },
  // 'wasm-unsafe-eval': SynthForge's MP3/OGG export compiles its encoders (WebAssembly files in its dist); eval() stays blocked
  { id: 'synthforge', title: 'SynthForge', hint: 'Sound and music', scheme: 'synthforge', preload: false, autoplay: true, perms: ['clipboard-sanitized-write'],
    csp: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'" },
];

// Colour themes shared by the tab bar and every app (values in each app's themes.css), with the page colour
// that fills a view before its page has painted.
const THEMES = { weave: '#0f0b24', classic: '#1a1a1a', cyberpunk: '#070b14', fantasy: '#120c1c', ege: '#f4f0ea' };

/** Script run in a tab to apply a theme and hide the app's own theme picker; null for an unknown theme. */
function themeScript(id) {
  if (!Object.hasOwn(THEMES, id)) return null;
  const v = JSON.stringify(id);
  return `(() => { const d = document.documentElement; d.dataset.embedded = 'studio'; d.dataset.theme = ${v}; try { localStorage.setItem('gas-theme', ${v}); } catch {} })();`;
}

/** Maps a request path to a file below `root`, or null if it would leave the folder. */
function resolveInside(root, urlPathname) {
  let rel;
  try { rel = decodeURIComponent(urlPathname); } catch { return null; }
  if (rel.includes('\0')) return null;
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(root, rel));
  return file.startsWith(root + path.sep) ? file : null;
}

module.exports = { TABS, THEMES, themeScript, resolveInside };
