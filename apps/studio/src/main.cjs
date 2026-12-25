'use strict';
// GameAssetStudio: one window, a tab bar on top, one isolated web view per app below.
// Each app keeps its own page, preload, origin (custom scheme), storage partition and permissions;
// this file only hosts them and answers the IPC calls their preloads make.
const { app, BrowserWindow, WebContentsView, ipcMain, protocol, session, shell, Menu, dialog, net } = require('electron');
const path = require('node:path');
const fsp = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { TABS, THEMES, themeScript, resolveInside } = require('./tabs.cjs');
const { BridgeServer } = require('../../wondervfx/electron/bridge-server.cjs');

const SMOKE = process.env.STUDIO_SMOKE === '1';
const BAR = 54;                                                      // height of the tab bar in px
const RES = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', 'bundle');
const appDir = (id) => path.join(RES, 'apps', id);

protocol.registerSchemesAsPrivileged(TABS.map((t) => ({ scheme: t.scheme, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } })));

let win = null;
let current = null;
let theme = 'weave';                // set by the tab bar, applied to every view
const views = new Map();            // tab id -> WebContentsView, created on first visit and kept alive
const consoleErrors = new Map();    // tab id -> [message]
const prepared = new Set();

if (!SMOKE && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

// ---------------------------------------------------------------- views
function prepareSession(t) {
  const ses = session.fromPartition('persist:gas-' + t.id);
  if (prepared.has(t.id)) return ses;
  prepared.add(t.id);
  const root = path.join(appDir(t.id), 'dist');
  ses.protocol.handle(t.scheme, async (req) => {
    const file = resolveInside(root, new URL(req.url).pathname);
    if (!file) return new Response('forbidden', { status: 403 });
    const r = await net.fetch(pathToFileURL(file).toString());
    if (!t.csp) return r;
    const headers = new Headers(r.headers);
    headers.set('Content-Security-Policy', t.csp);
    return new Response(r.body, { status: r.status, statusText: r.statusText, headers });
  });
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(t.perms.includes(perm)));
  ses.setPermissionCheckHandler((_wc, perm) => t.perms.includes(perm));
  return ses;
}

function ensureView(id) {
  let view = views.get(id);
  if (view) return view;
  const t = TABS.find((x) => x.id === id);
  view = new WebContentsView({
    webPreferences: {
      session: prepareSession(t),
      preload: t.preload ? path.join(appDir(id), 'preload.cjs') : undefined,
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
      backgroundThrottling: false,                                   // WonderVFX answers its AI helper while another tab is shown
      autoplayPolicy: t.autoplay ? 'no-user-gesture-required' : 'document-user-activation-required',
    },
  });
  view.setBackgroundColor(THEMES[theme]);
  const wc = view.webContents;
  wc.on('dom-ready', () => { void wc.executeJavaScript(themeScript(theme)).catch(() => {}); });
  consoleErrors.set(id, []);
  wc.on('console-message', (event) => { const e = event.level !== undefined ? event : { level: 0, message: '' }; if (e.level === 'error' || e.level === 3) consoleErrors.get(id).push(String(event.message)); });
  wc.on('did-fail-load', (_e, code, desc) => consoleErrors.get(id).push(`load failed ${code} ${desc}`));
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(t.scheme + '://')) e.preventDefault(); });
  wc.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  wc.on('before-input-event', shortcuts);
  views.set(id, view);
  void wc.loadURL(`${t.scheme}://app/index.html`);
  return view;
}

