// SynthForge MCP server (stdio). Lets an assistant design instruments, game effects and whole tracks.
// stdout is the protocol channel, so everything human-readable goes to stderr.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { analyze } from '../core/analyze';
import { BANK, FAMILIES, getPatch, listPatches } from '../core/bank';
import { STYLES, SCALES, composeSong } from '../core/compose';
import { SFX_KINDS, makeSfx, renderSfx } from '../core/sfx';
import { TONE_WAVES, renderTone } from '../core/tone';
import { autoBalance, mixReport, renderPatch, renderSong, songSeconds } from '../core/song';
import type { Patch, SfxDef, Song, Stereo } from '../core/types';
import { NEXUS_MUSIC, NEXUS_SFX, nexusSfxDef, nexusSong } from '../game/nexus';
import { OUT_DIR, ROOT, readJsonFile, readWavFile, resolveOut, writeJsonFile, writeWavFile } from '../node/io';

const server = new McpServer({ name: 'synthforge', version: '0.2.0' });

const text = (v: unknown) => ({ content: [{ type: 'text' as const, text: typeof v === 'string' ? v : JSON.stringify(v, null, 1) }] });
const fail = (e: unknown) => ({ isError: true, content: [{ type: 'text' as const, text: `error: ${(e as Error).message}` }] });
const guard =
  <A>(fn: (a: A) => unknown | Promise<unknown>) =>
  async (a: A) => {
    try {
      return text(await fn(a));
    } catch (e) {
      return fail(e);
    }
  };

const slug = (s: string) => s.replace(/[^\w.-]+/g, '_').slice(0, 60);
const sr = z.number().int().min(8000).max(96000).optional().describe('sample rate, default 44100');
const outName = z.string().optional().describe('output file, relative to out/ (default: generated name)');

function save(st: Stereo, out: string | undefined, fallback: string, mono = false) {
  const path = writeWavFile(resolveOut(out, fallback), st, { mono });
  const s = analyze(st.l, st.r, st.sr);
  return {
    file: path,
    seconds: s.durationSec,
    peakDb: s.peakDb,
    rmsDb: s.rmsDb,
    pitch: s.pitchNote ? `${s.pitchNote} (${s.pitchHz} Hz)` : null,
    centroidHz: s.centroidHz,
    bands: s.bands,
    clipped: s.clipped,
  };
}

function loadSong(song: unknown, file: string | undefined): Song {
  if (file) return readJsonFile<Song>(resolveOut(file, file));
  if (song && typeof song === 'object') return song as Song;
  throw new Error('give either `song` (object) or `file` (a song .json under out/)');
}

const fxSchema = z.object({ type: z.string() }).passthrough();
const patchSchema = z.object({ engine: z.string() }).passthrough();

server.registerTool(
  'describe_format',
  { title: 'Explain the JSON formats', description: 'Documentation of the patch, effect, sfx and song JSON formats and the step notation. Read this before writing JSON by hand.', inputSchema: {} },
  guard(() => readFileSync(join(ROOT, 'docs', 'FORMAT.md'), 'utf8')),
);

server.registerTool(
  'list_patches',
  {
    title: 'Browse the tone bank',
    description: `Search the ${BANK.length} built-in instrument patches. Families: ${FAMILIES.join(', ')}. Ids look like lead.super.open.wide.vib; short aliases (kick, bass.synthwave, strings, harp ...) also work.`,
    inputSchema: { query: z.string().optional().describe('space separated words that must all appear in the id or tags'), family: z.string().optional(), limit: z.number().int().min(1).max(500).optional(), offset: z.number().int().min(0).optional() },
  },
  guard((a: { query?: string; family?: string; limit?: number; offset?: number }) => {
    const r = listPatches({ ...a, limit: a.limit ?? 40 });
    return { total: r.total, shown: r.items.length, ids: r.items.map((p) => p.id) };
  }),
);

