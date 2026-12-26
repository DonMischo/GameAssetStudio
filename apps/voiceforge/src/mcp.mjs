#!/usr/bin/env node
// voiceforge MCP server (stdio, newline-delimited JSON-RPC, Node 20+). Read-only.
//   { "mcpServers": { "voiceforge": { "command": "node", "args": ["<path>/src/mcp.mjs"] } } }
// Setting up engines (several GB) and recording stay with the person, in the studio page.
import readline from 'node:readline';
import { status } from './status.mjs';

const VERSION = '0.1.0';
const TOOLS = [
  { name: 'voiceforge_status', description: 'Shows which voice engines and models are set up, which voices exist (with consent note or not) and their trained models. To record, train or compare, the person runs `npm start` in apps/voiceforge.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
];
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');

function handle({ id, method, params }) {
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const error = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize': return reply({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'voiceforge', version: VERSION } });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS });
    case 'tools/call': {
      if (params?.name !== TOOLS[0].name) return error(-32602, `Unknown tool ${params?.name}`);
      try { return reply({ content: [{ type: 'text', text: JSON.stringify(status(), null, 1) }] }); }
      catch (e) { return reply({ isError: true, content: [{ type: 'text', text: String(e?.message ?? e) }] }); }
    }
    default:
      if (method?.startsWith('notifications/')) return;
      return error(-32601, `Method not found: ${method}`);
  }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (l) => {
  if (!l.trim()) return;
  let m;
  try { m = JSON.parse(l); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  handle(m);
});
rl.on('close', () => process.exit(0));
