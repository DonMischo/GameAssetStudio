// The Sparkwright document. Plain JSON, no classes, safe to share.

export type ViewMode = '2d' | 'iso' | '3d';

/** A number that can change over time. */
export type Anim =
  | number
  | { kind: 'wave'; base: number; amp: number; speed: number; phase: number; shape: WaveShape }
  | { kind: 'expr'; src: string }
  | { kind: 'curve'; pts: [number, number][]; from: number; to: number; period: number; loop: boolean };

export type WaveShape = 'sin' | 'tri' | 'saw' | 'square' | 'bounce';

/** Two to six colors blended in order. For a layer color it spreads across the copies (by: 'copy') or changes over time. */
export interface Gradient {
  kind: 'gradient';
  stops: string[];
  by: 'copy' | 'time';
  /** laps per second the gradient drifts (0 = still) */
  speed: number;
  /** direction across a shape, in degrees (used by fills) */
  angle: number;
}

export type ParamValue = Anim | Gradient | string | boolean;

export interface PowerInst {
  id: string;
  type: string;
  on: boolean;
  params: Record<string, ParamValue>;
}

export interface FilterInst {
  id: string;
  type: string;
  on: boolean;
  params: Record<string, ParamValue>;
}

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  shape: string;
  /** shape + look + transform parameters (size, color, opacity, ...) */
  params: Record<string, ParamValue>;
  /** how many copies and where they start */
  spawn: { mode: string; params: Record<string, ParamValue> };
  powers: PowerInst[];
}

export interface Pack {
  id: string;
  name: string;
  shapes?: { id: string; name: string; icon?: string; polar: string; sides?: number }[];
  powers?: {
    id: string;
    name: string;
    icon?: string;
    desc?: string;
    params?: { key: string; label: string; min: number; max: number; step?: number; default: number }[];
    /** formulas that ADD to position / scale / rotation; may use the pack's own params */
    dx?: string; dy?: string; dz?: string; ds?: string; drot?: string;
  }[];
}

export interface Stage {
  view: ViewMode;
  bg: string;
  bg2: string;
  /** loop length in seconds */
  loop: number;
  grid: 'none' | 'floor' | 'wall' | 'both';
  seed: number;
  filters: FilterInst[];
}

export interface Doc {
  v: 1;
  name: string;
  stage: Stage;
  layers: Layer[];
  packs: Pack[];
  /** uploaded pictures for fills: id -> small data URL (png/jpeg/webp only) */
  assets: Record<string, string>;
}

export const LIMITS = {
  layers: 24,
  instances: 3000,
  powers: 16,
  filters: 10,
  curvePoints: 128,
  packs: 8,
  assets: 6,
  assetBytes: 160_000,
  assetPixels: 512,
  assetsTotal: 600_000,
};
