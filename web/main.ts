import {
  BANK, FAMILIES, SCALES, SFX_KINDS, STYLES, WAVE_NAMES, encodeWav, listPatches, midiToName, noteToMidi, singleCycle, trackNotes,
  type ComposeOpts, type Patch, type Song, type Stereo,
} from '../src/core';
import { NEXUS_MUSIC, NEXUS_SFX, nexusSfxDef } from '../src/game/nexus';
import { Player, downloadBlob } from './audio';
import { asStereo, call, type Rendered } from './rpc';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const player = new Player();
const SR = 44100;

// ---------------------------------------------------------------- helpers
let toastTimer = 0;
function toast(msg: string, err = false): void {
  const t = $('toast');
  t.textContent = msg;
  t.className = `show${err ? ' err' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.className = ''), err ? 5000 : 2200);
}
const guard = <A extends unknown[]>(fn: (...a: A) => Promise<void> | void) => async (...a: A) => {
  try { await fn(...a); } catch (e) { toast((e as Error).message, true); console.error(e); }
};
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const hue = (name: string) => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const wavBytes = (st: Stereo) => encodeWav(st.l, st.r, st.sr, 'pcm16');

function fit(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return c.getContext('2d')!;
}

// ---------------------------------------------------------------- scope + spectrum
let scopeBuf: Stereo | null = null;
function setScope(st: Stereo): void { scopeBuf = st; }

function drawScope(): void {
  const c = $<HTMLCanvasElement>('scope');
  const g = fit(c);
  g.clearRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(255,255,255,0.07)';
  g.beginPath(); g.moveTo(0, c.height / 2); g.lineTo(c.width, c.height / 2); g.stroke();
  if (!scopeBuf) return;
  const n = scopeBuf.l.length, step = n / c.width;
  const grad = g.createLinearGradient(0, 0, c.width, 0);
  grad.addColorStop(0, '#ff3ea5'); grad.addColorStop(1, '#27e1ff');
  g.fillStyle = grad;
  const mid = c.height / 2;
  for (let x = 0; x < c.width; x++) {
    let lo = 1, hi = -1;
    const a = Math.floor(x * step), b = Math.min(n, Math.max(a + 1, Math.floor((x + 1) * step)));
    const stride = Math.max(1, Math.floor((b - a) / 24));
    for (let i = a; i < b; i += stride) { const v = scopeBuf.l[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    g.fillRect(x, mid - hi * mid * 0.95, 1, Math.max(1, (hi - lo) * mid * 0.95));
  }
}

const spectrumData = new Uint8Array(1024);
function drawSpectrum(): void {
  const c = $<HTMLCanvasElement>('spectrum');
  const g = fit(c);
  g.clearRect(0, 0, c.width, c.height);
  if (!player.analyser) return;
  player.analyser.getByteFrequencyData(spectrumData);
  const bars = 40, nyq = SR / 2;
  const bw = c.width / bars;
  const grad = g.createLinearGradient(0, c.height, 0, 0);
  grad.addColorStop(0, '#a066ff'); grad.addColorStop(1, '#27e1ff');
  g.fillStyle = grad;
  for (let b = 0; b < bars; b++) {
    const f0 = 40 * Math.pow(16000 / 40, b / bars), f1 = 40 * Math.pow(16000 / 40, (b + 1) / bars);
    const i0 = Math.floor((f0 / nyq) * spectrumData.length), i1 = Math.max(i0 + 1, Math.ceil((f1 / nyq) * spectrumData.length));
    let m = 0;
    for (let i = i0; i < i1; i++) m = Math.max(m, spectrumData[i]);
    const h = (m / 255) ** 1.5 * c.height;
    g.fillRect(b * bw + 1, c.height - h, bw - 2, h);
  }
}

// ---------------------------------------------------------------- navigation
const VIEWS: Record<string, [string, string]> = {
  instruments: ['Instruments', 'Browse the tone bank and play it.'],
  effects: ['Effects', 'Invent game sound effects from a seed.'],
  composer: ['Composer', 'Compose whole tracks, then edit them as JSON.'],
};
let currentView = 'instruments';
function showView(name: string): void {
  currentView = name;
  for (const k of Object.keys(VIEWS)) $(`view-${k}`).hidden = k !== name;
  document.querySelectorAll<HTMLButtonElement>('.nav').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  $('viewTitle').textContent = VIEWS[name][0];
  $('viewSub').textContent = VIEWS[name][1];
  history.replaceState(null, '', `#${name}`);
  requestAnimationFrame(() => { drawRoll(); drawWave(); });
}
document.querySelectorAll<HTMLButtonElement>('.nav').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view!)));
$<HTMLInputElement>('volume').addEventListener('input', (e) => player.setVolume(Number((e.target as HTMLInputElement).value)));
$('panic').addEventListener('click', () => { player.stopTransport(); stopRender(); });
$('bankCount').textContent = String(BANK.length);