function layout() {
  if (!win || win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  for (const v of views.values()) v.setBounds({ x: 0, y: BAR, width: w, height: Math.max(0, h - BAR) });
}

function select(id) {
  if (!TABS.some((t) => t.id === id)) return false;
  const view = ensureView(id);
  if (!win.contentView.children.includes(view)) win.contentView.addChildView(view);
  for (const [k, v] of views) v.setVisible(k === id);               // hidden, not collapsed: WonderVFX measures its canvas
  current = id;
  layout();
  view.webContents.focus();
  win.webContents.send('studio:selected', id);
  return true;
}

function shortcuts(e, input) {
  if (input.type !== 'keyDown' || !input.control || input.alt) return;
  const n = Number(input.key);
  if (n >= 1 && n <= TABS.length) { select(TABS[n - 1].id); e.preventDefault(); }
  else if (input.key === 'Tab') {
    const i = TABS.findIndex((t) => t.id === current);
    select(TABS[(i + (input.shift ? TABS.length - 1 : 1)) % TABS.length].id); e.preventDefault();
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 980, minHeight: 640, backgroundColor: '#0f0b24', title: 'GameAssetStudio', icon: path.join(RES, 'shell', 'icons', 'app.png'),
    webPreferences: { preload: path.join(RES, 'shell', 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true },
  });
  win.setMenuBarVisibility(false);
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('before-input-event', shortcuts);
  win.on('resize', layout);
  // PixelWeave saves about a second after a change: let it write the last ones before the window goes
  let closing = false;
  win.on('close', (e) => {
    const wc = views.get('pixelweave')?.webContents;
    if (!wc || wc.isDestroyed()) return;
    e.preventDefault();
    if (closing) return;
    closing = true;
    const w = win, saved = wc.executeJavaScript('window.__pixelweaveFlush?.()').catch(() => {});
    void Promise.race([saved, new Promise((r) => setTimeout(r, 5000))]).then(() => w.destroy());
  });
  win.on('closed', () => { win = null; });
  void win.loadFile(path.join(RES, 'shell', 'index.html')).then(() => select(process.env.STUDIO_START || TABS[0].id));
}

// ---------------------------------------------------------------- IPC
const fromView = (e, id) => views.get(id)?.webContents === e.sender;
const only = (id, fn) => async (e, ...a) => { if (!fromView(e, id)) throw new Error('not allowed'); return fn(...a); };

ipcMain.handle('studio:tabs', (e) => { if (e.sender !== win?.webContents) throw new Error('not allowed'); return { tabs: TABS.map(({ id, title, hint }) => ({ id, title, hint })), current, version: app.getVersion() }; });
ipcMain.handle('studio:theme', (e, id) => {
  if (e.sender !== win?.webContents) throw new Error('not allowed');
  const script = themeScript(String(id));
  if (!script) return false;
  theme = String(id);
  win.setBackgroundColor(THEMES[theme]);
  for (const v of views.values()) { v.setBackgroundColor(THEMES[theme]); if (!v.webContents.isLoading()) void v.webContents.executeJavaScript(script).catch(() => {}); }
  return true;
});
ipcMain.handle('studio:select', (e, id) => { if (e.sender !== win?.webContents) throw new Error('not allowed'); return select(String(id)); });

// PixelWeave: projects are plain .pixelweave files in the same folder the standalone app and its MCP server use
const projectsDir = () => process.env.PIXELWEAVE_PROJECTS || path.join(app.getPath('appData'), 'PixelWeave', 'projects');
const safeName = (f) => (/^\d{1,9}\.pixelweave$/.test(String(f)) ? String(f) : null);
const pwDir = async () => { const d = projectsDir(); await fsp.mkdir(d, { recursive: true }); return d; };
const pw = (fn) => only('pixelweave', fn);
ipcMain.handle('projects:list', pw(async () => (await fsp.readdir(await pwDir())).filter(safeName)));
ipcMain.handle('projects:read', pw(async (f) => { if (!safeName(f)) return null; try { return await fsp.readFile(path.join(await pwDir(), f), 'utf8'); } catch { return null; } }));
ipcMain.handle('projects:write', pw(async (f, text) => {
  if (!safeName(f) || typeof text !== 'string' || text.length > 64 * 1024 * 1024) throw new Error('bad project file');
  const p = path.join(await pwDir(), f);
  await fsp.writeFile(p + '.tmp', text, 'utf8'); await fsp.rename(p + '.tmp', p);
}));
ipcMain.handle('projects:remove', pw(async (f) => { if (safeName(f)) await fsp.rm(path.join(await pwDir(), f), { force: true }); }));
ipcMain.handle('projects:dir', pw(async () => projectsDir()));
ipcMain.handle('lospec', pw(async (slug) => {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(String(slug))) return null;
  const r = await fetch(`https://lospec.com/palette-list/${slug}.json`);
  return r.ok ? r.json() : null;
}));
ipcMain.handle('info', pw(async () => ({ script: path.join(appDir('pixelweave'), 'mcp', 'server.mjs'), projects: projectsDir(), version: app.getVersion() })));

