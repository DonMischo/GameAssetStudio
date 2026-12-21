// Bundles the main process (and PaletteKit's core, ws, gltf-transform) into dist-main/main.cjs, so the packaged app needs no node_modules.
import { build } from 'esbuild';
await build({
  entryPoints: ['src/main.cjs'], outfile: 'dist-main/main.cjs', bundle: true, platform: 'node', format: 'cjs', target: 'node22',
  external: ['electron', 'bufferutil', 'utf-8-validate'], logLevel: 'info', legalComments: 'none',
});
