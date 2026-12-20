// Everything in SynthForge is plain JSON: patches, effects, sfx definitions and songs.
// The same data renders identically in the CLI, the MCP server and the web UI.

export interface Adsr {
  /** attack seconds */ a: number;
  /** decay seconds (time to settle on sustain) */ d: number;
  /** sustain level 0..1 */ s: number;
  /** release seconds (time to -60 dB) */ r: number;
}

export type FilterType = 'lp' | 'hp' | 'bp' | 'notch';

export interface OscSpec {
  /** wavetable name (see WAVE_NAMES), "pulse", or "h:1,0.5,0.25" for custom harmonics */
  wave: string;
  level?: number;
  /** cents */ detune?: number;
  /** octave offset */ octave?: number;
  /** pulse width 0.05..0.95 when wave is "pulse" */ pw?: number;
  /** number of stacked detuned voices */ unison?: number;
  /** total unison spread in cents */ spread?: number;
}

export interface FilterSpec {
  type?: FilterType;
  /** Hz */ cutoff: number;
  /** resonance, 0.5 .. 20 */ q?: number;
  /** filter envelope amount in octaves (uses patch.fenv) */ env?: number;
  /** 0..1, how much the cutoff follows the played pitch */ keytrack?: number;
}

export interface LfoSpec {
  target: 'pitch' | 'cutoff' | 'amp' | 'pwm' | 'fm';
  /** Hz */ rate: number;
  /** pitch: cents, cutoff: octaves, amp: 0..1, pwm: 0..0.4, fm: fraction of the FM index (0..1) */ depth: number;
  /** sh = a new random value every cycle (sample and hold), rsaw = falling saw */
  shape?: 'sine' | 'tri' | 'saw' | 'rsaw' | 'square' | 'sh';
  /** seconds before the LFO fades in */ delay?: number;
}

export type FxSpec = { type: string } & { [key: string]: number | string | boolean | undefined };

export interface FmSpec {
  ratio: number;
  index: number;
  /** time constant of the index decay in seconds (omit = constant index) */ indexDecay?: number;
  /** fraction of the index that remains at sustain, 0..1 */ sustain?: number;
  feedback?: number;
  ratio2?: number;
  index2?: number;
}

export interface PluckSpec {
  /** seconds to -60 dB */ decay: number;
  /** 0 bright .. 1 dull */ damp: number;
  /** pick position 0..0.5 */ pos?: number;
  excite?: 'noise' | 'saw' | 'pulse';
}

export interface Partial2 {
  /** frequency ratio */ r: number;
  /** amplitude */ a: number;
  /** decay time constant in seconds (0 = sustained) */ d?: number;
}

export interface AdditiveSpec {
  partials?: Partial2[];
  /** generate harmonic partials 1..count */ count?: number;
  /** amplitude exponent per harmonic: a = 1/h^rolloff */ rolloff?: number;
  odd?: boolean;
  /** stiffness / inharmonicity coefficient */ inharm?: number;
  /** extra decay speed-up per harmonic (seconds^-1 factor) */ tilt?: number;
  /** nine organ drawbar levels 0..8 */ drawbars?: number[];
  /** drift of the partials in cents */ drift?: number;
}

export interface FormantSpec {
  vowel: 'a' | 'e' | 'i' | 'o' | 'u';
  morph?: { to: 'a' | 'e' | 'i' | 'o' | 'u'; time: number };
  /** scale all formants: <1 male, >1 child */ shift?: number;
  breath?: number;
  q?: number;
  wave?: string;
  unison?: number;
  spread?: number;
}

export interface ModalSpec {
  modes: { r: number; t: number; g: number }[];
  /** strike noise 0..1 */ strike?: number;
  /** strike brightness Hz */ strikeTone?: number;
  decayScale?: number;
  pitchDrop?: { amount: number; time: number };
  /** stretch the mode ratios */ inharm?: number;
}

export interface NoiseSpec {
  color?: 'white' | 'pink' | 'brown';
  type?: FilterType;
  f0: number;
  f1?: number;
  /** seconds for the sweep from f0 to f1 */ sweep?: number;
  curve?: number;
  q?: number;
  /** tone mix: add a sine at the played pitch */ tone?: number;
}

export type DrumKind =
  | 'kick' | 'snare' | 'clap' | 'hat' | 'openhat' | 'tom' | 'rim' | 'cowbell' | 'crash' | 'shaker' | 'snap';

export interface DrumSpec {
  kind: DrumKind;
  /** base pitch in Hz (relative to middle C, other notes transpose) */ pitch?: number;
  /** seconds to -60 dB */ decay?: number;
  /** 0..1 brightness / noise balance */ tone?: number;
  click?: number;
  drive?: number;
  /** pitch sweep amount */ punch?: number;
}

