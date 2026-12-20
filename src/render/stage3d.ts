// One scene, three worlds. The renderer is always 3D; "2D", "isometric" and
// "3D" are only camera presets. The camera is a dolly-zoom rig (a perspective
// camera whose FOV, distance, azimuth and elevation are tweened together), so
// flipping the view morphs smoothly instead of cutting.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { evalNum } from '../core/anim';
import { evalLayer, LayerBuf, makeBuf } from '../core/engine';
import { buildFragment, FILTERS } from '../core/filters';
import type { Doc, Layer, ViewMode } from '../core/types';
import { getGeometry, geometrySig } from './geometry';
import { fillSig, makeFillTexture } from './fills';

interface CamState { az: number; el: number; fov: number; size: number; tx: number; ty: number; tz: number }

const PRESETS: Record<ViewMode, CamState> = {
  '2d': { az: 0, el: 0, fov: 1, size: 10, tx: 0, ty: 0, tz: 0 },
  iso: { az: Math.PI / 4, el: Math.atan(1 / Math.SQRT2), fov: 1, size: 11, tx: 0, ty: 0, tz: 0 },
  '3d': { az: 0.55, el: 0.32, fov: 50, size: 10, tx: 0, ty: 0, tz: 0 },
};

interface LayerView {
  id: string;
  mesh: THREE.InstancedMesh;
  sig: string;
  cap: number;
  alpha: THREE.InstancedBufferAttribute;
  buf: LayerBuf;
  fillSig: string;
  fillTex: THREE.Texture | null;
}

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position, 1.0); }`;

export class Stage3D {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
  private composer!: EffectComposer;
  private renderPass!: RenderPass;
  private outputPass!: OutputPass;
  private passes: { id: string; pass: any; type: string; mat?: THREE.ShaderMaterial }[] = [];
  private filterSig = '';
  private views = new Map<string, LayerView>();
  private bgMesh: THREE.Mesh;
  private bgMat: THREE.ShaderMaterial;
  private gridFloor: THREE.GridHelper;
  private gridWall: THREE.GridHelper;
  private cur: CamState = { ...PRESETS['2d'] };
  private goal: CamState = { ...PRESETS['2d'] };
  private mode: ViewMode = '2d';
  private w = 2;
  private h = 2;
  private lastTime = performance.now();
  private toonMap: THREE.DataTexture;
  private tmpQ = new THREE.Quaternion();
  private tmpE = new THREE.Euler();
  private tmpP = new THREE.Vector3();
  private tmpS = new THREE.Vector3();
  private tmpM = new THREE.Matrix4();
  private tmpC = new THREE.Color();
  private exportSize: [number, number] | null = null;
  private doc: Doc | null = null;
  onCameraChange?: () => void;

  constructor(private host: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage-canvas';
    host.appendChild(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.NoToneMapping;

    // gradient backdrop (drawn in clip space, always behind)
    this.bgMat = new THREE.ShaderMaterial({
      uniforms: { c1: { value: new THREE.Color('#0b0820') }, c2: { value: new THREE.Color('#1b1450') } },
      vertexShader: VERT,
      fragmentShader: `varying vec2 vUv; uniform vec3 c1; uniform vec3 c2; void main(){ float d = distance(vUv, vec2(0.5,0.45)); gl_FragColor = vec4(mix(c2, c1, smoothstep(0.0, 0.85, d)), 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    this.bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bgMat);
    this.bgMesh.frustumCulled = false;
    this.bgMesh.renderOrder = -1000;
    this.scene.add(this.bgMesh);

    // grids
    const mk = () => {
      const g = new THREE.GridHelper(30, 30, 0x7a68d8, 0x40377f);
      const m = g.material as THREE.LineBasicMaterial;
      m.transparent = true; m.opacity = 0.55; m.depthWrite = false;
      g.renderOrder = -500;
      return g;
    };
    this.gridFloor = mk(); this.gridFloor.position.y = -3;
    this.gridWall = mk(); this.gridWall.rotation.x = Math.PI / 2; this.gridWall.position.z = -3;
    this.scene.add(this.gridFloor, this.gridWall);

    // lights follow the camera so shading looks right in every view
    const hemi = new THREE.HemisphereLight(0xcfd8ff, 0x3a2a55, 1.1);
    const dir = new THREE.DirectionalLight(0xffffff, 2.4);
    dir.position.set(3, 5, 4);
    this.camera.add(dir);
    this.scene.add(hemi, this.camera);

    const toon = new Uint8Array([60, 140, 255]);
    this.toonMap = new THREE.DataTexture(toon, 3, 1, THREE.RedFormat);
    this.toonMap.minFilter = this.toonMap.magFilter = THREE.NearestFilter;
    this.toonMap.needsUpdate = true;

    this.buildComposer();
    this.bindControls();
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  // ------------------------------------------------------------------ setup
  private buildComposer() {
    const rt = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.outputPass);
    this.passes = [];
    this.filterSig = '';
  }

  resize() {
    const r = this.host.getBoundingClientRect();
    const [ew, eh] = this.exportSize ?? [0, 0];
    this.w = Math.max(2, Math.round(ew || r.width));
    this.h = Math.max(2, Math.round(eh || r.height));
    this.renderer.setSize(this.w, this.h, !this.exportSize);
    if (this.exportSize) { this.renderer.setPixelRatio(1); this.canvas.style.width = '100%'; this.canvas.style.height = '100%'; }
    else this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.composer.setSize(this.w, this.h);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    for (const p of this.passes) {
      const px = this.renderer.getPixelRatio();
      p.mat?.uniforms.uRes.value.set(this.w * px, this.h * px);
    }
  }

  /** Render at a fixed size (for exports). Pass null to go back to fitting the window. */
  setExportSize(size: [number, number] | null) { this.exportSize = size; this.resize(); }

  // ------------------------------------------------------------------ camera
  setView(mode: ViewMode, instant = false) {
    this.mode = mode;
    const p = PRESETS[mode];
    this.goal = { ...p, size: this.goal.size, tx: 0, ty: 0, tz: 0 };
    if (mode === '3d') { this.goal.size = Math.max(this.goal.size, 9); }
    if (instant) this.cur = { ...this.goal };
  }
  get view() { return this.mode; }

  resetCamera() { this.goal = { ...PRESETS[this.mode] }; }

  private stepCamera(dt: number) {
    const k = 1 - Math.exp(-dt * 7);
    const c = this.cur, g = this.goal;
    c.az += (g.az - c.az) * k; c.el += (g.el - c.el) * k; c.fov += (g.fov - c.fov) * k; c.size += (g.size - c.size) * k;
    c.tx += (g.tx - c.tx) * k; c.ty += (g.ty - c.ty) * k; c.tz += (g.tz - c.tz) * k;
    const fovR = (Math.max(0.5, c.fov) * Math.PI) / 180;
    // size = the smaller side of the view in world units, so narrow windows still show everything
    const vsize = c.size / Math.min(1, this.camera.aspect);
    const dist = vsize / 2 / Math.tan(fovR / 2);
    const ce = Math.cos(c.el);
    this.camera.fov = c.fov;
    this.camera.position.set(c.tx + Math.sin(c.az) * ce * dist, c.ty + Math.sin(c.el) * dist, c.tz + Math.cos(c.az) * ce * dist);
    this.camera.lookAt(c.tx, c.ty, c.tz);
    this.camera.near = Math.max(0.1, dist - 80);
    this.camera.far = dist + 80;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  private bindControls() {
    let down = false, pan = false, lx = 0, ly = 0;
    const el = this.canvas;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => {
      down = true; lx = e.clientX; ly = e.clientY;
      pan = this.mode !== '3d' || e.button === 2 || e.shiftKey;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      if (pan) {
        const unit = this.goal.size / this.h;
        const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
        this.goal.tx -= (right.x * dx - up.x * dy) * unit; this.goal.ty -= (right.y * dx - up.y * dy) * unit; this.goal.tz -= (right.z * dx - up.z * dy) * unit;
      } else {
        this.goal.az -= dx * 0.008;
        this.goal.el = Math.max(-1.45, Math.min(1.45, this.goal.el + dy * 0.008));
      }
      this.onCameraChange?.();
    });
    const up = () => { down = false; };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('dblclick', () => this.resetCamera());
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.goal.size = Math.max(2, Math.min(60, this.goal.size * Math.exp(e.deltaY * 0.0012)));
    }, { passive: false });
  }

  // ------------------------------------------------------------------ document -> scene
  sync(doc: Doc) {
    this.doc = doc;
    const st = doc.stage;
    this.bgMat.uniforms.c1.value.set(st.bg);
    this.bgMat.uniforms.c2.value.set(st.bg2);
    this.gridFloor.visible = st.grid === 'floor' || st.grid === 'both';
    this.gridWall.visible = st.grid === 'wall' || st.grid === 'both';
    this.syncLayers(doc.layers, doc.assets ?? {});
    this.syncFilters(doc);
  }

  private syncLayers(layers: Layer[], assets: Record<string, string>) {
    const keep = new Set<string>();
    layers.forEach((layer, order) => {
      keep.add(layer.id);
      const look = String(layer.params.look ?? 'glow');
      const count = layer.spawn.mode === 'one' ? 1 : Math.min(3000, Math.max(1, Math.round(Number(layer.spawn.params.count) || 1)));
      const cap = Math.max(16, 1 << Math.ceil(Math.log2(count)));
      const sig = `${geometrySig(layer.shape, layer.params)}|${look}|${cap}|${layer.params.face}`;
      let v = this.views.get(layer.id);
      if (!v || v.sig !== sig || v.cap !== cap) {
        if (v) this.disposeView(v);
        v = this.makeView(layer, sig, cap, look);
        this.views.set(layer.id, v);
        this.scene.add(v.mesh);
      }
      this.applyFill(v, layer, assets);
      v.mesh.renderOrder = order;
      v.mesh.visible = layer.visible;
    });
    for (const [id, v] of this.views) if (!keep.has(id)) { this.disposeView(v); this.views.delete(id); }
  }

  /** Swap the fill texture only when the fill actually changed (cheap while dragging other sliders). */
  private applyFill(v: LayerView, layer: Layer, assets: Record<string, string>) {
    const sig = fillSig(layer.params, assets);
    if (sig === v.fillSig) return;
    v.fillTex?.dispose();
    const { tex } = makeFillTexture(layer.params, assets);
    v.fillTex = tex;
    v.fillSig = sig;
    const mat = v.mesh.material as THREE.MeshBasicMaterial;
    mat.map = tex;
    mat.needsUpdate = true;
  }

  private disposeView(v: LayerView) {
    v.fillTex?.dispose();
    this.scene.remove(v.mesh);
    v.mesh.dispose();
    (v.mesh.material as THREE.Material).dispose();
  }

  private makeView(layer: Layer, sig: string, cap: number, look: string): LayerView {
    const geo = getGeometry(layer.shape, layer.params).clone();
    const alpha = new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1);
    alpha.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('instanceAlpha', alpha);
    const mat = this.makeMaterial(look);
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.userData.face = layer.params.face !== false;
    return { id: layer.id, mesh, sig, cap, alpha, buf: makeBuf(cap), fillSig: '\u0000', fillTex: null };
  }

  private makeMaterial(look: string): THREE.Material {
    let m: THREE.Material;
    const common = { transparent: true, side: THREE.DoubleSide, toneMapped: false } as const;
    switch (look) {
      case 'solid': m = new THREE.MeshStandardMaterial({ ...common, roughness: 0.38, metalness: 0.15 }); (m as any).depthWrite = true; break;
      case 'toon': m = new THREE.MeshToonMaterial({ ...common, gradientMap: this.toonMap }); (m as any).depthWrite = true; break;
      case 'wire': m = new THREE.MeshBasicMaterial({ ...common, wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false }); break;
      case 'flat': m = new THREE.MeshBasicMaterial({ ...common, depthWrite: false }); break;
      default: m = new THREE.MeshBasicMaterial({ ...common, blending: THREE.AdditiveBlending, depthWrite: false });
    }
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float instanceAlpha;\nvarying float vIA;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIA = instanceAlpha;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vIA;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= vIA;');
    };
    m.customProgramCacheKey = () => 'alpha-' + look;
    return m;
  }

  private syncFilters(doc: Doc) {
    const active = doc.stage.filters.filter((f) => f.on);
    const sig = active.map((f) => f.id + ':' + f.type).join(',');
    if (sig === this.filterSig) return;
    this.filterSig = sig;
    for (const p of this.passes) { this.composer.removePass(p.pass); p.pass.dispose?.(); p.mat?.dispose(); }
    this.passes = [];
    // insert before OutputPass
    this.composer.removePass(this.outputPass);
    for (const f of active) {
      const def = FILTERS[f.type];
      if (!def) continue;
      if (def.native === 'bloom') {
        const pass = new UnrealBloomPass(new THREE.Vector2(this.w, this.h), 1, 0.5, 0.2);
        this.composer.addPass(pass);
        this.passes.push({ id: f.id, pass, type: f.type });
      } else {
        const uniforms: Record<string, THREE.IUniform> = {
          tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(this.w, this.h) },
        };
        for (const p of def.params) uniforms['u_' + p.key] = { value: p.type === 'color' ? new THREE.Color('#ffffff') : 0 };
        const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: buildFragment(def) });
        const pass = new ShaderPass(mat);
        this.composer.addPass(pass);
        this.passes.push({ id: f.id, pass, type: f.type, mat });
      }
    }
    this.composer.addPass(this.outputPass);
    this.resize();
  }

  // ------------------------------------------------------------------ frame
  /** Evaluate the document at time t and draw it. */
  /** Counter for "Different every time" layouts. Not part of the document, so exports and tests stay repeatable. */
  variation = 0;

  render(t: number) {
    const doc = this.doc;
    if (!doc) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.stepCamera(dt);

    const camQ = this.camera.quaternion;
    for (const layer of doc.layers) {
      const v = this.views.get(layer.id);
      if (!v) continue;
      evalLayer(layer, t, doc.stage, v.buf, { index: doc.layers.indexOf(layer), variation: this.variation });
      const b = v.buf, n = b.count;
      v.mesh.count = n;
      const face = layer.params.face !== false && !(layer.shape && ['sphere', 'cube', 'cone', 'cylinder', 'torus', 'gem'].includes(layer.shape));
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        this.tmpE.set(b.rot[k], b.rot[k + 1], b.rot[k + 2]);
        this.tmpQ.setFromEuler(this.tmpE);
        if (face) this.tmpQ.premultiply(camQ);
        this.tmpP.set(b.pos[k], b.pos[k + 1], b.pos[k + 2]);
        this.tmpS.set(b.scl[k], b.scl[k + 1], b.scl[k + 2]);
        this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
        v.mesh.setMatrixAt(i, this.tmpM);
        const glow = layer.params.look === 'glow' || layer.params.look === 'wire' ? b.glow[i] : 1;
        this.tmpC.setRGB(b.col[k], b.col[k + 1], b.col[k + 2], THREE.SRGBColorSpace);
        v.mesh.setColorAt(i, this.tmpC.multiplyScalar(glow));
        (v.alpha.array as Float32Array)[i] = b.alpha[i];
      }
      if (v.fillTex) v.fillTex.offset.x = ((evalNum(layer.params.fillScroll, { t, i: 0, n: 1, u: 0, age: t, life: 0, r1: 0, r2: 0, r3: 0, x: 0, y: 0, z: 0 }, 0) * t) % 1 + 1) % 1;
      v.mesh.instanceMatrix.needsUpdate = true;
      v.mesh.instanceColor!.needsUpdate = true;
      v.alpha.needsUpdate = true;
    }

    // filters: animatable params
    const env = { t, i: 0, n: 1, u: 0, age: t, life: 0, r1: 0, r2: 0, r3: 0, x: 0, y: 0, z: 0 };
    const active = doc.stage.filters.filter((f) => f.on);
    for (const f of active) {
      const p = this.passes.find((q) => q.id === f.id);
      const def = FILTERS[f.type];
      if (!p || !def) continue;
      if (def.native === 'bloom') {
        const bp = p.pass as UnrealBloomPass;
        bp.strength = evalNum(f.params.strength, env, 1);
        bp.radius = evalNum(f.params.radius, env, 0.5);
        bp.threshold = evalNum(f.params.threshold, env, 0.2);
      } else if (p.mat) {
        p.mat.uniforms.uTime.value = t;
        for (const sp of def.params) {
          const u = p.mat.uniforms['u_' + sp.key];
          if (sp.type === 'color') u.value.set(String(f.params[sp.key] ?? sp.default));
          else u.value = evalNum(f.params[sp.key], env, Number(sp.default));
        }
      }
    }
    this.composer.render();
  }

  /** PNG data URL of whatever was last rendered. */
  snapshot(type = 'image/png'): string { return this.canvas.toDataURL(type); }

  get size(): [number, number] { return [this.canvas.width, this.canvas.height]; }

  dispose() {
    for (const v of this.views.values()) this.disposeView(v);
    this.renderer.dispose();
    this.canvas.remove();
  }
}