// ================================================================ INSTRUMENTS
const ROW_H = 34;
let sel: { id?: string; patch: Patch; edited: boolean } | null = null;
let filtered: Patch[] = BANK as Patch[];
let family: string | null = null;
let baseOct = 3;
const noteCache = new Map<string, Stereo>();

function buildChips(): void {
  const box = $('chips');
  for (const f of [null, ...FAMILIES]) {
    const b = document.createElement('button');
    b.className = `chip${f === family ? ' on' : ''}`;
    b.textContent = f ?? 'all';
    b.addEventListener('click', () => { family = f; box.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b)); applyFilter(); });
    box.appendChild(b);
  }
}

function applyFilter(): void {
  const q = $<HTMLInputElement>('search').value.trim();
  filtered = listPatches({ query: q, family: family ?? undefined, limit: 100000 }).items;
  $('listCount').textContent = `${filtered.length} of ${BANK.length}`;
  $('listSpacer').style.height = `${filtered.length * ROW_H}px`;
  $('list').scrollTop = 0;
  renderRows();
}

function renderRows(): void {
  const list = $('list');
  const first = Math.max(0, Math.floor(list.scrollTop / ROW_H) - 4);
  const count = Math.ceil(list.clientHeight / ROW_H) + 9;
  const rows = $('listRows');
  rows.style.transform = `translateY(${first * ROW_H}px)`;
  const slice = filtered.slice(first, first + count);
  rows.innerHTML = slice.map((p) => `<div class="vrow${sel?.id === p.id ? ' sel' : ''}" role="option" data-id="${p.id}"><span>${p.id}</span><small>${p.family}</small></div>`).join('');
}

$('list').addEventListener('scroll', renderRows, { passive: true });
$('listRows').addEventListener('click', (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>('.vrow');
  if (row) selectPatch(BANK.find((p) => p.id === row.dataset.id)!, true);
});
$('search').addEventListener('input', applyFilter);

function defaultNote(p: Patch): string {
  return p.family === 'drums' ? 'C4' : p.family === 'bass' ? 'A2' : 'A3';
}

function selectPatch(p: Patch, audition: boolean): void {
  sel = { id: p.id, patch: structuredClone(p), edited: false };
  $('patchName').textContent = p.id ?? 'custom';
  $('patchMeta').textContent = `${p.family} · ${p.engine} engine · ${(p.tags ?? []).join(', ')}`;
  $<HTMLTextAreaElement>('patchJson').value = JSON.stringify({ ...p, id: undefined, name: undefined }, null, 2);
  $<HTMLSelectElement>('noteSel').value = defaultNote(p);
  const w = p.osc?.[0]?.wave;
  if (w && WAVE_NAMES.includes(w)) { $<HTMLSelectElement>('waveSel').value = w; drawWave(); }
  renderRows();
  if (audition) void playSelected();
}

async function renderNoteFor(note: string): Promise<Stereo> {
  if (!sel) throw new Error('pick an instrument first');
  const dur = Number($<HTMLInputElement>('dur').value), vel = Number($<HTMLInputElement>('vel').value);
  const key = `${sel.edited ? JSON.stringify(sel.patch) : sel.id}|${note}|${dur}|${vel}`;
  let st = noteCache.get(key);
  if (!st) {
    const r = await call<Rendered>('note', { patch: sel.edited ? sel.patch : sel.id, note, dur, vel, sr: SR });
    st = asStereo(r);
    noteCache.set(key, st);
    if (noteCache.size > 300) noteCache.delete(noteCache.keys().next().value!);
  }
  return st;
}

async function playNote(note: string): Promise<void> {
  const st = await renderNoteFor(note);
  setScope(st);
  drawScope();
  player.shot(st);
}
const playSelected = guard(async () => playNote($<HTMLSelectElement>('noteSel').value));

