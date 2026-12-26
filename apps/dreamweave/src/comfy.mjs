// Minimal ComfyUI HTTP client (Node 20+, no dependencies).
// It only talks to the server it is given. It never clears the queue, interrupts, restarts or downloads anything:
// other sessions may share the same ComfyUI. Cancelling only deletes this client's own pending prompt ids.
import { randomUUID } from 'node:crypto';

export const DEFAULT_URL = 'http://127.0.0.1:8188';

export class ComfyError extends Error {
  constructor(message, { unreachable = false } = {}) {
    super(message);
    this.unreachable = unreachable;
  }
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(new ComfyError('cancelled'));
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new ComfyError('cancelled')); }, { once: true });
});

// ComfyUI's /object_info lists combo values as [[...]] (new) or [[...], {options}] (old); both are handled.
export function comboValues(spec, field) {
  const inputs = { ...(spec?.input?.required ?? {}), ...(spec?.input?.optional ?? {}) };
  const entry = inputs[field];
  if (!Array.isArray(entry)) return [];
  if (Array.isArray(entry[0])) return entry[0];
  return Array.isArray(entry[1]?.options) ? entry[1].options : [];
}

export function createComfy({ url = DEFAULT_URL, timeoutMs = 60000, clientId = randomUUID() } = {}) {
  const base = String(url).replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+$/.test(base)) throw new ComfyError(`ComfyUI URL must look like http://127.0.0.1:8188, got: ${url}`);

  async function call(path, { method = 'GET', body, binary = false, timeout = timeoutMs } = {}) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    let res;
    try {
      res = await fetch(base + path, {
        method,
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctl.signal,
      });
    } catch (e) {
      const why = e.name === 'AbortError' ? `timed out after ${timeout} ms` : e.cause?.code ?? e.message;
      throw new ComfyError(`ComfyUI not reachable at ${base} (${method} ${path}): ${why}`, { unreachable: true });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      const text = (await res.text()).slice(0, 1500);
      throw new ComfyError(`ComfyUI ${method} ${path} -> HTTP ${res.status}: ${text}`);
    }
    return binary ? Buffer.from(await res.arrayBuffer()) : res.json();
  }

  async function spec(node) {
    const info = await call(`/object_info/${encodeURIComponent(node)}`);
    const s = info?.[node];
    if (!s) throw new ComfyError(`ComfyUI has no node type ${node} (is the node pack installed?)`);
    return s;
  }

  async function options(node, field) {
    return comboValues(await spec(node), field);
  }

  async function queueIds() {
    const q = await call('/queue');
    const ids = (list) => new Set((list ?? []).map((e) => e[1]));
    return { running: ids(q.queue_running), pending: ids(q.queue_pending) };
  }

  async function info() {
    const [checkpoints, loras, samplers, schedulers, q] = await Promise.all([
      options('CheckpointLoaderSimple', 'ckpt_name'),
      options('LoraLoader', 'lora_name'),
      options('KSampler', 'sampler_name'),
      options('KSampler', 'scheduler'),
      queueIds(),
    ]);
    return {
      url: base,
      checkpoints,
      loras,
      samplers,
      schedulers,
      queue: { running: q.running.size, pending: q.pending.size },
    };
  }

  async function submit(graph) {
    const r = await call('/prompt', { method: 'POST', body: { prompt: graph, client_id: clientId } });
    if (!r?.prompt_id) throw new ComfyError(`ComfyUI accepted the prompt without a prompt_id: ${JSON.stringify(r).slice(0, 800)}`);
    return r.prompt_id;
  }

  async function history(id) {
    const h = await call(`/history/${encodeURIComponent(id)}`);
    return h?.[id];
  }

  function errorText(status) {
    const msgs = (status?.messages ?? []).map((m) => (Array.isArray(m) ? m[1] : m));
    const text = msgs.map((m) => m?.exception_message ?? JSON.stringify(m)).join(' | ');
    return (text || JSON.stringify(status)).slice(0, 800);
  }

  // Resolves with the first image of the given output node (or of any output when outputNode is null).
  // A prompt that vanishes from both the queue and the history is an error, not a hang.
  async function waitFor(id, { signal, pollMs = 1000, timeoutMs: limit = 900000, outputNode = null, missingLimit = 15 } = {}) {
    const end = Date.now() + limit;
    let missing = 0;
    for (;;) {
      if (signal?.aborted) throw new ComfyError('cancelled');
      const h = await history(id);
      if (h) {
        const st = h.status ?? {};
        if (st.status_str === 'error') throw new ComfyError(`prompt ${id} failed: ${errorText(st)}`);
        const outs = outputNode !== null ? [h.outputs?.[outputNode]] : Object.values(h.outputs ?? {});
        const img = outs.flatMap((o) => o?.images ?? [])[0];
        if (img) return img;
        if (st.status_str === 'success' || st.completed) {
          throw new ComfyError(`prompt ${id} finished without an image on output node ${outputNode ?? '(any)'}`);
        }
      } else {
        const q = await queueIds();
        if (q.running.has(id) || q.pending.has(id)) missing = 0;
        else if (++missing > missingLimit) throw new ComfyError(`prompt ${id} is neither queued nor in the history`);
      }
      if (Date.now() > end) throw new ComfyError(`prompt ${id} did not finish within ${Math.round(limit / 1000)} s`);
      await sleep(pollMs, signal);
    }
  }

  async function fetchImage(img) {
    const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder ?? '', type: img.type ?? 'temp' });
    return call(`/view?${q}`, { binary: true });
  }

  // Deletes only the given pending prompt ids (the caller's own).
  async function cancel(ids) {
    if (ids.length) await call('/queue', { method: 'POST', body: { delete: ids } });
  }

  return { url: base, clientId, call, options, spec, info, submit, history, waitFor, fetchImage, queueIds, cancel };
}
