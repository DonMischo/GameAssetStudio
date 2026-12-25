'use strict';
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

const DEV_URL = process.env.PIXELWEAVE_DEV_URL || '';
let win = null;
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

// Projects are plain .pixelweave JSON files; the MCP server reads the same folder.
const projectsDir = () => process.env.PIXELWEAVE_PROJECTS || path.join(app.getPath('userData'), 'projects');
const safeName = (f) => (/^\d{1,9}\.pixelweave$/.test(String(f)) ? String(f) : null);
async function dir() { const d = projectsDir(); await fs.mkdir(d, { recursive: true }); return d; }

ipcMain.handle('projects:list', async () => (await fs.readdir(await dir())).filter(safeName));
ipcMain.handle('projects:read', async (_e, f) => {
  if (!safeName(f)) return null;
  try { return await fs.readFile(path.join(await dir(), f), 'utf8'); } catch { return null; }
});
ipcMain.handle('projects:write', async (_e, f, text) => {
  if (!safeName(f) || typeof text !== 'string' || text.length > 64 * 1024 * 1024) throw new Error('bad project file');
  const p = path.join(await dir(), f);
  await fs.writeFile(p + '.tmp', text, 'utf8'); await fs.rename(p + '.tmp', p); // atomic: no half-written project
});
ipcMain.handle('projects:remove', async (_e, f) => { if (safeName(f)) await fs.rm(path.join(await dir(), f), { force: true }); });
ipcMain.handle('projects:dir', () => projectsDir());
ipcMain.handle('lospec', async (_e, slug) => {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(String(slug))) return null;
  const r = await fetch(`https://lospec.com/palette-list/${slug}.json`);
  return r.ok ? r.json() : null;
});
ipcMain.handle('info', () => {
  const script = app.isPackaged ? path.join(process.resourcesPath, 'mcp', 'server.mjs') : path.join(app.getAppPath(), 'mcp', 'server.mjs');
  return { script, projects: projectsDir(), version: app.getVersion() };
});

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600, backgroundColor: '#0f0b24', title: 'PixelWeave', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true },
  });
  if (DEV_URL) win.loadURL(DEV_URL); else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://') && !(DEV_URL && url.startsWith(DEV_URL))) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  // PixelWeave saves about a second after a change: let it write the last ones before the window goes
  let closing = false;
  win.on('close', (e) => {
    const wc = win.webContents;
    e.preventDefault();
    if (closing) return;
    closing = true;
    const w = win, saved = wc.executeJavaScript('window.__pixelweaveFlush?.()').catch(() => {});
    void Promise.race([saved, new Promise((r) => setTimeout(r, 5000))]).then(() => w.destroy());
  });
  win.on('closed', () => { win = null; });
}
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