// WonderVFX: the AI-helper bridge (same folder and protocol as the standalone app, so its MCP script finds it)
const bridgeDir = () => process.env.STUDIO_WONDERVFX_DIR || path.join(app.getPath('appData'), 'WonderVFX');
let nextId = 1;
const pending = new Map();
const bridge = new BridgeServer({
  dir: bridgeDir(),
  onStatus: (s) => { const v = views.get('wondervfx'); if (v && !v.webContents.isDestroyed()) v.webContents.send('bridge:status', s); },
  dispatch: (method, params) => new Promise((resolve, reject) => {
    const v = views.get('wondervfx');
    if (!v || v.webContents.isDestroyed()) return reject(new Error('The WonderVFX tab is not open.'));
    const id = nextId++;
    pending.set(id, { resolve, reject });
    v.webContents.send('bridge:request', { id, method, params });
  }),
});
ipcMain.on('bridge:reply', (e, { id, ok, payload }) => {
  if (!fromView(e, 'wondervfx')) return;
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  ok ? p.resolve(payload) : p.reject(new Error(String(payload)));
});
ipcMain.handle('bridge:setEnabled', only('wondervfx', async (on) => (on ? bridge.enable() : bridge.disable())));
ipcMain.handle('bridge:status', only('wondervfx', async () => bridge.status()));
ipcMain.handle('bridge:info', only('wondervfx', async () => ({ script: path.join(appDir('wondervfx'), 'mcp', 'server.mjs'), dir: bridgeDir(), version: app.getVersion() })));

// PaletteKit: the model/palette work runs here; the page never sees a file path
const pk = { glb: null };
const kit = () => Promise.all([import('../../palettekit/src/apply.mjs'), import('../../palettekit/src/palette.mjs')]).then(([a, p]) => ({ ...a, ...p }));
const fail = (e) => ({ error: String((e && e.message) || e) });
const palettekit = {
  async open() {
    const r = await dialog.showOpenDialog(win, { title: 'Open a model', filters: [{ name: 'glTF binary', extensions: ['glb'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    pk.glb = r.filePaths[0];
    const file = path.basename(pk.glb);
    try { return { file, palette: await (await kit()).extract(pk.glb) }; } catch (e) { return { file, palette: null, ...fail(e) }; }
  },
  async loadPalette() {
    const r = await dialog.showOpenDialog(win, { title: 'Open a palette', filters: [{ name: 'Palette', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    try { const p = JSON.parse(await fsp.readFile(r.filePaths[0], 'utf8')); (await kit()).checkPalette(p); return { palette: p }; } catch (e) { return fail(e); }
  },
  async savePalette(palette) {
    try {
      (await kit()).checkPalette(palette);
      const r = await dialog.showSaveDialog(win, { title: 'Save the palette', defaultPath: 'palette.json', filters: [{ name: 'Palette', extensions: ['json'] }] });
      if (r.canceled || !r.filePath) return null;
      await fsp.writeFile(r.filePath, JSON.stringify(palette, null, 2) + '\n');
      return { saved: r.filePath };
    } catch (e) { return fail(e); }
  },
  async preview(palette) {
    try { const k = await kit(); k.checkPalette(palette); return { png: Buffer.from(k.renderPalette(palette)).toString('base64') }; } catch (e) { return fail(e); }
  },
  async apply(palette) {
    if (!pk.glb) return { error: 'Open a model first.' };
    try {
      const k = await kit();
      k.checkPalette(palette);
      const base = path.basename(pk.glb, path.extname(pk.glb));
      const r = await dialog.showSaveDialog(win, { title: 'Save the recoloured model', defaultPath: path.join(path.dirname(pk.glb), `${base}.palette.glb`), filters: [{ name: 'glTF binary', extensions: ['glb'] }] });
      if (r.canceled || !r.filePath) return null;
      if (path.resolve(r.filePath) === path.resolve(pk.glb)) return { error: 'Choose a new file name: the original model is not overwritten.' };
      return { ...(await k.apply(pk.glb, palette, r.filePath)), saved: r.filePath };
    } catch (e) { return fail(e); }
  },
};
for (const [name, fn] of Object.entries(palettekit)) ipcMain.handle('pk:' + name, only('palettekit', fn));

// ---------------------------------------------------------------- start
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  if (SMOKE) require('./smoke.cjs').run({ app, win: () => win, TABS, ensureView, select, consoleErrors, kit, bridgeDir, projectsDir, RES, path });
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { void bridge.disable(); app.quit(); });
app.on('before-quit', () => { void bridge.disable(); });