function buildNoteSelect(): void {
  const s = $<HTMLSelectElement>('noteSel');
  for (let m = 36; m <= 84; m++) s.add(new Option(midiToName(m), midiToName(m)));
  s.value = 'A3';
}

const BLACK_AFTER = new Set([0, 1, 3, 4, 5]);
function buildPiano(): void {
  const piano = $('piano');
  piano.innerHTML = '';
  const whites = 15;
  const whiteSemis = [0, 2, 4, 5, 7, 9, 11];
  const base = (baseOct + 1) * 12;
  for (let i = 0; i < whites; i++) {
    const midi = base + Math.floor(i / 7) * 12 + whiteSemis[i % 7];
    const k = document.createElement('div');
    k.className = 'key';
    k.dataset.midi = String(midi);
    k.textContent = i % 7 === 0 ? midiToName(midi) : '';
    piano.appendChild(k);
    if (BLACK_AFTER.has(i % 7) && i < whites - 1) {
      const b = document.createElement('div');
      b.className = 'key black';
      b.dataset.midi = String(midi + 1);
      b.style.left = `calc(${((i + 1) * 100) / whites}% - 2.8%)`;
      piano.appendChild(b);
    }
  }
}
function flash(midi: number): void {
  const k = $('piano').querySelector<HTMLElement>(`[data-midi="${midi}"]`);
  if (k) { k.classList.add('on'); setTimeout(() => k.classList.remove('on'), 160); }
}
$('piano').addEventListener('pointerdown', (e) => {
  const k = (e.target as HTMLElement).closest<HTMLElement>('.key');
  if (!k) return;
  const midi = Number(k.dataset.midi);
  flash(midi);
  void guard(() => playNote(midiToName(midi)))();
});
const KEYMAP: Record<string, number> = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12 };
window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const k = e.key.toLowerCase();
  if (currentView === 'instruments' && k in KEYMAP) {
    const midi = (baseOct + 1) * 12 + KEYMAP[k];
    flash(midi);
    void guard(() => playNote(midiToName(midi)))();
  } else if (currentView === 'instruments' && (k === 'z' || k === 'x')) {
    baseOct = Math.max(1, Math.min(6, baseOct + (k === 'x' ? 1 : -1)));
    buildPiano();
  } else if (e.code === 'Space' && currentView === 'composer') {
    e.preventDefault();
    togglePlay();
  }
});

$('playNote').addEventListener('click', playSelected);
$('exportNote').addEventListener('click', guard(async () => {
  const note = $<HTMLSelectElement>('noteSel').value;
  const st = await renderNoteFor(note);
  downloadBlob(`${(sel!.id ?? 'patch').replace(/[^\w.-]/g, '_')}_${note}.wav`, wavBytes(st), 'audio/wav');
}));
$('applyJson').addEventListener('click', guard(() => {
  const p = JSON.parse($<HTMLTextAreaElement>('patchJson').value) as Patch;
  if (!p.engine) throw new Error('a patch needs an "engine"');
  sel = { id: sel?.id, patch: p, edited: true };
  toast('Patch applied');
  return playSelected();
}));
$('copyJson').addEventListener('click', () => { void navigator.clipboard.writeText($<HTMLTextAreaElement>('patchJson').value); toast('Copied'); });
for (const [id, out, fmt] of [['dur', 'durOut', (v: number) => `${v.toFixed(1)} s`], ['vel', 'velOut', (v: number) => v.toFixed(2)]] as const) {
  $<HTMLInputElement>(id).addEventListener('input', (e) => ($(out).textContent = fmt(Number((e.target as HTMLInputElement).value))));
}

