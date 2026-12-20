import * as THREE from 'three';
import { isSolid, outlineFor } from '../core/catalog';
import type { ParamValue } from '../core/types';

const cache = new Map<string, THREE.BufferGeometry>();

export function geometrySig(shape: string, params: Record<string, ParamValue>): string {
  const keys = ['sides', 'points', 'inner', 'hole', 'bite', 'petals', 'depth', 'formula', 'thickness'];
  return shape + '|' + keys.map((k) => (k in params ? `${k}=${typeof params[k] === 'object' ? 0 : params[k]}` : '')).join(',');
}

export function getGeometry(shape: string, params: Record<string, ParamValue>): THREE.BufferGeometry {
  const sig = geometrySig(shape, params);
  const hit = cache.get(sig);
  if (hit) return hit;
  const g = build(shape, params);
  if (cache.size > 80) { for (const v of cache.values()) v.dispose(); cache.clear(); }
  cache.set(sig, g);
  return g;
}

function build(shape: string, params: Record<string, ParamValue>): THREE.BufferGeometry {
  if (isSolid(shape)) {
    switch (shape) {
      case 'sphere': return new THREE.SphereGeometry(0.5, 28, 18);
      case 'cube': return new THREE.BoxGeometry(1, 1, 1);
      case 'cone': return new THREE.ConeGeometry(0.5, 1, 28);
      case 'cylinder': return new THREE.CylinderGeometry(0.4, 0.4, 1, 28);
      case 'torus': return new THREE.TorusGeometry(0.34, 0.15, 14, 32);
      case 'gem': return new THREE.OctahedronGeometry(0.58, 0);
    }
  }
  const o = outlineFor(shape, params) ?? outlineFor('circle', {})!;
  const s = new THREE.Shape(o.outer.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of o.holes ?? []) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const thick = typeof params.thickness === 'number' ? params.thickness : 0;
  if (thick > 0.01) {
    const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, -thick / 2);
    return withPlanarUV(g);
  }
  return withPlanarUV(new THREE.ShapeGeometry(s, 1));
}

/** Fills are mapped from the outline itself: u = x + 0.5, v = y + 0.5 (outlines live in -0.5..0.5). */
function withPlanarUV(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) { uv[i * 2] = pos.getX(i) + 0.5; uv[i * 2 + 1] = pos.getY(i) + 0.5; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
