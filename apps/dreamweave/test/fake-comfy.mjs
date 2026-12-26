// A stand-in for ComfyUI's HTTP API, for the tests (no GPU needed). Prompt text decides the behaviour:
//   contains FAIL  -> the job ends with status_str "error"
//   contains HOLD  -> the job stays pending until it is deleted from the queue
//   contains NOIMG -> the job completes without any image
import http from 'node:http';
import { PNG } from 'pngjs';

export function paperPng(seed = 0, size = 48) {
  const png = new PNG({ width: size, height: size });
  const r = 8 + (seed % 9);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const d = Math.hypot(x - size / 2, y - size / 2);
      const ink = d < r && d > r - 3;   // a thin ring of ink
      png.data[i] = ink ? 30 : 244;
      png.data[i + 1] = ink ? 30 : 240;
      png.data[i + 2] = ink ? 30 : 230;
      png.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

export async function startFakeComfy({ checkpoints = ['fake_a.safetensors', 'fake_b.safetensors'], loras = ['fake_lora.safetensors'] } = {}) {
  const prompts = new Map(); // id -> { graph, text }
  const history = new Map(); // id -> entry
  const pending = new Set();
  const images = new Map(); // filename -> png
  const log = { submitted: [], deleted: [] };
  let counter = 0;

  const text = (graph) => Object.values(graph).map((n) => (n.inputs?.text ?? '')).join(' ');

  function complete(id) {
    const { graph, text: t } = prompts.get(id);
    pending.delete(id);
    if (t.includes('FAIL')) {
      history.set(id, { status: { status_str: 'error', completed: true, messages: [['execution_error', { exception_message: 'boom' }]] }, outputs: {} });
      return;
    }
    const outputs = {};
    const save = Object.entries(graph).find(([, n]) => n.class_type === 'PreviewImage' || n.class_type === 'SaveImage');
    if (save && !t.includes('NOIMG')) {
      const seed = graph['6']?.inputs?.seed ?? 0;
      const filename = `${id}.png`;
      images.set(filename, paperPng(Number(seed)));
      outputs[save[0]] = { images: [{ filename, subfolder: '', type: 'temp' }] };
    }
    history.set(id, { status: { status_str: 'success', completed: true, messages: [] }, outputs });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (code, body, type = 'application/json') => {
      res.writeHead(code, { 'Content-Type': type });
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    let raw = '';
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : undefined;
    const p = url.pathname;
    if (req.method === 'GET' && p.startsWith('/object_info/')) {
      const node = p.split('/')[2];
      const specs = {
        CheckpointLoaderSimple: { input: { required: { ckpt_name: [checkpoints] } } },
        LoraLoader: { input: { required: { lora_name: [loras, {}] } } },
        KSampler: { input: { required: { sampler_name: [['euler', 'dpmpp_2m']], scheduler: [['normal', 'karras']] } } },
      };
      if (!specs[node]) return send(404, { error: 'no node' });
      return send(200, { [node]: specs[node] });
    }
    if (req.method === 'GET' && p === '/queue') {
      return send(200, { queue_running: [], queue_pending: [...pending].map((id, n) => [n, id, {}, {}, {}]) });
    }
    if (req.method === 'POST' && p === '/queue') {
      for (const id of body.delete ?? []) {
        log.deleted.push(id);
        pending.delete(id);
      }
      return send(200, {});
    }
    if (req.method === 'POST' && p === '/prompt') {
      const graph = body.prompt;
      if (Object.values(graph).some((n) => n.class_type === 'Broken')) {
        return send(400, { error: { type: 'prompt_outputs_failed_validation', message: 'Broken node' }, node_errors: { 1: 'bad' } });
      }
      counter++;
      const id = `fake-${counter}`;
      log.submitted.push(id);
      const t = text(graph);
      prompts.set(id, { graph, text: t });
      pending.add(id);
      if (!t.includes('HOLD')) setTimeout(() => complete(id), 15);
      return send(200, { prompt_id: id, number: counter });
    }
    if (req.method === 'GET' && p.startsWith('/history/')) {
      const id = decodeURIComponent(p.slice('/history/'.length));
      return send(200, history.has(id) ? { [id]: history.get(id) } : {});
    }
    if (req.method === 'GET' && p === '/view') {
      const img = images.get(url.searchParams.get('filename'));
      if (!img) return send(404, { error: 'no file' });
      return send(200, img, 'image/png');
    }
    return send(404, { error: 'not found' });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    log,
    pending,
    close: () => new Promise((r) => server.close(() => r())),
  };
}
