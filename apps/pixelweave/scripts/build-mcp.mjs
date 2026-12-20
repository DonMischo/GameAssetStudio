// Bundles src/mcp/core.ts (+ the pure pixel modules it uses) into mcp/core.mjs so mcp/server.mjs has no dependencies.
import { build } from 'esbuild'; import { fileURLToPath } from 'node:url';
await build({
  entryPoints: ['src/mcp/core.ts'], outfile: 'mcp/core.mjs', bundle: true, format: 'esm', platform: 'node', target: 'node22',
  alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) }, logLevel: 'info',
});