function drawWave(): void {
  const c = $<HTMLCanvasElement>('waveCanvas');
  if (!c.clientWidth) return;
  const g = fit(c);
  g.clearRect(0, 0, c.width, c.height);
  const name = $<HTMLSelectElement>('waveSel').value;
  if (!name) return;
  const cyc = singleCycle(name);
  g.strokeStyle = 'rgba(255,255,255,0.1)';
  g.beginPath(); g.moveTo(0, c.height / 2); g.lineTo(c.width, c.height / 2); g.stroke();
  const grad = g.createLinearGradient(0, 0, c.width, 0);
  grad.addColorStop(0, '#27e1ff'); grad.addColorStop(1, '#ff3ea5');
  g.strokeStyle = grad;
  g.lineWidth = 2 * (window.devicePixelRatio || 1);
  g.beginPath();
  for (let i = 0; i <= 1024; i++) {
    const x = (i / 1024) * c.width, y = c.height / 2 - cyc[i % 1024] * c.height * 0.42;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
}
function buildWaveSelect(): void {
  const s = $<HTMLSelectElement>('waveSel');
  for (const w of WAVE_NAMES) s.add(new Option(w, w));
  s.value = 'saw';
  s.addEventListener('change', drawWave);
}

// ================================================================ EFFECTS
let lastSfx: Stereo | null = null;
let lastSfxName = 'sfx';

function buildEffects(): void {
  const k = $<HTMLSelectElement>('sfxKind');
  for (const kind of SFX_KINDS) k.add(new Option(kind, kind));
  for (const [id, out, suffix] of [['sfxPitch', 'sfxPitchOut', '×'], ['sfxLen', 'sfxLenOut', '×']] as const) {
    $<HTMLInputElement>(id).addEventListener('input', (e) => ($(out).textContent = `${Number((e.target as HTMLInputElement).value).toFixed(2)}${suffix}`));
  }
  const pack = $('pack');
  for (const id of Object.keys(NEXUS_SFX)) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.innerHTML = `<span>${id}</span><small>${NEXUS_SFX[id].kind}</small>`;
    b.addEventListener('click', guard(async () => {
      const r = await call<Rendered<{ def: unknown }>>('sfx', { def: nexusSfxDef(id), seed: NEXUS_SFX[id].seed });
      showSfx(r, id);
    }));
    pack.appendChild(b);
  }
  for (const id of Object.keys(NEXUS_MUSIC)) {
    const b = document.createElement('button');
    b.className = 'btn music';
    b.innerHTML = `<span>${id}</span><small>${NEXUS_MUSIC[id].style}</small>`;
    b.title = 'Opens in the composer';
    b.addEventListener('click', () => { showView('composer'); void composeWith(NEXUS_MUSIC[id]); });
    pack.appendChild(b);
  }
  $('packCount').textContent = `${Object.keys(NEXUS_SFX).length} effects · ${Object.keys(NEXUS_MUSIC).length} loops`;
}

function showSfx(r: Rendered<{ def: unknown }>, name: string): void {
  lastSfx = asStereo(r);
  lastSfxName = name;
  $<HTMLTextAreaElement>('sfxJson').value = JSON.stringify(r.def, null, 2);
  $('sfxInfo').textContent = `${(r.l.length / r.sr).toFixed(2)} s · ${r.sr} Hz · ${(r.def as { layers: unknown[] }).layers.length} layers`;
  setScope(lastSfx);
  drawScope();
  player.shot(lastSfx);
}

$('sfxGo').addEventListener('click', guard(async () => {
  const kind = $<HTMLSelectElement>('sfxKind').value;
  const seed = Number($<HTMLInputElement>('sfxSeed').value) || 1;
  const r = await call<Rendered<{ def: unknown }>>('sfx', { kind, seed, pitch: Number($<HTMLInputElement>('sfxPitch').value), length: Number($<HTMLInputElement>('sfxLen').value), sr: SR });
  showSfx(r, `${kind}_${seed}`);
}));
$('sfxDice').addEventListener('click', () => { $<HTMLInputElement>('sfxSeed').value = String(1 + Math.floor(Math.random() * 9999)); $('sfxGo').click(); });
$('sfxReplay').addEventListener('click', () => { if (lastSfx) { setScope(lastSfx); drawScope(); player.shot(lastSfx); } });
$('sfxWav').addEventListener('click', () => { if (lastSfx) downloadBlob(`${lastSfxName}.wav`, wavBytes(lastSfx), 'audio/wav'); else toast('Generate something first', true); });
$('sfxRender').addEventListener('click', guard(async () => {
  const def = JSON.parse($<HTMLTextAreaElement>('sfxJson').value);
  const r = await call<Rendered<{ def: unknown }>>('sfx', { def, seed: Number($<HTMLInputElement>('sfxSeed').value) || 1, sr: SR });
  showSfx(r, 'custom');
}));
$('sfxCopy').addEventListener('click', () => { void navigator.clipboard.writeText($<HTMLTextAreaElement>('sfxJson').value); toast('Copied'); });

// ================================================================ COMPOSER
let song: Song | null = null;
let audio: Stereo | null = null;
let cursor = 0;
let rollNotes: { name: string; notes: { s: number; d: number; m: number }[] }[] = [];
let renderToken = 0;