export type Engine = 'sub' | 'fm' | 'pluck' | 'additive' | 'formant' | 'modal' | 'noise' | 'drum';

export interface Patch {
  id?: string;
  name?: string;
  family?: string;
  tags?: string[];
  engine: Engine;
  osc?: OscSpec[];
  /** white noise level mixed into the subtractive engine */ noise?: number;
  fm?: FmSpec;
  pluck?: PluckSpec;
  additive?: AdditiveSpec;
  formant?: FormantSpec;
  modal?: ModalSpec;
  noiseGen?: NoiseSpec;
  drum?: DrumSpec;
  amp?: Adsr;
  filter?: FilterSpec;
  fenv?: Adsr;
  lfo?: LfoSpec | LfoSpec[];
  vibrato?: { rate: number; depth: number; delay?: number };
  /** minimum gate time in seconds (drums, bells) */ hold?: number;
  gain?: number;
  /** effects applied to the whole track / one-shot, not per note */ fx?: FxSpec[];
}

// ---------------------------------------------------------------- sound effects

export interface SfxEnv {
  a?: number;
  hold?: number;
  /** seconds from end of hold to -60 dB; default fills the layer */ decay?: number;
  shape?: 'exp' | 'lin' | 'gate';
  /** fade-out seconds for gate shape */ r?: number;
}

export interface SfxLayer {
  type: 'osc' | 'fm' | 'noise' | 'metal';
  wave?: string;
  at?: number;
  dur: number;
  f0?: number;
  f1?: number;
  /** pitch curve exponent, 1 = linear in log-frequency */ curve?: number;
  level?: number;
  pan?: number;
  pw?: number;
  env?: SfxEnv;
  vibrato?: { rate: number; depth: number };
  tremolo?: { rate: number; depth: number };
  fm?: { ratio: number; index: number; indexEnd?: number };
  /** arpeggio / jingle: semitone offsets stepped at rate steps per second */
  steps?: number[];
  rate?: number;
  /** random pitch jumps in semitones at rate steps per second (zaps, glitches) */ jitter?: number;
  color?: 'white' | 'pink' | 'brown';
  filter?: { type: FilterType; f0: number; f1?: number; q?: number; curve?: number; /** wobble: cutoff swings by `depth` octaves at `rate` Hz */ lfo?: { rate: number; depth: number; shape?: 'sine' | 'tri' | 'saw' | 'rsaw' | 'square' | 'sh' } };
  crush?: { bits: number; down?: number };
  drive?: number;
}

export interface SfxDef {
  id?: string;
  layers: SfxLayer[];
  fx?: FxSpec[];
  gain?: number;
  /** render this long; default = longest layer + fx tail */ length?: number;
  /** make the result loop seamlessly */ loop?: boolean;
  /** match this RMS level in dBFS instead of normalizing the peak (peak stays under -1 dBFS) */ rmsDb?: number;
  /** cut the result (reverb tail included) to this many seconds */ maxDur?: number;
}

// ---------------------------------------------------------------- songs

export interface NoteEvent {
  /** start in beats from the clip start */ t: number;
  /** duration in beats */ d: number;
  /** note name ("C#4") or midi number */ n: string | number;
  v?: number;
}

export interface Clip {
  /** start bar, 0-based */ bar: number;
  /** step notation, see docs/FORMAT.md */ steps?: string;
  notes?: NoteEvent[];
  /** tile the clip this many times */ repeat?: number;
  /** semitones */ transpose?: number;
}

export interface Track {
  name: string;
  /** bank id or an inline patch */ patch: string | Patch;
  clips: Clip[];
  gain?: number;
  pan?: number;
  fx?: FxSpec[];
  /** send amounts into the shared reverb / delay buses, 0..1 */ sends?: { reverb?: number; delay?: number };
  duck?: { by: string; amount: number; release: number };
  /** note length factor for step notation, default 0.9 */ gate?: number;
  /** semitones */ transpose?: number;
  mute?: boolean;
  solo?: boolean;
  /** only for drum patches: the note that triggers them, default C4 */ pitch?: string | number;
}

export interface Song {
  title?: string;
  bpm: number;
  bars: number;
  /** 0..0.4 delay of every second 16th step */ swing?: number;
  stepsPerBar?: number;
  sampleRate?: number;
  tracks: Track[];
  buses?: { reverb?: FxSpec; delay?: FxSpec };
  master?: { fx?: FxSpec[]; gain?: number; /** peak target in dBFS */ normalize?: number; /** RMS target in dBFS; wins over normalize, the peak stays under -1 dBFS */ rms?: number };
  /** wrap the tail into the start so the render loops */ loop?: boolean;
  tail?: number;
  seed?: number;
  meta?: Record<string, unknown>;
}

export interface Stereo {
  l: Float32Array;
  r: Float32Array;
  sr: number;
}
