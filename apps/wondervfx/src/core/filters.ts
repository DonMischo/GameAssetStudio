// Filters are screen-wide lenses stacked over the whole picture.
// Metadata + GLSL live here as plain strings (no three.js import) so the
// catalog, the UI and the MCP server all see the same list.

import { color, num } from './catalog';
import type { ParamSpec } from './catalog';

export interface FilterDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  params: ParamSpec[];
  /** 'bloom' is handled by a built-in pass; everything else is a fragment body */
  native?: 'bloom';
  /** GLSL body defining: vec4 effect(vec2 uv, vec4 col). Params are available as u_<key>. */
  body?: string;
}

export const FILTERS: Record<string, FilterDef> = Object.create(null);
const add = (f: FilterDef) => { FILTERS[f.id] = f; };

add({
  id: 'bloom', name: 'Glow bloom', icon: '🌟', native: 'bloom',
  desc: 'Bright things bleed light. Pairs with ✨ Glow looks.',
  params: [num('strength', 'Strength', 0.9, 0, 3), num('radius', 'Spread', 0.6, 0, 1.5), num('threshold', 'Only above', 0.15, 0, 1.5)],
});
add({
  id: 'pixelate', name: 'Pixelate', icon: '🟩', desc: 'Chunky retro pixels.',
  params: [num('size', 'Pixel size', 6, 1, 40, 1)],
  body: `vec4 effect(vec2 uv, vec4 col){ vec2 g = uRes / max(1.0, u_size); return texture2D(tDiffuse, (floor(uv*g)+0.5)/g); }`,
});
add({
  id: 'crt', name: 'Old TV', icon: '📺', desc: 'Curved screen, scan-lines and a little flicker.',
  params: [num('curve', 'Curve', 0.25, 0, 1), num('lines', 'Scan-lines', 0.35, 0, 1), num('flicker', 'Flicker', 0.04, 0, 0.3)],
  body: `vec4 effect(vec2 uv, vec4 col){
    vec2 c = uv*2.0-1.0; c *= 1.0 + dot(c,c)*u_curve*0.25; vec2 p = c*0.5+0.5;
    if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0) return vec4(0.0,0.0,0.0,1.0);
    vec4 s = texture2D(tDiffuse,p);
    float ln = 0.5+0.5*sin(p.y*uRes.y*1.6);
    s.rgb *= 1.0 - u_lines*(1.0-ln)*0.6;
    s.rgb *= 1.0 + u_flicker*sin(uTime*60.0);
    s.rgb *= 1.0 - 0.45*dot(c,c)*u_curve;
    return s; }`,
});
add({
  id: 'chromatic', name: 'Color split', icon: '🔴', desc: 'Red, green and blue drift apart.',
  params: [num('amount', 'Amount', 0.008, 0, 0.05, 0.0005), num('angle', 'Direction', 0, -180, 180, 1)],
  body: `vec4 effect(vec2 uv, vec4 col){ float a=radians(u_angle); vec2 d=vec2(cos(a),sin(a))*u_amount;
    return vec4(texture2D(tDiffuse,uv+d).r, texture2D(tDiffuse,uv).g, texture2D(tDiffuse,uv-d).b, 1.0); }`,
});
add({
  id: 'glitch', name: 'Glitch', icon: '👾', desc: 'Digital tearing and jumping blocks.',
  params: [num('amount', 'Amount', 0.5, 0, 1), num('speed', 'Speed', 6, 0, 30), num('blocks', 'Block count', 14, 2, 60, 1)],
  body: `float h1(float n){ return fract(sin(n*91.345)*47453.5453); }
  vec4 effect(vec2 uv, vec4 col){
    float tt = floor(uTime*u_speed); float row = floor(uv.y*u_blocks);
    float on = step(1.0-u_amount*0.6, h1(row+tt*7.1));
    float off = (h1(row*3.7+tt)-0.5)*0.25*u_amount*on;
    vec2 q = vec2(uv.x+off, uv.y);
    float sp = on*0.012*u_amount;
    return vec4(texture2D(tDiffuse,q+vec2(sp,0.0)).r, texture2D(tDiffuse,q).g, texture2D(tDiffuse,q-vec2(sp,0.0)).b, 1.0); }`,
});
add({
  id: 'vignette', name: 'Spotlight', icon: '🔦', desc: 'Darken the corners.',
  params: [num('strength', 'Darkness', 0.7, 0, 1.5), num('softness', 'Softness', 0.5, 0.05, 1)],
  body: `vec4 effect(vec2 uv, vec4 col){ float d = distance(uv, vec2(0.5)) * 1.41421; return vec4(col.rgb * (1.0 - u_strength*smoothstep(1.0-u_softness, 1.0, d)), 1.0); }`,
});
add({
  id: 'grade', name: 'Color tuner', icon: '🎚', desc: 'Hue, vividness, contrast and brightness.',
  params: [num('hue', 'Hue turn', 0, -180, 180, 1), num('sat', 'Vividness', 1, 0, 2.5), num('contrast', 'Contrast', 1, 0.3, 2.5), num('bright', 'Brightness', 0, -0.5, 0.8)],
  body: `vec3 hueRot(vec3 c, float a){ float s=sin(a), co=cos(a); mat3 m = mat3(
      0.299+0.701*co+0.168*s, 0.587-0.587*co+0.330*s, 0.114-0.114*co-0.497*s,
      0.299-0.299*co-0.328*s, 0.587+0.413*co+0.035*s, 0.114-0.114*co+0.292*s,
      0.299-0.300*co+1.250*s, 0.587-0.588*co-1.050*s, 0.114+0.886*co-0.203*s); return clamp(c*m, 0.0, 8.0); }
  vec4 effect(vec2 uv, vec4 col){ vec3 c = hueRot(col.rgb, radians(u_hue)); float l = dot(c, vec3(0.299,0.587,0.114));
    c = mix(vec3(l), c, u_sat); c = (c-0.5)*u_contrast+0.5+u_bright; return vec4(max(c,0.0),1.0); }`,
});
add({
  id: 'posterize', name: 'Poster', icon: '🖼', desc: 'Fewer colors, bolder look.',
  params: [num('levels', 'Color steps', 4, 2, 12, 1)],
  body: `vec4 effect(vec2 uv, vec4 col){ return vec4(floor(col.rgb*u_levels+0.5)/u_levels, 1.0); }`,
});
add({
  id: 'kaleido', name: 'Kaleidoscope', icon: '🔯', desc: 'Mirror the picture into a flower.',
  params: [num('segments', 'Slices', 6, 2, 16, 1), num('spin', 'Spin', 0.1, -1, 1), num('zoom', 'Zoom', 1, 0.3, 3)],
  body: `vec4 effect(vec2 uv, vec4 col){ vec2 p=(uv-0.5)*vec2(uRes.x/uRes.y,1.0)/u_zoom; float a=atan(p.y,p.x)+uTime*u_spin*6.2831853; float r=length(p);
    float k=6.2831853/max(2.0,u_segments); a=mod(a,k); a=abs(a-k*0.5); vec2 q=vec2(cos(a),sin(a))*r; q.x/=uRes.x/uRes.y; return texture2D(tDiffuse, q+0.5); }`,
});
add({
  id: 'wobble', name: 'Water wobble', icon: '🌊', desc: 'The picture ripples like water.',
  params: [num('amount', 'Amount', 0.008, 0, 0.06, 0.0005), num('freq', 'Waves', 14, 1, 60), num('speed', 'Speed', 1.5, 0, 8)],
  body: `vec4 effect(vec2 uv, vec4 col){ vec2 o = vec2(sin(uv.y*u_freq+uTime*u_speed), cos(uv.x*u_freq*0.8+uTime*u_speed*1.3))*u_amount; return texture2D(tDiffuse, uv+o); }`,
});
add({
  id: 'edges', name: 'Outline', icon: '✏️', desc: 'Draw lines around shapes.',
  params: [num('strength', 'Strength', 1.2, 0, 4), color('tint', 'Line color', '#ffffff')],
  body: `vec4 effect(vec2 uv, vec4 col){ vec2 px=1.0/uRes; float l=dot(col.rgb,vec3(0.333));
    float a=dot(texture2D(tDiffuse,uv+vec2(px.x,0.)).rgb,vec3(0.333)); float b=dot(texture2D(tDiffuse,uv+vec2(0.,px.y)).rgb,vec3(0.333));
    float e=clamp((abs(l-a)+abs(l-b))*u_strength*4.0,0.0,1.0); return vec4(mix(col.rgb, u_tint, e), 1.0); }`,
});
add({
  id: 'halftone', name: 'Comic dots', icon: '🔘', desc: 'Newspaper-comic dots.',
  params: [num('size', 'Dot size', 7, 3, 24, 1)],
  body: `vec4 effect(vec2 uv, vec4 col){ vec2 g=uv*uRes/u_size; vec2 f=fract(g)-0.5; float l=dot(col.rgb,vec3(0.299,0.587,0.114));
    float r=sqrt(clamp(l,0.0,1.0))*0.7; float m=smoothstep(r,r-0.15,length(f)); return vec4(col.rgb*(0.25+0.9*m), 1.0); }`,
});
add({
  id: 'grain', name: 'Film grain', icon: '🎞', desc: 'Sprinkle of noise.',
  params: [num('amount', 'Amount', 0.12, 0, 0.6)],
  body: `float h2(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  vec4 effect(vec2 uv, vec4 col){ float n=h2(uv*uRes+fract(uTime)*100.0)-0.5; return vec4(col.rgb+n*u_amount, 1.0); }`,
});
add({
  id: 'blur', name: 'Soft focus', icon: '🌫', desc: 'Dreamy blur.',
  params: [num('radius', 'Blurriness', 3, 0, 14)],
  body: `vec4 effect(vec2 uv, vec4 col){ vec2 px=u_radius/uRes; vec4 s=vec4(0.0);
    for(int i=-2;i<=2;i++){ for(int j=-2;j<=2;j++){ s+=texture2D(tDiffuse, uv+vec2(float(i),float(j))*px*0.5); } } return s/25.0; }`,
});

/** Builds the full fragment shader for a generic filter. */
export function buildFragment(def: FilterDef): string {
  const uniforms = def.params
    .map((p) => (p.type === 'color' ? `uniform vec3 u_${p.key};` : `uniform float u_${p.key};`))
    .join('\n');
  return `precision highp float;
uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;
${uniforms}
${def.body}
void main(){ gl_FragColor = effect(vUv, texture2D(tDiffuse, vUv)); }`;
}