function buildComposer(): void {
  const st = $<HTMLSelectElement>('cStyle');
  for (const s of STYLES) st.add(new Option(s, s));
  const key = $<HTMLSelectElement>('cKey');
  key.add(new Option('auto', ''));
  for (const k of ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) key.add(new Option(k, k));
  const sc = $<HTMLSelectElement>('cScale');
  sc.add(new Option('auto', ''));
  for (const s of Object.keys(SCALES)) sc.add(new Option(s.replace('_', ' '), s));
}

function stopRender(): void { renderToken++; setProgress(null); }
function setProgress(f: number | null, label = ''): void {
  const p = $('progress');
  p.hidden = f === null;
  if (f !== null) {
    (p.firstElementChild as HTMLElement).style.width = `${Math.round(f * 100)}%`;
    p.lastElementChild!.textContent = label;
  }
}

async function composeWith(opts: ComposeOpts): Promise<void> {
  const my = ++renderToken;
  player.stopTransport();
  $<HTMLSelectElement>('cStyle').value = opts.style;
  $<HTMLSelectElement>('cKey').value = opts.key ?? '';
  $<HTMLSelectElement>('cScale').value = (opts.scale as string) ?? '';
  if (opts.bpm) $<HTMLInputElement>('cBpm').value = String(opts.bpm);
  if (opts.bars) $<HTMLSelectElement>('cBars').value = String(opts.bars);
  if (opts.seed !== undefined) $<HTMLInputElement>('cSeed').value = String(opts.seed);
  $<HTMLInputElement>('cIntro').checked = opts.intro !== false;
  $<HTMLInputElement>('cLoop').checked = !!opts.loop;
  $('compose').setAttribute('disabled', '');
  try {
    setProgress(0, 'composing');
    const r = await call<Rendered<{ song: Song }>>('compose', { opts, sr: SR }, (f, label) => my === renderToken && setProgress(f, label));
    if (my !== renderToken) return;
    adopt(r.song, asStereo(r));
  } finally {
    if (my === renderToken) setProgress(null);
    $('compose').removeAttribute('disabled');
  }
}

function readComposeOpts(): ComposeOpts {
  const bpm = Number($<HTMLInputElement>('cBpm').value);
  return {
    style: $<HTMLSelectElement>('cStyle').value as ComposeOpts['style'],
    key: $<HTMLSelectElement>('cKey').value || undefined,
    scale: $<HTMLSelectElement>('cScale').value || undefined,
    bpm: bpm >= 40 ? bpm : undefined,
    bars: Number($<HTMLSelectElement>('cBars').value),
    seed: Number($<HTMLInputElement>('cSeed').value) || 1,
    intro: $<HTMLInputElement>('cIntro').checked,
    loop: $<HTMLInputElement>('cLoop').checked,
  };
}

function adopt(s: Song, a: Stereo): void {
  song = s;
  audio = a;
  cursor = Math.min(cursor, a.l.length / a.sr - 0.1);
  if (cursor < 0) cursor = 0;
  setScope(a);
  drawScope();
  $<HTMLTextAreaElement>('songJson').value = JSON.stringify(s, null, 1);
  $('songTitle').textContent = `${s.title ?? 'song'} · ${s.bpm} bpm`;
  rollNotes = s.tracks.map((t) => ({ name: t.name, notes: trackNotes(s, t).map((n) => ({ s: n.start, d: n.dur, m: n.midi })) }));
  for (const id of ['tPlay', 'tStop', 'dlWav', 'dlJson', 'report']) $(id).removeAttribute('disabled');
  buildTrackRows();
  drawRoll();
  updateTransportUi();
}