server.registerTool(
  'get_patch',
  { title: 'Get a patch as JSON', description: 'Returns the full JSON of a bank patch so you can copy and modify it.', inputSchema: { id: z.string() } },
  guard((a: { id: string }) => getPatch(a.id)),
);

server.registerTool(
  'render_note',
  {
    title: 'Render one note of an instrument',
    description: 'Synthesizes a single note from a bank patch id or an inline patch object and writes a WAV file. Returns measurements (peak, rms, detected pitch, spectral centroid, band energies) because the audio cannot be listened to here.',
    inputSchema: {
      patch: z.union([z.string(), patchSchema]).describe('bank id / alias, or an inline patch object'),
      note: z.string().optional().describe('e.g. A4, C#3 (default A4)'),
      duration: z.number().min(0.02).max(30).optional().describe('gate length in seconds (default 1)'),
      velocity: z.number().min(0).max(1).optional(),
      seed: z.number().int().optional(),
      sample_rate: sr,
      out: outName,
    },
  },
  guard((a: { patch: string | Record<string, unknown>; note?: string; duration?: number; velocity?: number; seed?: number; sample_rate?: number; out?: string }) => {
    const p = typeof a.patch === 'string' ? getPatch(a.patch) : (a.patch as unknown as Patch);
    const st = renderPatch(p, { note: a.note ?? 'A4', dur: a.duration ?? 1, vel: a.velocity ?? 0.8, sr: a.sample_rate, seed: a.seed });
    return save(st, a.out, `note_${slug(typeof a.patch === 'string' ? a.patch : 'custom')}_${a.note ?? 'A4'}.wav`);
  }),
);

server.registerTool(
  'make_sfx',
  {
    title: 'Generate a game sound effect',
    description: `Invents a sound effect from a kind and a seed (different seed = different variation), renders it to WAV and returns its JSON definition for tweaking. Kinds: ${SFX_KINDS.join(', ')}.`,
    inputSchema: {
      kind: z.enum(SFX_KINDS),
      seed: z.number().int().optional(),
      pitch: z.number().min(0.1).max(8).optional().describe('frequency multiplier'),
      length: z.number().min(0.1).max(8).optional().describe('duration multiplier'),
      mono: z.boolean().optional().describe('write a mono file (typical for game sfx)'),
      sample_rate: sr,
      out: outName,
    },
  },
  guard((a: { kind: (typeof SFX_KINDS)[number]; seed?: number; pitch?: number; length?: number; mono?: boolean; sample_rate?: number; out?: string }) => {
    const def = makeSfx(a.kind, a.seed ?? 1, { pitch: a.pitch, length: a.length });
    const st = renderSfx(def, { sr: a.sample_rate, seed: a.seed });
    const info = save(st, a.out, `sfx_${a.kind}_${a.seed ?? 1}.wav`, a.mono);
    return { ...info, definition: def };
  }),
);

server.registerTool(
  'make_tone',
  {
    title: 'Generate a tone at an exact frequency',
    description: 'Renders one or more fixed frequencies in Hz (for example 40 Hz for a sub layer or reactor hum). Optional glide to a second frequency, beating pair (slow pulsing), saturation (adds harmonics so very low tones can be heard on small speakers) and seamless looping. The reported pitch is measured from the rendered audio.',
    inputSchema: {
      tones: z.array(z.object({
        hz: z.number().min(1).max(20000),
        wave: z.enum(TONE_WAVES).optional().describe('default sine'),
        level: z.number().min(0).max(2).optional(),
        hz2: z.number().min(1).max(20000).optional().describe('glide to this frequency over the whole tone'),
        beat: z.number().min(0.05).max(40).optional().describe('add a copy this many Hz higher: the pair beats at that rate'),
      })).min(1).max(16),
      duration: z.number().min(0.05).max(600).optional().describe('seconds, default 5'),
      saturation: z.number().min(0).max(1).optional(),
      loop: z.boolean().optional(),
      am_rate: z.number().min(0.01).max(40).optional().describe('slow amplitude swell in Hz'),
      am_depth: z.number().min(0).max(1).optional(),
      mono: z.boolean().optional(),
      sample_rate: sr,
      out: outName,
    },
  },
  guard((a: { tones: { hz: number; wave?: string; level?: number; hz2?: number; beat?: number }[]; duration?: number; saturation?: number; loop?: boolean; am_rate?: number; am_depth?: number; mono?: boolean; sample_rate?: number; out?: string }) => {
    const st = renderTone({ tones: a.tones, dur: a.duration, sat: a.saturation, loop: a.loop, am: a.am_rate ? { rate: a.am_rate, depth: a.am_depth ?? 0.5 } : undefined }, { sr: a.sample_rate });
    return save(st, a.out, `tone_${a.tones.map((t) => t.hz).join('_')}hz.wav`, a.mono);
  }),
);

