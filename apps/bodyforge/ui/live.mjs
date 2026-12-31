// The live view of the slider page: MakeHuman's base mesh, reshaped in the browser while a slider moves.
// It is a sketch of the body, not the built file: the full mesh with the skin's own picture, underwear,
// cropped hair and eyes drawn by the shader, and the clothes and hair it wears, fitted here as the build
// fits them. Brows, the shading of the hollows and the chosen detail level only come with a build.
import { byName, morph, readShape, shapeStack } from '/src/shape.mjs';
import { dress, measure, meshNormals, pattern, unpack } from '/src/wear.mjs';

const VERT = `#version 300 es
in vec3 aPos; in vec3 aNormal; in vec2 aUv; in vec4 aMask; in vec3 aEye;
uniform mat4 uProj, uView;
out vec3 vPos, vNormal, vEye; out vec2 vUv; out vec4 vMask;
void main() { vPos = aPos; vNormal = aNormal; vUv = aUv; vMask = aMask; vEye = aEye; gl_Position = uProj * uView * vec4(aPos, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vPos, vNormal, vEye; in vec2 vUv; in vec4 vMask;   // mask: trunk, chest, hair, eye
uniform sampler2D uSkin, uSuit, uEyes;
uniform vec3 uGain, uHair, uCloth, uCam, uHave;             // have: skin, hair picture, eye picture
uniform vec4 uBands;                                       // briefs from..to, top from..to, in metres
uniform vec3 uWear;                                        // briefs, top, hair: 0 or 1
uniform float uH, uHairLine, uRough;
out vec4 colour;
float soft(float d, float width) { return clamp(d / width, 0.0, 1.0); }
void main() {
  vec3 n = normalize(vNormal);
  vec3 c;
  float rough = uRough;
  if (vMask.w > 0.5) {
    vec3 e = normalize(vEye);
    c = e.z > 0.0 && uHave.z > 0.5 ? texture(uEyes, vec2(0.289) + e.xy * 0.272).rgb : vec3(0.78, 0.76, 0.74);
    rough = 0.12;
  } else {
    c = (uHave.x > 0.5 ? texture(uSkin, vUv).rgb : vec3(0.8, 0.62, 0.52)) * uGain;
    if (uWear.z > 0.5 && uHave.y > 0.5) {
      vec3 s = texture(uSuit, vUv).rgb;
      float tone = max(s.r, max(s.g, s.b));
      float painted = clamp((0.3 - tone) / 0.12, 0.0, 1.0);
      float hair = max(painted, clamp((vMask.z - 0.75) / 0.2, 0.0, 1.0)) * soft(vPos.y - uHairLine, 0.01 * uH);
      float strands = painted > 0.5 ? clamp(tone / 0.12, 0.55, 1.3) : 0.9;
      c = mix(c, min(uHair * strands, vec3(0.6)), hair);
      rough = max(rough, hair * 0.95);
    }
    float y = vPos.y;
    float briefs = uWear.x * soft(uBands.y - y, 0.004 * uH) * soft(y - uBands.x, 0.004 * uH) * clamp((vMask.x - 0.5) / 0.2, 0.0, 1.0);
    c = mix(c, uCloth * (1.0 + 0.5 * soft(y - (uBands.y - 0.016 * uH), 0.002 * uH)), briefs);
    float top = uWear.y * soft(uBands.w - y, 0.004 * uH) * soft(y - uBands.z, 0.004 * uH) * clamp((vMask.y - 0.6) / 0.15, 0.0, 1.0);
    c = mix(c, uCloth, top);
    rough = max(rough, max(briefs, top) * 0.9);
  }
  vec3 albedo = pow(c, vec3(2.2));
  vec3 view = normalize(uCam - vPos);
  vec3 light = mix(vec3(0.20, 0.17, 0.16), vec3(0.42, 0.44, 0.48), n.y * 0.5 + 0.5);
  float shine = 0.0;
  vec3 dirs[3] = vec3[3](normalize(vec3(0.45, 0.6, 0.75)), normalize(vec3(-0.75, 0.25, 0.45)), normalize(vec3(-0.25, 0.5, -0.9)));
  vec3 tints[3] = vec3[3](vec3(1.0, 0.96, 0.9) * 0.95, vec3(0.75, 0.85, 1.0) * 0.3, vec3(1.0) * 0.35);
  for (int i = 0; i < 3; i++) {
    light += tints[i] * clamp((dot(n, dirs[i]) + 0.25) / 1.25, 0.0, 1.0);   // wrapped: skin has no hard shadow edge
    shine += tints[i].g * pow(max(dot(n, normalize(dirs[i] + view)), 0.0), mix(90.0, 6.0, rough));
  }
  vec3 lit = albedo * light + vec3(shine) * mix(0.3, 0.02, rough);
  colour = vec4(pow(lit, vec3(1.0 / 2.2)), 1.0);
}`;

