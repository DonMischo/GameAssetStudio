'use strict';
const { app, BrowserWindow, ipcMain, Menu, shell, session } = require('electron');
const path = require('node:path');
const { BridgeServer } = require('./bridge-server.cjs');

const DEV_URL = process.env.WONDERVFX_DEV_URL || '';
let win = null;
let nextId = 1;
const pending = new Map();

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

const bridge = new BridgeServer({
  dir: app.getPath('userData'),
  onStatus: (s) => { if (win && !win.isDestroyed()) win.webContents.send('bridge:status', s); },
  // relay a request from the MCP script to the renderer, wait for its reply
  dispatch: (method, params) => new Promise((resolve, reject) => {
    if (!win || win.isDestroyed()) return reject(new Error('The WonderVFX window is closed.'));
    const id = nextId++;
    pending.set(id, { resolve, reject });
    win.webContents.send('bridge:request', { id, method, params });
  }),
});

ipcMain.on('bridge:reply', (_e, { id, ok, payload }) => {
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  ok ? p.resolve(payload) : p.reject(new Error(String(payload)));
});
ipcMain.handle('bridge:setEnabled', async (_e, on) => (on ? bridge.enable() : bridge.disable()));
ipcMain.handle('bridge:status', () => bridge.status());
ipcMain.handle('bridge:info', () => {
  const script = app.isPackaged ? path.join(process.resourcesPath, 'mcp', 'server.mjs') : path.join(app.getAppPath(), 'mcp', 'server.mjs');
  return { script, dir: app.getPath('userData'), version: app.getVersion() };
});

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600,
    backgroundColor: '#0f0b24', title: 'WonderVFX', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
    },
  });
  if (DEV_URL) win.loadURL(DEV_URL); else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  // never navigate away from the app, open links in the real browser
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://') && !(DEV_URL && url.startsWith(DEV_URL))) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.on('closed', () => { win = null; void bridge.disable(); });
  if (process.env.WONDERVFX_SMOKE) {
    win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) smokeLog.push(msg); if (level >= 3) smokeErrors.push(msg); });
    win.webContents.once('did-finish-load', () => void smoke());
  }
}

// Headless self-test used by CI and by me: boots the real window, checks that
// something is drawn, and does a full AI-bridge round trip through preload + IPC.
const smokeLog = [], smokeErrors = [];
async function smoke() {
  const fail = (m) => { console.error('SMOKE FAIL: ' + m + (smokeLog.length ? ' | renderer said: ' + smokeLog.slice(0, 5).join(' // ').slice(0, 900) : '')); app.exit(1); };
  const errors = smokeErrors;
  try {
    await new Promise((r) => setTimeout(r, 2500));
    const probe = await win.webContents.executeJavaScript(`(async () => {
      const sw = window.__wondervfx; if (!sw) return { err: 'no app' };
      const c = document.querySelector('canvas.stage-canvas');
      sw.app.playing = false; sw.app.t = 0.9; sw.app.renderAt(0.9);
      const d = c.toDataURL('image/png');
      return { layers: sw.app.store.doc.layers.length, canvas: [c.width, c.height], pngLen: d.length, electron: !!window.wondervfx?.isElectron };
    })()`);
    if (probe.err) return fail(probe.err);
    if (!probe.electron || probe.layers < 1 || probe.pngLen < 4000) return fail('unexpected state ' + JSON.stringify(probe));
    // language chunks must load from file:// under the CSP (setLang silently falls back to English otherwise)
    await win.webContents.executeJavaScript("localStorage.setItem('wondervfx.lang','fr')");
    const reloaded = new Promise((r) => win.webContents.once('did-finish-load', r));
    win.webContents.reload();
    await reloaded;
    await new Promise((r) => setTimeout(r, 2500));
    const lang = await win.webContents.executeJavaScript(`({ lang: document.documentElement.lang, tip: document.querySelector('button.fun')?.title, sel: document.querySelector('select.langsel')?.value })`);
    if (lang.lang !== 'fr' || lang.sel !== 'fr' || !lang.tip || lang.tip === 'Add a random surprise!') return fail('French did not load: ' + JSON.stringify(lang));
    await win.webContents.executeJavaScript("localStorage.removeItem('wondervfx.lang')");
    probe.lang = lang;
    // bridge round trip
    const pre = await win.webContents.executeJavaScript(`(async () => {
      const b = window.wondervfx.bridge;
      const info = await b.info();
      const st = await b.setEnabled(true);
      let clip = 'n/a';
      try { await navigator.clipboard.writeText('wondervfx'); clip = 'ok'; } catch (e) { clip = String(e); }
      return { info, st, clip };
    })()`, true);
    if (!require('node:fs').existsSync(pre.info.script)) return fail('MCP script missing at ' + pre.info.script);
    if (!pre.st.enabled || !pre.st.port) return fail('bridge did not enable via preload: ' + JSON.stringify(pre.st));
    if (pre.clip !== 'ok') return fail('clipboard blocked: ' + pre.clip);
    const st = pre.st;
    const info = JSON.parse(require('node:fs').readFileSync(path.join(app.getPath('userData'), 'bridge.json'), 'utf8'));
    const ws = new (require('ws'))('ws://127.0.0.1:' + st.port);
    const reply = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('bridge timeout')), 10000);
      ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: info.token })));
      ws.on('message', (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.type === 'ready') ws.send(JSON.stringify({ id: 1, method: 'apply_ops', params: { ops: [{ op: 'addLayer', shape: 'heart', name: 'Smoke heart' }] } }));
        else if (m.id === 1) { clearTimeout(t); resolve(m); }
      });
      ws.on('error', reject);
    });
    if (!reply.ok) return fail('bridge: ' + reply.error);
    const shot = await new Promise((resolve, reject) => {
      ws.send(JSON.stringify({ id: 2, method: 'screenshot', params: {} }));
      const t = setTimeout(() => reject(new Error('shot timeout')), 10000);
      ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id === 2) { clearTimeout(t); resolve(m); } });
    });
    if (!shot.ok || !shot.result.png_base64 || shot.result.png_base64.length < 2000) return fail('screenshot bad');
    const after = await win.webContents.executeJavaScript('window.__wondervfx.app.store.doc.layers.some(l => l.name === "Smoke heart")');
    if (!after) return fail('AI edit did not land in the document');
    if (errors.length) return fail('console errors: ' + errors.join(' | '));
    ws.close();
    const off = await win.webContents.executeJavaScript('window.wondervfx.bridge.setEnabled(false)');
    if (off.enabled || require('node:fs').existsSync(path.join(app.getPath('userData'), 'bridge.json'))) return fail('bridge did not switch off cleanly');
    console.log('SMOKE OK ' + JSON.stringify({ ...probe, aiLayerAdded: true, shotBytes: shot.result.png_base64.length, mcpScript: pre.info.script, clipboard: pre.clip }));
    app.exit(0);
  } catch (e) { fail(String(e && e.stack || e)); }
}

app.whenReady().then(() => {
  // deny everything except copying to the clipboard (Share / Helper 'Copy' buttons)
  const allowed = (perm) => perm === 'clipboard-sanitized-write';
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(allowed(perm)));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => allowed(perm));
  if (process.env.WONDERVFX_PRINT_USERDATA) { console.log('USERDATA ' + app.getPath('userData')); app.exit(0); return; }
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { void bridge.disable(); if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { void bridge.disable(); });