server.registerTool(
  'render_sfx',
  {
    title: 'Render a custom sound effect definition',
    description: 'Renders an SfxDef (layers of oscillators, FM, noise and metal with pitch sweeps, filters and effects) to WAV. See describe_format.',
    inputSchema: { definition: z.object({ layers: z.array(z.object({ type: z.string(), dur: z.number() }).passthrough()) }).passthrough(), seed: z.number().int().optional(), mono: z.boolean().optional(), sample_rate: sr, out: outName },
  },
  guard((a: { definition: Record<string, unknown>; seed?: number; mono?: boolean; sample_rate?: number; out?: string }) => {
    const st = renderSfx(a.definition as unknown as SfxDef, { sr: a.sample_rate, seed: a.seed });
    return save(st, a.out, 'sfx_custom.wav', a.mono);
  }),
);

server.registerTool(
  'compose_song',
  {
    title: 'Compose a track',
    description: `Procedurally composes a complete multi-track song (chords, bass, drums, arpeggios, melody; auto-balanced mix) from a style, key, scale and seed, writes the song JSON and renders a WAV. Styles: ${STYLES.join(', ')}. Scales: ${Object.keys(SCALES).join(', ')}. The JSON can be edited and re-rendered with render_song.`,
    inputSchema: {
      style: z.enum(STYLES),
      key: z.string().optional().describe('C, C#, Db, D ... B'),
      scale: z.string().optional(),
      bpm: z.number().min(40).max(220).optional(),
      bars: z.number().int().min(4).max(64).optional().describe('multiple of 4, default 16'),
      seed: z.number().int().optional(),
      intro: z.boolean().optional().describe('false = every layer plays from the start'),
      loop: z.boolean().optional().describe('wrap the tail so the WAV loops seamlessly'),
      render: z.boolean().optional().describe('also render the WAV (default true)'),
      sample_rate: sr,
      out: outName,
      out_json: z.string().optional().describe('song json path relative to out/'),
    },
  },
  guard((a: { style: (typeof STYLES)[number]; key?: string; scale?: string; bpm?: number; bars?: number; seed?: number; intro?: boolean; loop?: boolean; render?: boolean; sample_rate?: number; out?: string; out_json?: string }) => {
    const song = composeSong({ style: a.style, key: a.key, scale: a.scale, bpm: a.bpm, bars: a.bars, seed: a.seed, intro: a.intro, loop: a.loop });
    const base = `${a.style}_${song.meta?.key}_${song.bpm}bpm_s${song.seed}`;
    const jsonPath = writeJsonFile(resolveOut(a.out_json, `${base}.json`), song);
    const summary = {
      title: song.title,
      bpm: song.bpm,
      bars: song.bars,
      seconds: +songSeconds(song).toFixed(1),
      meta: song.meta,
      songJson: jsonPath,
      tracks: song.tracks.map((t) => ({ name: t.name, patch: typeof t.patch === 'string' ? t.patch : 'inline', gain: t.gain, clips: t.clips.length })),
    };
    if (a.render === false) return summary;
    const st = renderSong(song, { sr: a.sample_rate });
    return { ...summary, audio: save(st, a.out, `${base}.wav`) };
  }),
);

