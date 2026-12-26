// A stand-in for Blender in the tests: it reads the job file the way render_figure.py does and writes frames whose
// colours say which direction, frame, clip and preset they are. FAKE_BLENDER_MODE: "ok" (default), "fail" (exit 1
// like a Python error), "nomanifest" (exits 0 without a manifest).
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';

const args = process.argv.slice(2);
if (args[0] === '--version') {
  process.stdout.write('Blender 5.3.0 (hash fake built test)\n');
  process.exit(0);
}
const job = JSON.parse(readFileSync(args[args.length - 1], 'utf8'));
if (process.env.FAKE_BLENDER_MODE === 'fail') {
  process.stdout.write('Traceback (most recent call last):\nRuntimeError: no armature\n');
  process.exit(1);
}
if (!existsSync(job.figure)) {
  process.stderr.write(`figure missing: ${job.figure}\n`);
  process.exit(1);
}
const FRAMES = 3;
const W = job.width * job.supersample, H = job.height * job.supersample;
const presets = job.presets.map((p, pi) => ({ name: p.name, anchor: [job.width / 2, job.height - 6 + pi] }));
process.stdout.write('FIGUREFORGE fake start\n');
job.presets.forEach((p, pi) => {
  job.anims.forEach((a, ai) => {
    const dir = join(job.work, p.name, a.name);
    mkdirSync(dir, { recursive: true });
    for (let k = 0; k < job.directions; k++) {
      for (let i = 0; i < FRAMES; i++) {
        const png = new PNG({ width: W, height: H });
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const o = (y * W + x) * 4;
            const inside = x >= W / 4 && x < (3 * W) / 4 && y >= H / 4 && y < (3 * H) / 4;
            png.data[o] = (k * 37 + 10) % 256;
            png.data[o + 1] = (i * 60 + 20) % 256;
            png.data[o + 2] = (pi * 90 + ai * 30) % 256;
            png.data[o + 3] = inside ? 255 : 0;
          }
        }
        writeFileSync(join(dir, `d${k}_f${String(i).padStart(3, '0')}.png`), PNG.sync.write(png));
      }
    }
  });
});
if (process.env.FAKE_BLENDER_MODE === 'nomanifest') process.exit(0);
writeFileSync(
  join(job.work, 'manifest.json'),
  JSON.stringify({
    ok: true,
    presets,
    anims: job.anims.map((a) => ({ name: a.name, frames: FRAMES })),
    directions: job.directions,
    framing: { centre_z: 0.5, ortho: {} },
  }),
);
process.stdout.write('FIGUREFORGE done\n');
process.exit(0);
