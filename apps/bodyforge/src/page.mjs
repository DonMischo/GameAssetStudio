// The slider page: a small local web server (this machine only) for ui/index.html.
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openedKit, probe, VERSION } from './build.mjs';
import { getJob, startBuild, summary } from './jobs.mjs';
import { DETAIL, HAIR, lint, UNDERWEAR } from './recipe.mjs';
import { describe, ETHNICITIES, GROUPS, SLIDERS } from './sliders.mjs';
import { catalogue, FABRICS, FITS } from './wear.mjs';

const UI = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'ui', 'index.html');
const RECIPES = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'recipes');
// the page computes the live view itself, with the same modules the build uses
const MODULES = { '/live.mjs': join(dirname(UI), 'live.mjs'), ...Object.fromEntries(['shape', 'recipe', 'sliders', 'targets', 'wear', 'props'].map((n) => [`/src/${n}.mjs`, resolve(dirname(fileURLToPath(import.meta.url)), `${n}.mjs`)])) };

function body(req, limit = 1 << 20) {
  return new Promise((done, reject) => {
    let size = 0;
    const parts = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) reject(new Error('too large'));
      else parts.push(c);
    });
    req.on('end', () => {
      try {
        done(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'));
      } catch {
        reject(new Error('not JSON'));
      }
    });
    req.on('error', reject);
  });
}

export function startPage({ port = 4707, out, blender, launcher } = {}) {
  let assets = null;
  let assetsError = null;
  let kit = null;
  const ready = probe({ blender, launcher }).then(
    (p) => {
      assets = p;
      kit = openedKit(p); // null: no live view; building still works
    },
    (e) => {
      assetsError = e.message;
    },
  );
  const server = http.createServer(async (req, res) => {
    const json = (code, value) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(value));
    };
    try {
      // only this machine, and only pages served from here, may talk to it
      const host = (req.headers.host ?? '').replace(/:\d+$/, '');
      if (!['127.0.0.1', 'localhost'].includes(host)) return json(403, { error: 'local only' });
      if (req.method === 'POST' && (req.headers.origin ? new URL(req.headers.origin).host !== req.headers.host : false)) return json(403, { error: 'local only' });
      const url = new URL(req.url, 'http://x');
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(readFileSync(UI));
      }
      if (req.method === 'GET' && url.pathname === '/api/catalog') {
        await ready;
        const example = (n) => JSON.parse(readFileSync(join(RECIPES, `${n}.json`), 'utf8'));
        return json(200, {
          version: VERSION,
          groups: GROUPS,
          sliders: SLIDERS.map(describe),
          ethnicities: ETHNICITIES,
          detail: DETAIL,
          hair: HAIR,
          underwear: UNDERWEAR,
          out,
          live: Boolean(kit),
          garments: catalogue(),
          fits: Object.keys(FITS),
          fabrics: Object.keys(FABRICS),
          assets: assets?.mpfb ? { skins: assets.skins, eyes: assets.eyes, brows: assets.brows, clothes: assets.clothes, hair: assets.hair, blender: assets.version } : null,
          problem: assetsError ?? (assets && !assets.mpfb ? 'The MPFB add-on is not installed in Blender. Install it with the asset packs "makehuman system assets" and "skins", then start BodyForge again.' : null),
          examples: ['lean', 'heavy', 'muscular', 'old', 'woman', 'pullover', 'tshirt', 'leggings', 'lingerie', 'caped', 'rider'].filter((n) => existsSync(join(RECIPES, `${n}.json`))).map((n) => example(n)),
        });
      }
      if (req.method === 'GET' && MODULES[url.pathname]) {
        res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(readFileSync(MODULES[url.pathname]));
      }
      if (req.method === 'GET' && url.pathname.startsWith('/api/live/')) {
        await ready;
        if (!kit) return json(404, { error: 'no live view: the MPFB add-on was not found' });
        const what = url.pathname.slice(10);
        const send = (type, data, keep) => {
          res.writeHead(200, { 'content-type': type, 'cache-control': keep ? 'private, max-age=3600' : 'no-store' });
          return res.end(data);
        };
        if (what === 'kit') return json(200, { keys: kit.keys, macro: kit.macro });
        if (what === 'mesh') return send('application/octet-stream', kit.mesh(), true);
        if (what === 'shape') {
          const data = kit.shape(url.searchParams.get('key'));
          return data ? send('application/octet-stream', data, true) : json(404, { error: 'no such shape' });
        }
        if (what === 'asset' || what === 'assetPicture') {
          const [folder, name] = [url.searchParams.get('folder'), url.searchParams.get('name')];
          if (!['clothes', 'hair'].includes(folder)) return json(404, { error: 'not found' });
          if (what === 'asset') {
            const data = kit.assetBuffer(folder, name);
            return data ? send('application/octet-stream', data, true) : json(404, { error: 'no such asset' });
          }
          const hit = kit.assetPicture(folder, name);
          return hit ? send(hit.type, readFileSync(hit.file), true) : json(404, { error: 'no such picture' });
        }
        if (what === 'skin' || what === 'eye') {
          const hit = kit[what](url.searchParams.get('name'));
          return hit ? send(hit.type, readFileSync(hit.file), true) : json(404, { error: `no such ${what}` });
        }
        return json(404, { error: 'not found' });
      }
      if (req.method === 'POST' && url.pathname === '/api/lint') return json(200, lint((await body(req)).recipe, { assets: assets?.mpfb ? assets : undefined }));
      if (req.method === 'POST' && url.pathname === '/api/build') {
        const { recipe } = await body(req);
        const checked = lint(recipe, { assets: assets?.mpfb ? assets : undefined });
        if (!checked.ok) return json(200, { started: false, findings: checked.findings });
        return json(200, { started: true, ...summary(startBuild(recipe, { out, blender, launcher })) });
      }
      if (req.method === 'GET' && url.pathname === '/api/job') {
        const job = getJob(url.searchParams.get('id'));
        if (!job) return json(404, { error: 'no such job' });
        return json(200, { ...summary(job), log: job.log.slice(-3), report: job.report ?? null, files: job.files ?? null });
      }
      if (req.method === 'GET' && url.pathname === '/preview') {
        const file = getJob(url.searchParams.get('id'))?.files?.preview;
        if (!file || !existsSync(file)) return json(404, { error: 'no preview' });
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
        return res.end(readFileSync(file));
      }
      return json(404, { error: 'not found' });
    } catch (e) {
      return json(400, { error: e.message });
    }
  });
  return new Promise((done, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => done({ url: `http://127.0.0.1:${server.address().port}/`, out, close: () => new Promise((r) => server.close(r)) }));
  });
}
