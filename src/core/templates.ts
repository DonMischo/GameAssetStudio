// Starter spells. Kids never see an empty canvas: they remix one of these.
// Templates are built through the same ops as everything else.

import { newDoc } from './doc';
import { Store } from './ops';
import type { Op } from './ops';
import type { Doc } from './types';

export interface Template { id: string; name: string; icon: string; blurb: string; view: '2d' | 'iso' | '3d'; build: () => Doc }

function make(name: string, stage: Record<string, unknown>, ops: Op[]): Doc {
  const s = new Store(newDoc(name));
  const all: Op[] = [{ op: 'setName', name }, ...Object.entries(stage).map(([key, value]) => ({ op: 'setStage', key, value })), ...ops];
  const res = s.batch(all);
  const bad = res.find((r) => !r.ok);
  if (bad && !bad.ok) throw new Error(`Template "${name}" is broken: ${bad.error}`);
  return s.doc;
}

const bloom = (strength = 0.6, radius = 0.5): Op => ({ op: 'addFilter', type: 'bloom', params: { strength: strength * 0.65, radius, threshold: 0.3 } });

export const TEMPLATES: Template[] = [
  {
    id: 'sparkle', name: 'Sparkle burst', icon: '🎆', view: '2d', blurb: 'Gold stars explode and fade.',
    build: () => make('Sparkle burst', { view: '2d', loop: 3 }, [
      {
        op: 'addLayer', shape: 'star', spawn: 'burst', name: 'Stars',
        params: { size: 0.36, color: '#ffd23f', intensity: 0.9 }, spawnParams: { count: 70, lifetime: 1.8, speed: 4.2, spread: 180, gravity: 2.2, rest: 0.9 },
        powers: [
          { type: 'spin', params: { speed: 0.6 } },
          { type: 'colorize', params: { from: '#fff3b0', to: '#ff3d6e' } },
          { type: 'grow', params: { from: 1.1, to: 0, ease: 'in' } },
          { type: 'twinkle' },
        ],
      },
      {
        op: 'addLayer', shape: 'ring', spawn: 'burst', name: 'Shock ring', params: { size: 1, color: '#ffffff', opacity: 0.7, intensity: 0.45 },
        spawnParams: { count: 1, lifetime: 0.9, speed: 0, gravity: 0, drag: 0, spread: 0, rest: 1.8 },
        powers: [{ type: 'grow', params: { from: 0.1, to: 5, ease: 'out' } }, { type: 'fade', params: { in: 0, out: 0.9 } }],
      },
      bloom(0.8, 0.6),
    ]),
  },
  {
    id: 'portal', name: 'Magic portal', icon: '🌀', view: 'iso', blurb: 'A ring of sparks that spins forever.',
    build: () => make('Magic portal', { view: 'iso', loop: 6, grid: 'floor' }, [
      {
        op: 'addLayer', shape: 'spark', spawn: 'ring', name: 'Rune ring', params: { size: 0.5, color: '#7df9ff' },
        spawnParams: { count: 24, radius: 2.4, plane: 'floor' },
        powers: [{ type: 'orbit', params: { speed: 0.15, axis: 'y' } }, { type: 'pulse', params: { amount: 0.5, speed: 1, offset: 1 } }, { type: 'rainbow', params: { speed: 0.1, spread: 0.6, light: 0.65 } }],
      },
      {
        op: 'addLayer', shape: 'circle', spawn: 'spiral', name: 'Swirl', params: { size: 0.16, color: '#ffffff' },
        spawnParams: { count: 140, radius: 2.1, turns: 4, plane: 'floor' },
        powers: [{ type: 'orbit', params: { speed: -0.25, axis: 'y' } }, { type: 'ripple', params: { amp: 0.5, waves: 3, speed: 0.5, target: 'y' } }, { type: 'colorize', params: { from: '#b388ff', to: '#00e5ff', by: 'index' } }],
      },
      bloom(1.2, 0.8),
      { op: 'addFilter', type: 'vignette' },
    ]),
  },
  {
    id: 'galaxy', name: 'Tiny galaxy', icon: '🌌', view: '3d', blurb: 'A ball of stars. Drag to orbit!',
    build: () => make('Tiny galaxy', { view: '3d', loop: 8, bg: '#02010a', bg2: '#0a0626' }, [
      {
        op: 'addLayer', shape: 'circle', spawn: 'sphere', name: 'Stars', params: { size: 0.14, color: '#cfe3ff' },
        spawnParams: { count: 600, radius: 3 },
        powers: [{ type: 'spin', params: { speed: 0.05, axis: 'y' } }, { type: 'orbit', params: { speed: 0.04, axis: 'y' } }, { type: 'twinkle', params: { amount: 0.8, speed: 4 } }, { type: 'colorize', params: { from: '#8ec5ff', to: '#ff9ad5', by: 'index' } }],
      },
      { op: 'addLayer', shape: 'sphere', name: 'Core', params: { size: 0.9, color: '#ffd9a0', intensity: 2.2 }, powers: [{ type: 'pulse', params: { amount: 0.12, speed: 0.6 } }] },
      bloom(1.2, 0.9),
    ]),
  },
  {
    id: 'fire', name: 'Campfire', icon: '🔥', view: '2d', blurb: 'Flames lick upward.',
    build: () => make('Campfire', { view: '2d', loop: 4, bg: '#0a0504', bg2: '#240c06' }, [
      {
        op: 'addLayer', shape: 'drop', spawn: 'stream', name: 'Flames', params: { size: 0.8, color: '#ff9a1f', opacity: 0.8, intensity: 0.45 },
        spawnParams: { count: 90, lifetime: 1.4, speed: 1.6, spread: 18, gravity: -2.4, drag: 0.8, area: 0.5 },
        powers: [{ type: 'colorize', params: { from: '#fff2a8', to: '#d1220b' } }, { type: 'grow', params: { from: 1, to: 0, ease: 'in' } }, { type: 'wiggle', params: { amount: 0.35, speed: 2.5, axes: 'x' } }, { type: 'fade', params: { in: 0.08, out: 0.6 } }],
      },
      {
        op: 'addLayer', shape: 'circle', spawn: 'stream', name: 'Embers', params: { size: 0.09, color: '#ffcf70', intensity: 0.9 },
        spawnParams: { count: 30, lifetime: 2.4, speed: 2.5, spread: 40, gravity: -1.2, drag: 0.3, area: 0.4, wild: 1 },
        powers: [{ type: 'wiggle', params: { amount: 0.6, speed: 2 } }, { type: 'fade', params: { in: 0.05, out: 0.7 } }],
      },
      { op: 'moveLayer', layer: 'Embers', to: 0 },
      bloom(1.0, 0.7),
    ]),
  },
  {
    id: 'snow', name: 'Snowfall', icon: '❄️', view: '3d', blurb: 'Soft snow in 3D.',
    build: () => make('Snowfall', { view: '3d', loop: 8, bg: '#0a1330', bg2: '#27406e', grid: 'floor' }, [
      {
        op: 'addLayer', shape: 'circle', spawn: 'stream', name: 'Snow', params: { size: 0.12, color: '#ffffff', look: 'glow', intensity: 0.8, y: 4 },
        spawnParams: { count: 360, lifetime: 5, speed: 0, spread: 180, gravity: 0.5, drag: 0, area: 4 },
        powers: [{ type: 'drift', params: { vx: 0.1, vy: 0, vz: 0 } }, { type: 'wiggle', params: { amount: 0.5, speed: 0.6 } }, { type: 'fade', params: { in: 0.1, out: 0.2 } }],
      },
      { op: 'addLayer', shape: 'cone', name: 'Tree', params: { size: 1.6, color: '#2fa36b', look: 'toon', y: 0.2 }, powers: [] },
      { op: 'addFilter', type: 'vignette', params: { strength: 0.6 } },
      bloom(0.6, 0.5),
    ]),
  },
  {
    id: 'heart', name: 'Heartbeat', icon: '💖', view: '2d', blurb: 'Pulsing hearts with ghost echoes.',
    build: () => make('Heartbeat', { view: '2d', loop: 3, bg: '#14040f', bg2: '#3a0a2e' }, [
      {
        op: 'addLayer', shape: 'heart', spawn: 'line', name: 'Hearts', params: { size: 1.5, color: '#ff4d8d', opacity: 0.45, look: 'flat' },
        spawnParams: { count: 7, length: 0 },
        powers: [{ type: 'echo', params: { delay: 0.12 } }, { type: 'pulse', params: { amount: 0.4, speed: 0.9 } }, { type: 'colorize', params: { from: '#ff4d8d', to: '#ffd0e6', by: 'index' } }],
      },
      bloom(1.0, 0.8),
    ]),
  },
  {
    id: 'wave', name: 'Wave party', icon: '🎉', view: 'iso', blurb: 'A dance floor that ripples.',
    build: () => make('Wave party', { view: 'iso', loop: 4, bg: '#0d0820', bg2: '#291a5c' }, [
      {
        op: 'addLayer', shape: 'cube', spawn: 'grid', name: 'Dance floor', params: { size: 0.72, color: '#ff4fd8', look: 'toon' },
        spawnParams: { count: 100, spacing: 0.85, plane: 'floor' },
        powers: [{ type: 'ripple', params: { amp: 0.9, waves: 2, speed: 0.5, target: 'y' } }, { type: 'rainbow', params: { speed: 0.12, spread: 1.5 } }],
      },
      { op: 'addFilter', type: 'pixelate', params: { size: 3 } },
      bloom(0.5, 0.5),
    ]),
  },
  {
    id: 'glitch', name: 'Glitch city', icon: '👾', view: '2d', blurb: 'Broken pixels and neon.',
    build: () => make('Glitch city', { view: '2d', loop: 4, bg: '#02050c', bg2: '#06112b' }, [
      {
        op: 'addLayer', shape: 'square', spawn: 'line', name: 'Bars', params: { size: 0.5, color: '#00ffa3' },
        spawnParams: { count: 24, length: 11 },
        powers: [{ type: 'ripple', params: { amp: 2.2, waves: 1.4, speed: 0.7 } }, { type: 'scatter', params: { amount: 0.6, axes: 'xy', shake: 6 } }, { type: 'colorize', params: { from: '#00ffa3', to: '#ff2e93', by: 'index' } }, { type: 'stutter', params: { fps: 10 } }],
      },
      { op: 'addFilter', type: 'glitch', params: { amount: 0.7 } },
      { op: 'addFilter', type: 'chromatic', params: { amount: 0.01 } },
      { op: 'addFilter', type: 'crt' },
      bloom(0.7, 0.6),
    ]),
  },
  {
    id: 'spiro', name: 'Spirograph', icon: '🪩', view: '2d', blurb: 'Math drawing with a formula.',
    build: () => make('Spirograph', { view: '2d', loop: 8, bg: '#05060f', bg2: '#12183a' }, [
      {
        op: 'addLayer', shape: 'circle', spawn: 'line', name: 'Pen', params: { size: 0.22, color: '#ffffff' },
        spawnParams: { count: 220, length: 0 },
        powers: [
          { type: 'formula', params: { fx: '(2.2*cos(u*tau*5 + t*0.4) + 1.1*cos(u*tau*11 - t*0.7))', fy: '(2.2*sin(u*tau*5 + t*0.4) + 1.1*sin(u*tau*11 - t*0.7))', fz: '0', fs: '', fr: '', fh: '' } },
          { type: 'rainbow', params: { speed: 0.1, spread: 1.2 } },
        ],
      },
      bloom(1.1, 0.7),
    ]),
  },
  {
    id: 'candy', name: 'Candy shop', icon: '🍬', view: '2d', blurb: 'Shapes filled with other shapes and stripes.',
    build: () => make('Candy shop', { view: '2d', loop: 8, bg: '#1b0a2a', bg2: '#4a1b5e' }, [
      {
        op: 'addLayer', shape: 'star', spawn: 'one', name: 'Big star of hearts', params: { size: 3.4, color: '#fff3c4', look: 'flat', fill: 'shape', fillShape: 'heart', fillColor: '#ff2d75', fillCount: 4, fillScroll: 0.12 },
        powers: [{ type: 'spin', params: { speed: 0.04 } }, { type: 'pulse', params: { amount: 0.08, speed: 0.5 } }],
      },
      {
        op: 'addLayer', shape: 'circle', spawn: 'ring', name: 'Candies', params: { size: 0.85, color: '#ffe4f7', look: 'flat', fill: 'stripes', fillColor: '#8b2cf5', fillCount: 4, fillScroll: 0.6 },
        spawnParams: { count: 8, radius: 3.2 },
        powers: [{ type: 'spin', params: { speed: 0.15 } }],
      },
    ]),
  },
];

export function getTemplate(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
