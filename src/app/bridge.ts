// Renderer side of the AI-helper bridge. The Electron main process relays
// JSON requests here (from the stdio MCP script); we answer using the same ops
// the UI uses. Everything an AI does lands as ONE undo step.

import { describeCatalog } from '../core/describe';
import { compile } from '../core/expr';
import { probeDoc } from '../core/engine';
import type { Op, Store } from '../core/ops';
import { getTemplate } from '../core/templates';
import type { ViewMode } from '../core/types';
import { toast } from '../ui/dom';
import type { App } from './app';

export interface BridgeHost {
  store: Store;
  setView(v: ViewMode): void;
  setTime(t: number): void;
  screenshot(t?: number): Promise<string>;
  loadTemplate(id: string): void;
  onAiChange(): void;
}

export async function handleBridge(host: BridgeHost, method: string, params: any = {}): Promise<unknown> {
  const { store } = host;
  switch (method) {
    case 'get_catalog': return describeCatalog();
    case 'get_doc': return store.doc;
    case 'apply_ops': {
      const ops: Op[] = Array.isArray(params.ops) ? params.ops.slice(0, 200) : [];
      if (!ops.length) throw new Error('Give me at least one op in "ops".');
      const results = store.batch(ops);
      const failed = results.findIndex((r) => !r.ok);
      if (failed >= 0) {
        const r = results[failed] as { ok: false; error: string };
        throw new Error(`Op #${failed} (${ops[failed].op}) failed, and nothing was changed: ${r.error}`);
      }
      host.onAiChange();
      return { applied: results.length, results, layers: store.doc.layers.map((l) => ({ id: l.id, name: l.name, shape: l.shape, powers: l.powers.map((p) => ({ id: p.id, type: p.type })) })) };
    }
    case 'set_doc': { store.load(params.doc, 'ai'); host.onAiChange(); return { layers: store.doc.layers.length }; }
    case 'load_template': {
      if (!getTemplate(params.id)) throw new Error(`No template "${params.id}".`);
      host.loadTemplate(params.id); host.onAiChange(); return { ok: true };
    }
    case 'set_view': {
      if (!['2d', 'iso', '3d'].includes(params.view)) throw new Error('view must be "2d", "iso" or "3d".');
      host.setView(params.view); return { ok: true };
    }
    case 'set_time': host.setTime(Number(params.t) || 0); return { ok: true };
    case 'check_formula': {
      const c = compile(String(params.src ?? ''), Array.isArray(params.vars) ? params.vars : []);
      return c.ok ? { ok: true, at_t0: c.fn({ t: 0, i: 0, n: 1, u: 0, age: 0, life: 0, r1: 0.5, r2: 0.5, r3: 0.5, x: 0, y: 0, z: 0 }), uses: c.vars } : { ok: false, error: c.error };
    }
    case 'probe': return probeDoc(store.doc, Number(params.t) || 0);
    case 'screenshot': return { png_base64: await host.screenshot(params.t === undefined ? undefined : Number(params.t)) };
    default: throw new Error(`Unknown method "${method}".`);
  }
}

interface ElectronBridge {
  onRequest(cb: (req: { id: number; method: string; params: unknown }) => void): void;
  reply(id: number, ok: boolean, payload: unknown): void;
  onStatus(cb: (s: { enabled: boolean; clients: number; port: number | null }) => void): void;
}

export function installBridge(app: App) {
  const api = (window as any).sparkwright?.bridge as ElectronBridge | undefined;
  const host: BridgeHost = {
    store: app.store,
    setView: (v) => app.setView(v),
    setTime: (t) => { app.t = t; app.playing = false; app.refreshAll(); },
    loadTemplate: (id) => app.loadTemplate(id),
    onAiChange: () => { app.refreshAll(); toast('🤖 Your helper changed the spell. Press ↶ Undo to take it back.'); },
    async screenshot(t) {
      app.renderAt(t ?? app.t);
      const url = app.stage.snapshot('image/png');
      return url.slice(url.indexOf(',') + 1);
    },
  };
  // Expose for debugging and for tests in the browser.
  (window as any).__sparkwright = { app, handle: (m: string, p: unknown) => handleBridge(host, m, p) };
  if (!api) return;
  api.onStatus((s) => app.setAiConnected(s.enabled && s.clients > 0));
  api.onRequest(async (req) => {
    try { api.reply(req.id, true, await handleBridge(host, req.method, req.params)); }
    catch (e: any) { api.reply(req.id, false, e?.message ?? String(e)); }
  });
}