// cloth: a colour times its weave, or a MakeHuman asset's own picture; seen from both sides
const CLOTH_VERT = `#version 300 es
in vec3 aPos; in vec3 aNormal; in vec2 aUv;
uniform mat4 uProj, uView;
out vec3 vPos, vNormal; out vec2 vUv;
void main() { vPos = aPos; vNormal = aNormal; vUv = aUv; gl_Position = uProj * uView * vec4(aPos, 1.0); }`;
const CLOTH_FRAG = `#version 300 es
precision highp float;
in vec3 vPos, vNormal; in vec2 vUv;
uniform sampler2D uTex;
uniform vec3 uColour, uCam;
uniform float uRough, uMetal, uEmit;
uniform int uMode;                                         // 0 weave, 1 picture, 2 picture dyed
out vec4 colour;
void main() {
  vec4 t = texture(uTex, vUv);
  vec3 c = uColour * t.r;
  if (uMode > 0) {
    if (t.a < 0.5) discard;
    c = uMode == 2 ? min(uColour * max(t.r, max(t.g, t.b)) / 0.55, vec3(1.0)) : t.rgb;
  }
  vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal);
  vec3 albedo = pow(c, vec3(2.2));
  vec3 view = normalize(uCam - vPos);
  vec3 light = mix(vec3(0.20, 0.17, 0.16), vec3(0.42, 0.44, 0.48), n.y * 0.5 + 0.5);
  float shine = 0.0;
  vec3 dirs[3] = vec3[3](normalize(vec3(0.45, 0.6, 0.75)), normalize(vec3(-0.75, 0.25, 0.45)), normalize(vec3(-0.25, 0.5, -0.9)));
  vec3 tints[3] = vec3[3](vec3(1.0, 0.96, 0.9) * 0.95, vec3(0.75, 0.85, 1.0) * 0.3, vec3(1.0) * 0.35);
  for (int i = 0; i < 3; i++) {
    light += tints[i] * clamp((dot(n, dirs[i]) + 0.1) / 1.1, 0.0, 1.0);
    shine += tints[i].g * pow(max(dot(n, normalize(dirs[i] + view)), 0.0), mix(90.0, 6.0, uRough));
  }
  vec3 lit = albedo * light * (1.0 - 0.6 * uMetal) + mix(vec3(1.0), albedo * 3.0, uMetal) * shine * 0.35 * (1.0 - uRough) * (1.0 - uRough) * (1.0 + 5.0 * uMetal) + albedo * uEmit;
  colour = vec4(pow(lit, vec3(1.0 / 2.2)), 1.0);
}`;

const SUIT = 'young_caucasian_male_special_suit'; // MakeHuman's skin with cropped hair painted on it

function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}

function lookAt(eye, at) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const z = norm(sub(eye, at)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}

/**
 * Starts the live view in a canvas. Returns { update(job), view(name), look } or throws when the browser
 * has no WebGL 2 or the page server has no mesh to offer. job is what recipe.mjs resolve() returns.
 */
