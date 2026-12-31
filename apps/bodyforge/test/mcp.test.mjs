import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function session() {
  const p = spawn(process.execPath, [fileURLToPath(new URL('../src/mcp.mjs', import.meta.url))]);
  let buf = '';
  const waiting = new Map();
  let n = 0;
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      waiting.get(m.id)?.(m);
    }
  });
  const call = (method, params) => new Promise((r) => { const id = ++n; waiting.set(id, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const tool = async (name, args = {}) => { const r = (await call('tools/call', { name, arguments: args })).result; return { ...r, json: r.isError ? null : JSON.parse(r.content[0].text) }; };
  return { call, tool, close: () => p.kill() };
}

test('the MCP server lists its tools, describes the sliders and lints without Blender', async () => {
  const s = session();
  try {
    const init = (await s.call('initialize', { protocolVersion: '2025-06-18' })).result;
    assert.equal(init.serverInfo.name, 'bodyforge');
    const names = (await s.call('tools/list', {})).result.tools.map((t) => t.name);
    assert.deepEqual(names, ['bodyforge_status', 'bodyforge_sliders', 'bodyforge_wardrobe', 'bodyforge_lint', 'bodyforge_build', 'bodyforge_job', 'bodyforge_preview']);

    const overview = (await s.tool('bodyforge_sliders')).json;
    assert.deepEqual(overview.groups.map((g) => g.group), ['body', 'fat', 'muscle', 'breasts', 'shape', 'face', 'body detail']);
    assert.ok(overview.groups.find((g) => g.group === 'face').regions.nose > 10);
    assert.equal((await s.tool('bodyforge_lint', { recipe: overview.example })).json.ok, true, 'the example in the overview must be a clean recipe');

    const nose = (await s.tool('bodyforge_sliders', { region: 'nose' })).json;
    assert.ok(nose.sliders.some((x) => x.id === 'nose.hump' && x.min === -1 && x.max === 1));
    assert.ok((await s.tool('bodyforge_sliders', { search: 'belly' })).json.sliders.some((x) => x.id === 'fat.belly'));

    const wardrobe = (await s.tool('bodyforge_wardrobe')).json;
    for (const g of ['pullover', 'tshirt', 'jeans', 'leggings', 'bra', 'cape']) assert.ok(wardrobe.garments.some((x) => x.name === g), g);
    assert.deepEqual(Object.keys(wardrobe.fits), ['tight', 'regular', 'loose', 'oversized']);
    assert.ok(wardrobe.fabrics.denim && wardrobe.measures.torso && wardrobe.licences.includes('credits'));
    const sleeve = wardrobe.garments.find((x) => x.name === 'tshirt').params.sleeve;
    assert.ok(sleeve.along === 'arm' && sleeve.min < sleeve.default && sleeve.default < sleeve.max);
    assert.equal((await s.tool('bodyforge_lint', { recipe: wardrobe.example })).json.ok, true, 'the dressed example must be a clean recipe');
    const worn = (await s.tool('bodyforge_lint', { recipe: { wear: [{ garment: 'jeens' }] } })).json;
    assert.match(worn.findings.find((f) => f.path === 'wear[0]').fix, /jeans/);

    const bad = (await s.tool('bodyforge_lint', { recipe: { sliders: { 'fat.bely': 0.5, 'body.age': 10 } } })).json;
    assert.equal(bad.ok, false);
    assert.match(bad.findings.find((f) => f.path === 'sliders.fat.bely').fix, /fat\.belly/);

    const refused = (await s.tool('bodyforge_build', { recipe: { sliders: { 'body.age': 10 } }, out: process.cwd() })).json;
    assert.equal(refused.started, false);
    assert.equal(refused.findings.length, 1);
    assert.ok((await s.tool('bodyforge_build', { recipe: {}, out: 'relative' })).isError);
    assert.ok((await s.tool('bodyforge_job', { jobId: 'job9' })).isError);
    assert.ok((await s.tool('bodyforge_preview', {})).isError);
    assert.equal((await s.call('tools/call', { name: 'nope', arguments: {} })).error.code, -32602);
  } finally {
    s.close();
  }
});
