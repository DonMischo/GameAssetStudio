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

/** Sharp, faceted shading instead of smooth. */
function flat(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = g.toNonIndexed();
  g.dispose();
  f.computeVertexNormals();
  return f;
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
      case 'pyramid': { const g = new THREE.ConeGeometry(0.62, 1, 4, 1); g.rotateY(Math.PI / 4); return flat(g); }
      case 'capsule': return new THREE.CapsuleGeometry(0.25, 0.5, 6, 16);
      case 'tube': return new THREE.LatheGeometry([[0.32, -0.5], [0.42, -0.5], [0.42, 0.5], [0.32, 0.5], [0.32, -0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 36);
      case 'knot': return new THREE.TorusKnotGeometry(0.3, 0.09, 120, 12, 2, 3);
      case 'crystal': return flat(new THREE.LatheGeometry([[0, -0.5], [0.15, -0.28], [0.15, 0.2], [0, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 6));
      case 'dome': return new THREE.SphereGeometry(0.5, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
      case 'funnel': return new THREE.CylinderGeometry(0.5, 0.05, 1, 40, 10, true);
      case 'plane': { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; }
      case 'disc': { const g = new THREE.CircleGeometry(0.5, 56); g.rotateX(-Math.PI / 2); return g; }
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
