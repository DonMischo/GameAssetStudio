'use strict';
// Localhost bridge between an AI helper (stdio MCP script) and the running app.
// Safety, because this is a kids' app:
//  - OFF by default; the grown-up/kid switches it on in the app.
//  - binds 127.0.0.1 only, on a random port
//  - every connection must present a random per-session token (stored in a
//    file only the current user can read)
//  - browsers can't connect: connections that carry an Origin header are refused
//  - requests time out; payloads are size-limited

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { WebSocketServer } = require('ws');

const MAX_PAYLOAD = 8 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

class BridgeServer {
  /**
   * @param {{dir: string, dispatch: (method: string, params: any) => Promise<any>, onStatus?: (s: any) => void}} opts
   */
  constructor(opts) {
    this.dir = opts.dir;
    this.dispatch = opts.dispatch;
    this.onStatus = opts.onStatus || (() => {});
    this.wss = null;
    this.port = null;
    this.token = null;
    this.clients = new Set();
    this.file = path.join(this.dir, 'bridge.json');
  }

  status() {
    return { enabled: !!this.wss, clients: this.clients.size, port: this.port };
  }

  async enable() {
    if (this.wss) return this.status();
    this.token = crypto.randomBytes(24).toString('hex');
    await new Promise((resolve, reject) => {
      const wss = new WebSocketServer({
        host: '127.0.0.1',
        port: 0,
        maxPayload: MAX_PAYLOAD,
        verifyClient: (info) => !info.origin, // refuse browsers
      });
      wss.once('listening', () => { this.wss = wss; this.port = wss.address().port; resolve(); });
      wss.once('error', reject);
      wss.on('connection', (ws) => this.onConnection(ws));
    });
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify({ port: this.port, token: this.token, pid: process.pid }), { mode: 0o600 });
    this.onStatus(this.status());
    return this.status();
  }

  async disable() {
    const wss = this.wss;
    this.wss = null;
    for (const c of this.clients) { try { c.close(); } catch { /* ignore */ } }
    this.clients.clear();
    try { fs.rmSync(this.file, { force: true }); } catch { /* ignore */ }
    this.port = null;
    this.token = null;
    if (wss) await new Promise((r) => wss.close(() => r()));
    this.onStatus(this.status());
    return this.status();
  }

  onConnection(ws) {
    let authed = false;
    const timer = setTimeout(() => { if (!authed) ws.close(4001, 'auth timeout'); }, 5000);
    ws.on('message', async (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return ws.close(4002, 'bad json'); }
      if (!authed) {
        const a = Buffer.from(String(msg.token ?? ''));
        const b = Buffer.from(this.token ?? '');
        if (msg.type === 'auth' && a.length === b.length && crypto.timingSafeEqual(a, b)) {
          authed = true; clearTimeout(timer); this.clients.add(ws);
          ws.send(JSON.stringify({ type: 'ready' }));
          this.onStatus(this.status());
        } else ws.close(4003, 'bad token');
        return;
      }
      const { id, method, params } = msg;
      if (typeof method !== 'string') return;
      try {
        const result = await Promise.race([
          this.dispatch(method, params),
          new Promise((_, rej) => setTimeout(() => rej(new Error('The app took too long to answer.')), TIMEOUT_MS)),
        ]);
        ws.send(JSON.stringify({ id, ok: true, result }));
      } catch (e) {
        ws.send(JSON.stringify({ id, ok: false, error: e && e.message ? e.message : String(e) }));
      }
    });
    ws.on('close', () => { clearTimeout(timer); if (this.clients.delete(ws)) this.onStatus(this.status()); });
    ws.on('error', () => {});
  }
}

module.exports = { BridgeServer };
