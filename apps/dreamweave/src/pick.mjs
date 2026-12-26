// Pick page: a local web page (127.0.0.1 only) to pick or reject each image of a run. Picks go to picks.json.
// Images are served by manifest id, never by a path taken from the URL. Host and Origin headers must be local.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { readManifest, readPicks, setPick, exists } from './store.mjs';

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/;

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>dreamweave pick</title>
<style>
body{margin:0;font:14px system-ui,sans-serif;background:#1e1e22;color:#ddd}
header{position:sticky;top:0;background:#111;padding:10px 16px;display:flex;gap:16px;align-items:center;z-index:1}
header b{color:#fff}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;padding:12px}
.card{background:#2a2a30;border:4px solid transparent;border-radius:6px;padding:6px}
.card.pick{border-color:#2fc85a}.card.reject{border-color:#dc3232;opacity:.55}
.card img{width:100%;aspect-ratio:1;object-fit:contain;background:#585858;border-radius:4px;display:block}
.meta{margin:6px 0;font-size:12px;color:#aab;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meta b{color:#fff}
.prompt{font-size:11px;color:#889;height:3.6em;overflow:hidden}
.btns{display:flex;gap:6px;margin-top:6px}
button{flex:1;padding:6px;border:0;border-radius:4px;background:#444;color:#fff;cursor:pointer}
button.p:hover{background:#2a8f47}button.r:hover{background:#a33}
.err{color:#f88;padding:0 16px}
</style></head>
<body>
<header><b>dreamweave pick</b><span id="count"></span><span>keys: p pick, r reject, c clear</span></header>
<div class="err" id="err"></div>
<main id="grid"></main>
<script>
"use strict";
let state = { items: [], picks: {} };
const grid = document.getElementById("grid");
const err = document.getElementById("err");
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function count() {
  const vals = Object.values(state.picks);
  document.getElementById("count").textContent =
    vals.filter(v => v === "pick").length + " picked, " + vals.filter(v => v === "reject").length + " rejected, " + state.items.length + " images";
}
function render() {
  grid.textContent = "";
  for (const it of state.items) {
    const pick = state.picks[it.id] || null;
    const card = el("div", "card" + (pick ? " " + pick : ""));
    card.dataset.id = it.id;
    const img = el("img"); img.src = "/img/" + encodeURIComponent(it.id); img.alt = it.id; img.loading = "lazy";
    const meta = el("div", "meta"); meta.append(el("b", "", it.id), " seed " + it.seed + " " + it.status);
    const prompt = el("div", "prompt", it.prompt || "");
    const btns = el("div", "btns");
    const bp = el("button", "p", "Pick"); bp.onclick = () => setPick(it.id, pick === "pick" ? null : "pick");
    const br = el("button", "r", "Reject"); br.onclick = () => setPick(it.id, pick === "reject" ? null : "reject");
    btns.append(bp, br);
    card.append(img, meta, prompt, btns);
    grid.append(card);
  }
  count();
}
async function setPick(id, value) {
  err.textContent = "";
  try {
    const r = await fetch("/api/pick", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, pick: value }) });
    if (!r.ok) throw new Error(await r.text());
    if (value) state.picks[id] = value; else delete state.picks[id];
    render();
  } catch (e) { err.textContent = "Could not save: " + e.message; }
}
document.addEventListener("keydown", (ev) => {
  const card = document.activeElement && document.activeElement.closest && document.activeElement.closest(".card");
  if (!card || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const k = ev.key.toLowerCase();
  if (k === "p") setPick(card.dataset.id, "pick");
  else if (k === "r") setPick(card.dataset.id, "reject");
  else if (k === "c") setPick(card.dataset.id, null);
});
fetch("/api/items").then(r => r.json()).then(j => { state = j; render(); }).catch(e => { err.textContent = "Could not load: " + e.message; });
</script>
</body></html>
`;

function localHosts(port) {
  return {
    hosts: new Set([`127.0.0.1:${port}`, `localhost:${port}`]),
    origins: new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]),
  };
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
  });
  res.end(body);
}

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('request too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createPickServer({ dir: runDir }) {
  const dir = path.resolve(runDir);
  const server = http.createServer(async (req, res) => {
    try {
      const port = server.address()?.port ?? 0;
      const { hosts, origins } = localHosts(port);
      if (!hosts.has(req.headers.host ?? '')) return send(res, 403, '{"error":"bad host"}');
      if (req.headers.origin !== undefined && !origins.has(req.headers.origin)) return send(res, 403, '{"error":"bad origin"}');
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const manifest = await readManifest(dir);
      const itemOf = (id) => (ID_RE.test(id) ? manifest?.items?.[id] : undefined);

      if (req.method === 'GET' && url.pathname === '/') return send(res, 200, PAGE, 'text/html; charset=utf-8');

      if (req.method === 'GET' && url.pathname === '/api/items') {
        const picks = await readPicks(dir);
        const items = Object.values(manifest?.items ?? {}).map((it) => ({
          id: it.id, name: it.name, seed: it.seed, status: it.status, prompt: it.prompt,
        }));
        return send(res, 200, JSON.stringify({ items, picks }));
      }

      if (req.method === 'GET' && url.pathname.startsWith('/img/')) {
        const id = decodeURIComponent(url.pathname.slice(5));
        const it = itemOf(id);
        if (!it || it.status !== 'done') return send(res, 404, '{"error":"no such image"}');
        const file = path.join(dir, it.file);
        if (path.dirname(file) !== dir || !(await exists(file))) return send(res, 404, '{"error":"no such image"}');
        return send(res, 200, await readFile(file), 'image/png');
      }

      if (req.method === 'POST' && url.pathname === '/api/pick') {
        if (!(req.headers['content-type'] ?? '').startsWith('application/json')) return send(res, 415, '{"error":"json expected"}');
        const body = JSON.parse(await readBody(req));
        if (typeof body.id !== 'string' || !itemOf(body.id)) return send(res, 404, '{"error":"no such image"}');
        if (body.pick !== null && body.pick !== 'pick' && body.pick !== 'reject') return send(res, 400, '{"error":"pick must be pick, reject or null"}');
        const picks = await setPick(dir, body.id, body.pick);
        return send(res, 200, JSON.stringify({ ok: true, picks }));
      }

      if (['GET', 'POST'].includes(req.method)) return send(res, 404, '{"error":"not found"}');
      return send(res, 405, '{"error":"method not allowed"}');
    } catch (e) {
      return send(res, 500, JSON.stringify({ error: String(e.message ?? e).slice(0, 300) }));
    }
  });

  return {
    server,
    start(port = 0) {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => {
          const p = server.address().port;
          resolve({ port: p, url: `http://127.0.0.1:${p}/` });
        });
      });
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