function buildTrackRows(): void {
  const box = $('tracks');
  box.innerHTML = '';
  song!.tracks.forEach((t, i) => {
    const row = document.createElement('div');
    row.className = 'trk';
    const patchLabel = typeof t.patch === 'string' ? t.patch : (t.patch.id ?? 'inline patch');
    row.innerHTML = `<span class="dot" style="background:hsl(${hue(t.name)} 90% 62%)"></span><span class="nm">${t.name}</span><span class="pt" title="${patchLabel}">${patchLabel}</span>
      <input type="range" min="0" max="2.5" step="0.05" value="${t.gain ?? 1}" aria-label="${t.name} gain" />
      <button class="tbtn m${t.mute ? ' on' : ''}" title="Mute">M</button><button class="tbtn s${t.solo ? ' on' : ''}" title="Solo">S</button>`;
    const [gain, m, s] = [row.querySelector('input')!, row.querySelector('.m')!, row.querySelector('.s')!];
    gain.addEventListener('change', () => { t.gain = Number(gain.value); rerender(); });
    m.addEventListener('click', () => { t.mute = !t.mute; m.classList.toggle('on', !!t.mute); rerender(); });
    s.addEventListener('click', () => { t.solo = !t.solo; s.classList.toggle('on', !!t.solo); rerender(); });
    box.appendChild(row);
    void i;
  });
}

let rerenderTimer = 0;
function rerender(): void {
  clearTimeout(rerenderTimer);
  rerenderTimer = window.setTimeout(guard(async () => {
    if (!song) return;
    const wasPlaying = player.playing;
    const pos = player.position() ?? cursor;
    const my = ++renderToken;
    setProgress(0, 'mixing');
    const r = await call<Rendered>('song', { song, sr: SR }, (f, label) => my === renderToken && setProgress(f, label));
    if (my !== renderToken) return;
    setProgress(null);
    audio = asStereo(r);
    $<HTMLTextAreaElement>('songJson').value = JSON.stringify(song, null, 1);
    setScope(audio);
    drawScope();
    drawRoll();
    if (wasPlaying) { cursor = pos; player.playTransport(audio, cursor, !!song.loop); }
  }), 220);
}

// piano roll ------------------------------------------------
function drawRoll(): void {
  const c = $<HTMLCanvasElement>('rollCanvas');
  if (!song || !c.parentElement || !c.parentElement.clientWidth) return;
  const laneH = 30, head = 18, lanes = rollNotes.length;
  c.style.height = `${head + lanes * laneH}px`;
  const g = fit(c);
  const dpr = c.width / c.clientWidth;
  g.clearRect(0, 0, c.width, c.height);
  const total = audio ? audio.l.length / audio.sr : (song.bars * 4 * 60) / song.bpm;
  const W = c.width, spb = 60 / song.bpm;
  g.font = `${10 * dpr}px system-ui`;
  g.textBaseline = 'top';
  for (let b = 0; b * spb * 4 < total; b++) {
    const x = ((b * 4 * spb) / total) * W;
    g.fillStyle = b % 4 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)';
    g.fillRect(x, 0, 1, c.height);
    if (b % 2 === 0) { g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillText(String(b + 1), x + 4 * dpr, 3 * dpr); }
  }
  rollNotes.forEach((lane, li) => {
    const y0 = (head + li * laneH) * dpr;
    if (li % 2) { g.fillStyle = 'rgba(255,255,255,0.025)'; g.fillRect(0, y0, W, laneH * dpr); }
    const ms = lane.notes.map((n) => n.m);
    const lo = Math.min(...ms), hi = Math.max(...ms), span = Math.max(1, hi - lo);
    g.fillStyle = `hsl(${hue(lane.name)} 90% 62%)`;
    for (const n of lane.notes) {
      const x = (n.s / total) * W, w = Math.max(1.5 * dpr, (n.d / total) * W - 1);
      const y = hi === lo ? y0 + (laneH * dpr) / 2 - 3 * dpr : y0 + (1 - (n.m - lo) / span) * (laneH - 8) * dpr + 2 * dpr;
      g.fillRect(x, y, w, hi === lo ? 6 * dpr : 4 * dpr);
    }
  });
}
$('roll').addEventListener('pointerdown', (e) => {
  if (!audio) return;
  const r = $('roll').getBoundingClientRect();
  cursor = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (audio.l.length / audio.sr);
  if (player.playing) player.playTransport(audio, cursor, !!song?.loop);
  updateTransportUi();
});