export async function createLive(canvas, { onBusy = () => {} } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) throw new Error('this browser has no WebGL 2');
  const get = async (path, as) => {
    const r = await fetch('/api/live/' + path);
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `${path}: ${r.status}`);
    return r[as]();
  };
  const [kit, raw] = await Promise.all([get('kit', 'json'), get('mesh', 'arrayBuffer')]);
  const headLength = new DataView(raw).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, headLength)));
  const array = (name) => {
    const [at, length, type] = head.arrays[name];
    const C = globalThis[type];
    return new C(raw.slice(4 + headLength + at, 4 + headLength + at + length * C.BYTES_PER_ELEMENT));
  };
  const base = array('base'), vmap = array('vmap'), uv = array('uv'), kind = array('kind'), tri = array('tri'), trunk = array('trunk'), chest = array('chest');
  // clothes are cut by these measures; without MakeHuman's weights there are none
  let M = null;
  try {
    if (head.parts?.length) M = measure({ base, bodyPoints: head.bodyPoints, parts: array('parts'), joints: head.joints, btri: array('btri') });
  } catch (e) {
    console.warn('live view: no clothes,', e.message);
  }
  const keys = new Set(kit.keys), names = byName(kit.keys);
  const drawn = head.drawn, points = head.points, bodyPoints = head.bodyPoints;

  // ---- what never changes: layout, masks, the eyes' own directions ------------------------------
  const mask = new Float32Array(drawn * 4);
  const eyeDir = new Float32Array(drawn * 3);
  const centres = [null, [0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i < drawn; i++) if (kind[i]) { const c = centres[kind[i]], v = vmap[i] * 3; c[0] += base[v]; c[1] += base[v + 1]; c[2] += base[v + 2]; c[3]++; }
  const eyePoints = [];
  for (let i = 0; i < drawn; i++) {
    const v = vmap[i];
    if (!kind[i]) { mask[i * 4] = trunk[v]; mask[i * 4 + 1] = chest[v]; continue; }
    const c = centres[kind[i]];
    mask[i * 4 + 3] = 1;
    for (let k = 0; k < 3; k++) eyeDir[i * 3 + k] = base[v * 3 + k] - c[k] / c[3];
    eyePoints.push(v);
  }

  const link = (vert, frag) => {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('shader: ' + gl.getProgramInfoLog(p));
    return p;
  };
  const program = link(VERT, FRAG), clothProgram = link(CLOTH_VERT, CLOTH_FRAG);
  gl.useProgram(program);
  const U = (name) => gl.getUniformLocation(program, name);
  const CU = (name) => gl.getUniformLocation(clothProgram, name);
  const bodyVao = gl.createVertexArray();
  gl.bindVertexArray(bodyVao);
  const buffer = (name, size, data, usage = gl.STATIC_DRAW, of = program) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    const at = gl.getAttribLocation(of, name);
    if (at >= 0) { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0); }
    return b;
  };
  const position = new Float32Array(drawn * 3), normal = new Float32Array(drawn * 3);
  const positionBuffer = buffer('aPos', 3, position, gl.DYNAMIC_DRAW);
  const normalBuffer = buffer('aNormal', 3, normal, gl.DYNAMIC_DRAW);
  buffer('aUv', 2, uv);
  const maskBuffer = buffer('aMask', 4, mask);
  buffer('aEye', 3, eyeDir);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tri, gl.DYNAMIC_DRAW);
  let shown = tri.length, hiddenKey = '';
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

  // ---- pictures ------------------------------------------------------------------------------
  const have = [0, 0, 0];
  const textures = ['uSkin', 'uSuit', 'uEyes'].map((name, unit) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([200, 160, 135, 255]));
    gl.uniform1i(U(name), unit);
    return t;
  });
  const wanted = [null, null, null];
  function picture(unit, path, then) {
    if (wanted[unit] === path) return;
    wanted[unit] = path;
    const img = new Image();
    img.onload = () => {
      if (wanted[unit] !== path) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      have[unit] = 1;
      then?.(img);
      dirty = true;
    };
    img.onerror = () => { if (wanted[unit] === path) { have[unit] = 0; dirty = true; } };
    img.src = '/api/live/' + path;
  }

  // cropped hair: where the hair picture is dark. Read per point as well, which closes the gap the
  // picture leaves along the layout's seam on the back of the head (the build does the same).
  function hairMask(img) {
    const size = 1024;
    const c = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0, size, size);
    const px = c.getImageData(0, 0, size, size).data;
    let hair = new Float32Array(bodyPoints);
    for (let i = 0; i < drawn; i++) {
      if (kind[i]) continue;
      const x = Math.min(size - 1, Math.max(0, Math.floor(uv[i * 2] * size))), y = Math.min(size - 1, Math.max(0, Math.floor((1 - uv[i * 2 + 1]) * size)));
      const o = (y * size + x) * 4;
      hair[vmap[i]] = Math.max(hair[vmap[i]], Math.min(1, Math.max(0, (0.3 - Math.max(px[o], px[o + 1], px[o + 2]) / 255) / 0.12)));
    }
    for (let round = 0; round < 2; round++) {
      const sum = new Float32Array(bodyPoints), count = new Float32Array(bodyPoints);
      for (let t = 0; t < tri.length; t += 3) {
        const a = vmap[tri[t]], b = vmap[tri[t + 1]], d = vmap[tri[t + 2]];
        if (a >= bodyPoints || b >= bodyPoints || d >= bodyPoints) continue;
        sum[a] += hair[b] + hair[d]; sum[b] += hair[a] + hair[d]; sum[d] += hair[a] + hair[b];
        count[a] += 2; count[b] += 2; count[d] += 2;
      }
      hair = hair.map((h, v) => Math.max(h, 0.5 * h + 0.5 * (sum[v] / (count[v] || 1)) > 0.55 ? 1 : 0));
    }
    for (let i = 0; i < drawn; i++) if (!kind[i]) mask[i * 4 + 2] = hair[vmap[i]];
    gl.bindVertexArray(bodyVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, maskBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mask, gl.STATIC_DRAW);
  }
  picture(1, 'skin?name=' + SUIT, hairMask);

  // ---- the body ------------------------------------------------------------------------------
  const shapes = new Map(); // key -> promise of a shape
  const load = (key) => {
    if (!shapes.has(key)) shapes.set(key, get('shape?key=' + encodeURIComponent(key), 'arrayBuffer').then(readShape));
    return shapes.get(key);
  };
  const shaped = new Float32Array(base.length), place = new Float32Array(points * 3), pointNormal = new Float32Array(points * 3);
  const body = { height: 1.75, eyes: 1.62, joints: {}, k: 0.1, low: 0, mid: 0 };
  let look = null;

  // ---- what is worn ----------------------------------------------------------------------------
  const cuts = new Map(), assets = new Map(), weaves = new Map(), pictures = new Map();
  let pieces = []; // { vao, buffers, count, texture, mode, colour, rough, metal, emit }
  const asset = (folder, name) => {
    const key = folder + '/' + name;
    if (!assets.has(key)) {
      assets.set(key, get(`asset?folder=${folder}&name=${encodeURIComponent(name)}`, 'arrayBuffer').then((buf) => {
        const a = unpack(buf);
        return { points: a.head.points, scale: a.head.scale, picture: a.head.texture, v: a.array('v'), w: a.array('w'), off: a.array('off'), hide: a.array('hide'), tri: a.array('tri'), cuv: a.array('cuv') };
      }));
    }
    return assets.get(key);
  };
  const texture = (data, size) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (size) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return t;
  };
  const weave = (name) => {
    if (!weaves.has(name)) { const w = pattern(name); weaves.set(name, texture(w.pixels, w.size)); }
    return weaves.get(name);
  };
  const photo = (folder, name) => {
    const key = folder + '/' + name;
    if (!pictures.has(key)) {
      const entry = { texture: gl.createTexture() }; // one grey dot until the picture has arrived
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([90, 80, 75, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      pictures.set(key, entry);
      const img = new Image();
      img.onload = () => { gl.deleteTexture(entry.texture); entry.texture = texture(img); dirty = true; };
      img.src = `/api/live/assetPicture?folder=${folder}&name=${encodeURIComponent(name)}`;
    }
    return pictures.get(key);
  };
  async function wearing(job) {
    if (!M || !job.wear?.length) return [];
    return Promise.all(job.wear.map(async (w) => (w.kind === 'asset' ? { ...w, asset: await asset(w.folder, w.name) } : w)));
  }
  function putOn(wear) {
    for (const p of pieces) { p.buffers.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(p.vao); }
    pieces = [];
    const { pieces: worn, hidden } = wear.length ? dress(M, shaped, wear, cuts) : { pieces: [], hidden: null };
    const { k, low, mid } = body;
    for (const piece of worn) {
      const at = new Float32Array(piece.positions.length);
      for (let i = 0; i < at.length; i += 3) { at[i] = piece.positions[i] * k; at[i + 1] = (piece.positions[i + 1] - low) * k; at[i + 2] = (piece.positions[i + 2] - mid) * k; }
      const smooth = meshNormals(at, piece.tri);
      const corners = piece.tri.length;
      const pos = new Float32Array(corners * 3), nor = new Float32Array(corners * 3);
      for (let c = 0; c < corners; c++) for (let j = 0; j < 3; j++) { pos[c * 3 + j] = at[piece.tri[c] * 3 + j]; nor[c * 3 + j] = smooth[piece.tri[c] * 3 + j]; }
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buffers = [buffer('aPos', 3, pos, gl.DYNAMIC_DRAW, clothProgram), buffer('aNormal', 3, nor, gl.DYNAMIC_DRAW, clothProgram), buffer('aUv', 2, piece.cuv ?? piece.puv, gl.DYNAMIC_DRAW, clothProgram)];
      const it = piece.item;
      pieces.push(it.kind === 'shell'
        ? { vao, buffers, count: corners, texture: () => weave(it.fabric.pattern), mode: 0, colour: it.colour, rough: it.fabric.roughness, metal: it.fabric.metallic, emit: it.fabric.emission ?? 0 }
        : { vao, buffers, count: corners, texture: () => photo(it.folder, it.name).texture, mode: it.tint ? 2 : 1, colour: it.tint ?? [1, 1, 1], rough: it.folder === 'hair' ? 0.6 : 0.8, metal: 0, emit: 0 });
    }
    gl.bindVertexArray(bodyVao);
    // skin under clothes is not drawn, as it is not built
    const key = hidden ? wear.map((w) => JSON.stringify([w.garment ?? w.name, w.cover, w.near, w.fit?.ease])).join() : '';
    if (key !== hiddenKey) {
      hiddenKey = key;
      let seen = tri;
      if (hidden) {
        const keep = [];
        for (let t = 0; t < tri.length; t += 3) {
          const a = vmap[tri[t]], b = vmap[tri[t + 1]], c = vmap[tri[t + 2]];
          if (a < bodyPoints && b < bodyPoints && c < bodyPoints && hidden[a] && hidden[b] && hidden[c]) continue;
          keep.push(tri[t], tri[t + 1], tri[t + 2]);
        }
        seen = new Uint16Array(keep);
      }
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, seen, gl.DYNAMIC_DRAW);
      shown = seen.length;
    }
  }

  function stand(height) {
    // as the build does: feet on the floor, the given height, the feet around the origin
    let low = Infinity, high = -Infinity;
    for (let v = 0; v < bodyPoints; v++) { const y = shaped[v * 3 + 1]; if (y < low) low = y; if (y > high) high = y; }
    const k = height / (high - low);
    body.k = k;
    body.low = low;
    let back = Infinity, front = -Infinity;
    for (let v = 0; v < bodyPoints; v++) if (shaped[v * 3 + 1] < low + 0.06 / k) { const z = shaped[v * 3 + 2]; if (z < back) back = z; if (z > front) front = z; }
    const mid = (back + front) / 2;
    body.mid = mid;
    gl.bindVertexArray(bodyVao);
    for (let v = 0; v < points; v++) {
      place[v * 3] = shaped[v * 3] * k;
      place[v * 3 + 1] = (shaped[v * 3 + 1] - low) * k;
      place[v * 3 + 2] = (shaped[v * 3 + 2] - mid) * k;
    }
    pointNormal.fill(0);
    for (let t = 0; t < tri.length; t += 3) {
      const a = vmap[tri[t]] * 3, b = vmap[tri[t + 1]] * 3, c = vmap[tri[t + 2]] * 3;
      const ux = place[b] - place[a], uy = place[b + 1] - place[a + 1], uz = place[b + 2] - place[a + 2];
      const wx = place[c] - place[a], wy = place[c + 1] - place[a + 1], wz = place[c + 2] - place[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      for (const p of [a, b, c]) { pointNormal[p] += nx; pointNormal[p + 1] += ny; pointNormal[p + 2] += nz; }
    }
    for (let i = 0; i < drawn; i++) {
      const v = vmap[i] * 3;
      position[i * 3] = place[v]; position[i * 3 + 1] = place[v + 1]; position[i * 3 + 2] = place[v + 2];
      normal[i * 3] = pointNormal[v]; normal[i * 3 + 1] = pointNormal[v + 1]; normal[i * 3 + 2] = pointNormal[v + 2];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, position);
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, normal);
    body.height = height;
    for (const [name, [from, to]] of Object.entries(head.joints)) {
      let y = 0;
      for (let v = from; v <= to; v++) y += place[v * 3 + 1];
      body.joints[name] = y / (to - from + 1);
    }
    body.eyes = eyePoints.reduce((sum, v) => sum + place[v * 3 + 1], 0) / (eyePoints.length || 1);
  }

  let pending = null, working = false;
  async function work() {
    if (working) return;
    working = true;
    while (pending) {
      const job = pending;
      pending = null;
      try {
        const stack = shapeStack(job, kit.macro, keys, names);
        const slow = setTimeout(() => onBusy(true), 150);
        const [loaded, wear] = await Promise.all([Promise.all(stack.map(async ({ key, weight }) => ({ shape: await load(key), weight }))), wearing(job).catch((e) => (console.warn('live view:', e.message), []))]);
        clearTimeout(slow);
        onBusy(false);
        morph(base, loaded, shaped);
        stand(job.height);
        putOn(wear);
        look = job;
        picture(0, 'skin?name=' + encodeURIComponent(job.skin));
        picture(2, 'eye?name=' + encodeURIComponent(job.eyes));
        if (camera.name === 'face') aim('face');
        dirty = true;
      } catch (e) {
        onBusy(false);
        console.warn('live view:', e.message);
      }
    }
    working = false;
  }

  // ---- the camera: drag to turn, wheel to zoom, double-click to reset ----------------------------
  const FOV = (28 * Math.PI) / 180;
  const camera = { name: 'body', yaw: 0.35, pitch: 0.05, zoom: 1, at: [0, 0.95, 0], span: 2.2 };
  const now = { ...camera, at: [...camera.at] };
  function aim(name) {
    camera.name = name;
    if (name === 'face') { camera.at = [0, body.eyes - 0.025 * body.height, 0.04]; camera.span = 0.24 * body.height; }
    else { camera.at = [0, 0.95, 0]; camera.span = 2.2; }
    dirty = true;
  }
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    camera.yaw -= (e.clientX - drag[0]) * 0.01;
    camera.pitch = Math.min(1.2, Math.max(-0.6, camera.pitch + (e.clientY - drag[1]) * 0.006));
    drag = [e.clientX, e.clientY];
    dirty = true;
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { drag = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); camera.zoom = Math.min(2.5, Math.max(0.25, camera.zoom * Math.exp(e.deltaY * 0.001))); dirty = true; }, { passive: false });
  canvas.addEventListener('dblclick', () => { camera.yaw = 0.35; camera.pitch = 0.05; camera.zoom = 1; dirty = true; });

  let dirty = true;
  function frame() {
    requestAnimationFrame(frame);
    const w = Math.round(canvas.clientWidth * devicePixelRatio), h = Math.round(canvas.clientHeight * devicePixelRatio);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; dirty = true; }
    if (!dirty || !look || !w || !h) return;
    let moving = false;
    const ease = (from, to) => { const d = to - from; if (Math.abs(d) > 1e-4) moving = true; return from + d * 0.2; };
    now.yaw = ease(now.yaw, camera.yaw); now.pitch = ease(now.pitch, camera.pitch); now.zoom = ease(now.zoom, camera.zoom); now.span = ease(now.span, camera.span);
    now.at = now.at.map((x, i) => ease(x, camera.at[i]));
    dirty = moving;
    const aspect = w / h;
    const wide = camera.name === 'face' ? now.span : 1.75;
    const distance = (Math.max(now.span, wide / aspect) / 2 / Math.tan(FOV / 2)) * now.zoom;
    const eye = [now.at[0] + distance * Math.sin(now.yaw) * Math.cos(now.pitch), now.at[1] + distance * Math.sin(now.pitch), now.at[2] + distance * Math.cos(now.yaw) * Math.cos(now.pitch)];
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.137, 0.153, 0.18, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const proj = perspective(FOV, aspect, 0.05, 50), seenFrom = lookAt(eye, now.at);
    gl.useProgram(program);
    gl.bindVertexArray(bodyVao);
    gl.enable(gl.CULL_FACE);
    gl.uniformMatrix4fv(U('uProj'), false, proj);
    gl.uniformMatrix4fv(U('uView'), false, seenFrom);
    gl.uniform3fv(U('uCam'), eye);
    const H = body.height, J = body.joints;
    gl.uniform1f(U('uH'), H);
    gl.uniform1f(U('uRough'), look.roughness ?? 0.75);
    gl.uniform1f(U('uHairLine'), (J.head ?? 0.87 * H) + 0.01 * H);
    gl.uniform3fv(U('uGain'), look.skinGain ?? [1, 1, 1]);
    gl.uniform3fv(U('uHair'), look.hairColour ?? [0.09, 0.075, 0.065]);
    gl.uniform3fv(U('uCloth'), look.briefs ?? look.top ?? [0.2, 0.21, 0.24]);
    gl.uniform3fv(U('uHave'), have);
    gl.uniform3f(U('uWear'), look.briefs && J.spine ? 1 : 0, look.top && J.chest ? 1 : 0, look.hair === 'cropped' ? 1 : 0);
    gl.uniform4f(U('uBands'), (J.hip ?? 0) - 0.075 * H, (J.spine ?? 0) - 0.012 * H, (J.chest ?? 0) + 0.012 * H, (J.shoulder ?? 0) - 0.032 * H);
    gl.drawElements(gl.TRIANGLES, shown, gl.UNSIGNED_SHORT, 0);
    if (pieces.length) {
      gl.useProgram(clothProgram);
      gl.disable(gl.CULL_FACE);
      gl.uniformMatrix4fv(CU('uProj'), false, proj);
      gl.uniformMatrix4fv(CU('uView'), false, seenFrom);
      gl.uniform3fv(CU('uCam'), eye);
      gl.uniform1i(CU('uTex'), 3);
      gl.activeTexture(gl.TEXTURE3);
      for (const p of pieces) {
        gl.bindVertexArray(p.vao);
        gl.bindTexture(gl.TEXTURE_2D, p.texture());
        gl.uniform1i(CU('uMode'), p.mode);
        gl.uniform3fv(CU('uColour'), p.colour);
        gl.uniform1f(CU('uRough'), p.rough);
        gl.uniform1f(CU('uMetal'), p.metal);
        gl.uniform1f(CU('uEmit'), p.emit);
        gl.drawArrays(gl.TRIANGLES, 0, p.count);
      }
      gl.bindVertexArray(bodyVao);
    }
  }
  requestAnimationFrame(frame);

  // the big sliders move between a few dozen whole-body shapes: fetch those while nothing else happens
  const ahead = kit.keys.filter((k) => /^macrodetails\/(universal-|[a-z]+-(fe)?male-)(?!.*baby)/.test(k) || /^macrodetails\/[a-z]+-(fe)?male-(child|young|old)$/.test(k));
  (async () => { for (const key of ahead) { if (!pending && !working) await load(key).catch(() => {}); else await new Promise((r) => setTimeout(r, 300)); } })();

  return {
    update(job) { pending = job; work(); },
    view: aim,
    get viewName() { return camera.name; },
  };
}
