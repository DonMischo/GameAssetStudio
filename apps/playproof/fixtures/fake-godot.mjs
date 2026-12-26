// A stand-in for the Godot executable, for the tests. It understands the same command line as the real one and
// writes what the runner would: a picture, a result file, and log lines. The shot name picks the behaviour:
//   hang: never finishes; crash: exits 3 with nothing written; problem: result with runner problems;
//   err: prints a script error; anything else: a normal pass. FAKE_COLOR=RRGGBB sets the picture colour.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const argv = process.argv.slice(2);
if (argv.includes('--version')) {
  process.stdout.write('4.8.stable.fake (test stand-in)\n');
  process.exit(0);
}
const get = (k) => argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const pathArg = argv[argv.indexOf('--path') + 1];
const scriptArg = argv[argv.indexOf('--script') + 1];
if (!existsSync(path.join(pathArg, 'project.godot')) || !existsSync(scriptArg)) {
  process.stderr.write('ERROR: fake godot: bad --path or --script\n');
  process.exit(2);
}
const shotFile = get('playproof-shot');
const out = get('playproof-out');
const spec = JSON.parse(readFileSync(shotFile, 'utf8'));
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, `${spec.name}.argv.json`), JSON.stringify(argv));
const name = spec.name;

if (name.startsWith('hang')) { setTimeout(() => {}, 60000); }
else if (name.startsWith('crash')) { process.exit(3); }
else {
  if (name.startsWith('err')) {
    process.stderr.write('SCRIPT ERROR: Parse Error: Unexpected token.\n   at: GDScript::reload (res://bad.gd:3)\n');
  }
  const [w, h] = (argv[argv.indexOf('--resolution') + 1] || '64x36').split('x').map(Number);
  const color = (process.env.FAKE_COLOR || '3366CC').match(/../g).map((x) => parseInt(x, 16));
  const png = new PNG({ width: w, height: h });
  for (let p = 0; p < png.data.length; p += 4) {
    png.data[p] = color[0]; png.data[p + 1] = color[1]; png.data[p + 2] = color[2]; png.data[p + 3] = 255;
  }
  writeFileSync(path.join(out, `${name}.png`), PNG.sync.write(png));
  const problems = name.startsWith('problem') ? ['call: no node at Nope'] : [];
  const frames = Array.from({ length: 60 }, (_, i) => 16 + (i % 3) * 0.5);
  if (name.startsWith('slow')) frames.fill(80);
  writeFileSync(path.join(out, `${name}.result.json`), JSON.stringify({
    name, ok: problems.length === 0, problems, frame_ms: frames, process_ms: frames.map(() => 2), physics_ms: frames.map(() => 0.1),
    draw_calls_max: 5, objects_max: 10, static_memory_mb: 12.5, image: `${name}.png`, seconds: 0.1,
  }, null, 2));
  if (problems.length) process.exit(1);
}