// transport ---------------------------------------------------
function togglePlay(): void {
  if (!audio) return;
  if (player.playing) { cursor = player.position() ?? 0; player.stopTransport(); } else player.playTransport(audio, cursor, !!song?.loop);
  updateTransportUi();
}
function updateTransportUi(): void {
  $('tPlay').textContent = player.playing ? '⏸' : '▶';
  const total = audio ? audio.l.length / audio.sr : 0;
  const pos = player.position() ?? cursor;
  $('tTime').textContent = `${fmtTime(pos)} / ${fmtTime(total)}`;
  const head = $('rollHead');
  head.style.transform = `translateX(${total ? (pos / total) * $('roll').clientWidth : 0}px)`;
}
player.onTransportEnd = () => { if (!player.playing) { if (audio && cursor >= audio.l.length / audio.sr - 0.2) cursor = 0; updateTransportUi(); } };
$('tPlay').addEventListener('click', togglePlay);
$('tStop').addEventListener('click', () => { player.stopTransport(false); cursor = 0; updateTransportUi(); });
$('compose').addEventListener('click', guard(() => composeWith(readComposeOpts())));
$('cDice').addEventListener('click', () => { $<HTMLInputElement>('cSeed').value = String(1 + Math.floor(Math.random() * 9999)); $('compose').click(); });
$('dlWav').addEventListener('click', () => { if (audio) downloadBlob(`${(song?.title ?? 'song').replace(/[^\w.-]+/g, '_')}.wav`, wavBytes(audio), 'audio/wav'); });
$('dlJson').addEventListener('click', () => { if (song) downloadBlob(`${(song.title ?? 'song').replace(/[^\w.-]+/g, '_')}.json`, JSON.stringify(song, null, 1), 'application/json'); });

$('songApply').addEventListener('click', guard(async () => {
  const s = JSON.parse($<HTMLTextAreaElement>('songJson').value) as Song;
  if (!Array.isArray(s.tracks) || !s.bpm || !s.bars) throw new Error('a song needs bpm, bars and tracks');
  player.stopTransport(false);
  const my = ++renderToken;
  setProgress(0, 'mixing');
  const r = await call<Rendered>('song', { song: s, sr: SR }, (f, label) => my === renderToken && setProgress(f, label));
  setProgress(null);
  adopt(s, asStereo(r));
  toast('Rendered');
}));
$('songBalance').addEventListener('click', guard(async () => {
  const s = JSON.parse($<HTMLTextAreaElement>('songJson').value) as Song;
  setProgress(0.3, 'measuring');
  const r = await call<{ song: Song }>('balance', { song: s });
  setProgress(null);
  $<HTMLTextAreaElement>('songJson').value = JSON.stringify(r.song, null, 1);
  $('songApply').click();
}));

$('report').addEventListener('click', guard(async () => {
  if (!song) return;
  $('reportBox').textContent = 'measuring…';
  const r = await call<{ report: { tracks: { name: string; patch: string; notes: number; loudnessDb: number; peakDb: number; centroidHz: number }[]; master: { rmsDb: number; peakDb: number; centroidHz: number; bands: Record<string, number> } } }>('report', { song });
  const meter = (db: number) => `<div class="meter"><i style="width:${Math.max(2, Math.min(100, ((db + 40) / 30) * 100))}%"></i></div>`;
  $('reportBox').innerHTML = `<table class="rep"><tr><th>Track</th><th style="width:34%">Loudness</th><th>dB</th><th>Peak</th><th>Centroid</th></tr>${r.report.tracks
    .map((t) => `<tr><td>${t.name}</td><td>${meter(t.loudnessDb)}</td><td class="mono">${t.loudnessDb}</td><td class="mono">${t.peakDb}</td><td class="mono">${t.centroidHz} Hz</td></tr>`)
    .join('')}</table><p class="hint">Master: rms ${r.report.master.rmsDb} dB · peak ${r.report.master.peakDb} dB · centroid ${r.report.master.centroidHz} Hz<br/>Bands: ${Object.entries(r.report.master.bands).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(' · ')}</p>`;
}));

// ---------------------------------------------------------------- frame loop
function frame(): void {
  drawSpectrum();
  if (player.playing) {
    updateTransportUi();
    const p = player.position();
    if (p !== null) cursor = p;
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
buildChips();
buildNoteSelect();
buildPiano();
buildWaveSelect();
buildEffects();
buildComposer();
applyFilter();
drawWave();
drawScope();
const start = location.hash.slice(1);
showView(start in VIEWS ? start : 'instruments');
selectPatch(BANK.find((p) => p.id === 'lead.super.open.wide.vib')!, false);
window.addEventListener('resize', () => { renderRows(); drawScope(); drawWave(); drawRoll(); updateTransportUi(); });
requestAnimationFrame(frame);
(window as unknown as { synthforge: unknown }).synthforge = { ready: true, patches: BANK.length };
