'use strict';
// Headless self-test (STUDIO_SMOKE=1): visits every tab, checks that the app really works (not just that a page loaded),
// saves a screenshot per tab and exits 0 or 1. Used by `npm run smoke` and by CI.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(ctx) {
  const { app, TABS, ensureView, select, consoleErrors, kit, RES, path } = ctx;
  const out = process.env.STUDIO_SMOKE_OUT || path.join(os.tmpdir(), 'gameassetstudio-smoke');
  await fsp.mkdir(out, { recursive: true });
  const report = {}, problems = [];
  const fail = (m) => { problems.push(m); console.log('FAIL', m); };
  // screenshots are for people to look at; a locked screen or sleeping display cannot produce them, which is not a failure of the app
  const shot = async (wc, name) => { try { fs.writeFileSync(path.join(out, name + '.png'), (await wc.capturePage()).toPNG()); } catch (e) { (report.noScreenshots ??= []).push(name + ': ' + e.message); } };
  const timeout = setTimeout(() => { console.log('smoke timeout'); app.exit(1); }, 120000);

  const probes = {
    async pixelweave(wc) {
      const r = await wc.executeJavaScript(`(async () => {
        const api = window.pixelweave;
        const file = '987654321.pixelweave';
        await api.projects.write(file, JSON.stringify({ format: 'pixelweave', version: 1, id: 987654321, name: 'smoke', daten: {}, vorschau: '', aktualisiert_am: 0 }));
        const back = await api.projects.read(file);
        const listed = (await api.projects.list()).includes(file);
        await api.projects.remove(file);
        const gone = (await api.projects.read(file)) === null;
        return { electron: api.isElectron === true, roundTrip: !!back && listed && gone, heading: document.body.innerText.includes('PixelWeave'), buttons: document.querySelectorAll('button').length };
      })()`);
      if (!r.electron || !r.roundTrip || !r.heading || r.buttons < 5) fail('pixelweave probe ' + JSON.stringify(r));
      return r;
    },
    async palettekit(wc) {
      const ui = await wc.executeJavaScript(`({ api: typeof window.palettekit?.open, strips: !!document.getElementById('strips'), title: document.querySelector('h1')?.textContent })`);
      const fixture = path.join(RES, 'fixtures', 'truhe.glb');
      const k = await kit();
      const palette = await k.extract(fixture);
      palette.strips[0].color = '#ff0000';
      const png = k.renderPalette(palette);
      const dst = path.join(out, 'truhe.palette.glb');
      const res = await k.apply(fixture, palette, dst);
      const size = (await fsp.stat(dst)).size;
      const r = { ...ui, strips: palette.strips.length, png: png.length, glbBytes: size, materials: res.materials };
      if (ui.api !== 'function' || !ui.strips || ui.title !== 'PaletteKit' || !palette.strips.length || size < 1000 || png.length < 100) fail('palettekit probe ' + JSON.stringify(r));
      return r;
    },
    async wondervfx(wc) {
      const pre = await wc.executeJavaScript(`(async () => ({ hasApp: !!window.__wondervfx, canvas: !!document.querySelector('canvas'), st: await window.wondervfx.bridge.setEnabled(true), info: await window.wondervfx.bridge.info() }))()`);
      if (!pre.hasApp || !pre.canvas || !pre.st.enabled || !pre.st.port) { fail('wondervfx probe ' + JSON.stringify(pre)); return pre; }
      const info = JSON.parse(fs.readFileSync(path.join(ctx.bridgeDir(), 'bridge.json'), 'utf8'));
      const WebSocket = require('ws');
      const ws = new WebSocket('ws://127.0.0.1:' + pre.st.port);
      const ask = (id, method, params) => new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(method + ' timeout')), 20000);
        const on = (raw) => { const m = JSON.parse(raw.toString()); if (m.id === id) { clearTimeout(t); ws.off('message', on); resolve(m); } };
        ws.on('message', on); ws.send(JSON.stringify({ id, method, params }));
      });
      await new Promise((resolve, reject) => {
        ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: info.token })));
        ws.on('message', (raw) => { if (JSON.parse(raw.toString()).type === 'ready') resolve(); });
        ws.on('error', reject);
      });
      const added = await ask(1, 'apply_ops', { ops: [{ op: 'addLayer', shape: 'heart', name: 'Smoke heart' }] });
      const shot = await ask(2, 'screenshot', {});
      const bake = await ask(3, 'bake_sprite_sheet', { frames: 4, size: 32, matte: 'alpha', name: 'smoke' });
      ws.close();
      const layer = await wc.executeJavaScript(`window.__wondervfx.app.store.doc.layers.some((l) => l.name === 'Smoke heart')`);
      await wc.executeJavaScript(`window.wondervfx.bridge.setEnabled(false)`);
      const r = { bridgePort: pre.st.port, script: pre.info.script, shotBytes: shot.result?.png_base64?.length, bakeBytes: bake.result?.png_base64?.length, layer };
      if (!added.ok || !shot.ok || !bake.ok || !layer || r.shotBytes < 1000 || r.bakeBytes < 200 || !fs.existsSync(pre.info.script)) fail('wondervfx probe ' + JSON.stringify({ ...r, added: added.error, shot: shot.error, bake: bake.error, scriptExists: fs.existsSync(pre.info.script) }));
      return r;
    },
    async synthforge(wc) {
      await sleep(2000);
      const r = await wc.executeJavaScript(`(async () => {
        document.getElementById('sfxGo').click();
        for (let i = 0; i < 100 && !document.getElementById('sfxInfo').textContent; i++) await new Promise((r) => setTimeout(r, 100));
        // the MP3/OGG export compiles WebAssembly: the tab's CSP must allow it (an empty module is enough to tell)
        const wasm = await WebAssembly.compile(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0])).then(() => true, (e) => String(e));
        return { title: document.title, worker: typeof Worker, nav: document.querySelectorAll('button.nav').length, patches: Number(document.getElementById('bankCount').textContent), sfx: document.getElementById('sfxInfo').textContent, wasm, exportFormats: document.getElementById('expFormat').options.length };
      })()`);
      if (r.nav < 3 || r.patches < 1024 || !/Hz/.test(r.sfx) || r.wasm !== true || r.exportFormats < 5) fail('synthforge probe ' + JSON.stringify(r));
      return r;
    },
  };

  try {
    for (const t of TABS) {
      select(t.id);
      const wc = ensureView(t.id).webContents;
      for (let i = 0; i < 200 && wc.isLoading(); i++) await sleep(100);
      await sleep(1500);
      report[t.id] = await probes[t.id](wc);
      await shot(wc, t.id);
      const errs = consoleErrors.get(t.id) || [];
      if (errs.length) fail(`${t.id} console errors: ${errs.slice(0, 3).join(' | ')}`);
    }
    // the tab bar itself
    const bar = await ctx.win().webContents.executeJavaScript(`[...document.querySelectorAll('.tab')].map((b) => b.querySelector('b').textContent + ':' + b.getAttribute('aria-selected'))`);
    report.tabBar = bar;
    if (bar.length !== TABS.length || bar.filter((x) => x.endsWith(':true')).length !== 1) fail('tab bar ' + JSON.stringify(bar));
    await shot(ctx.win().webContents, 'window');
    // the tab bar's theme picker restyles every tab (EGE, the light one, shows missed colours best); then the old choice comes back
    const pick = (id) => ctx.win().webContents.executeJavaScript(`(() => { const p = document.getElementById('theme'); const old = p.value; p.value = ${JSON.stringify(id)}; p.dispatchEvent(new Event('change')); return old; })()`);
    const before = await pick('ege');
    await new Promise((r) => setTimeout(r, 400));
    report.theme = {};
    for (const t of TABS) {
      const wc = ensureView(t.id).webContents;
      const s = await wc.executeJavaScript(`(() => { const d = document.documentElement, p = document.querySelector('.theme-pick'); return { theme: d.dataset.theme, embedded: d.dataset.embedded, bg: getComputedStyle(document.body).backgroundColor, pickerHidden: !p || getComputedStyle(p).display === 'none' }; })()`);
      report.theme[t.id] = s;
      if (s.theme !== 'ege' || s.embedded !== 'studio' || !s.pickerHidden) fail(`${t.id} theme not applied: ${JSON.stringify(s)}`);
      select(t.id); await new Promise((r) => setTimeout(r, 150)); await shot(wc, t.id + '-ege');
    }
    await pick(before);
  } catch (e) { fail(String((e && e.stack) || e)); }
  clearTimeout(timeout);
  console.log(problems.length ? 'SMOKE FAILED' : 'SMOKE OK', JSON.stringify(report));
  app.exit(problems.length ? 1 : 0);
}

module.exports = { run };