server.registerTool(
  'render_song',
  {
    title: 'Render a song JSON',
    description: 'Renders a song (object, or a .json file under out/) to WAV. Use this after editing a composed song or writing one by hand.',
    inputSchema: { song: z.object({ bpm: z.number(), bars: z.number(), tracks: z.array(z.object({ name: z.string() }).passthrough()) }).passthrough().optional(), file: z.string().optional(), sample_rate: sr, out: outName },
  },
  guard((a: { song?: Record<string, unknown>; file?: string; sample_rate?: number; out?: string }) => {
    const song = loadSong(a.song, a.file);
    const st = renderSong(song, { sr: a.sample_rate });
    return save(st, a.out, `${slug(song.title ?? 'song')}.wav`);
  }),
);

server.registerTool(
  'mix_report',
  {
    title: 'Measure the mix',
    description: 'Renders every track on its own and reports loudness (perceptually weighted, loudest 400 ms), peak, spectral centroid and band energy per track plus the master. Use it to judge balance without listening. With balance=true it also returns the song with auto-balanced track gains.',
    inputSchema: { song: z.object({ bpm: z.number(), bars: z.number(), tracks: z.array(z.object({ name: z.string() }).passthrough()) }).passthrough().optional(), file: z.string().optional(), balance: z.boolean().optional() },
  },
  guard((a: { song?: Record<string, unknown>; file?: string; balance?: boolean }) => {
    const song = loadSong(a.song, a.file);
    const rep = mixReport(song);
    if (!a.balance) return rep;
    const balanced = autoBalance(song);
    const path = writeJsonFile(resolveOut(undefined, `${slug(song.title ?? 'song')}.balanced.json`), balanced);
    return { before: rep, balancedSongJson: path, gains: balanced.tracks.map((t) => ({ name: t.name, gain: t.gain })) };
  }),
);

server.registerTool(
  'analyze_audio',
  { title: 'Measure a WAV file', description: 'Peak, RMS, DC offset, NaN check, clipping, detected pitch, spectral centroid and band energies of a WAV under out/.', inputSchema: { file: z.string().describe('path relative to out/') } },
  guard((a: { file: string }) => {
    const w = readWavFile(resolveOut(a.file, a.file));
    return analyze(w.l, w.r, w.sr);
  }),
);

server.registerTool(
  'render_nexus_pack',
  {
    title: 'Render the NexusCrawler sound pack',
    description: `Synthesizes every sound NexusCrawler loads from res://assets/sfx/ (${Object.keys(NEXUS_SFX).length} effects, ${Object.keys(NEXUS_MUSIC).length} music loops) into out/<dir>/. Nothing is written into the game folder; copy the files over yourself.`,
    inputSchema: { dir: z.string().optional().describe('folder under out/, default game') },
  },
  guard((a: { dir?: string }) => {
    const dir = a.dir ?? 'game';
    const files: string[] = [];
    for (const id of Object.keys(NEXUS_SFX)) files.push(writeWavFile(resolveOut(join(dir, `${id}.wav`), ''), renderSfx(nexusSfxDef(id), { seed: NEXUS_SFX[id].seed }), { mono: true }));
    for (const id of Object.keys(NEXUS_MUSIC)) files.push(writeWavFile(resolveOut(join(dir, `${id}.wav`), ''), renderSong(nexusSong(id))));
    return { folder: join(OUT_DIR, dir), count: files.length, files: files.map((f) => f.split(/[\\/]/).pop()) };
  }),
);

await server.connect(new StdioServerTransport());
console.error(`synthforge MCP ready (${BANK.length} patches, output in ${OUT_DIR})`);
