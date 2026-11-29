// Shared helpers for scenes, transitions and the finishing pass.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const remap = (x, a, b, c, d) => c + (d - c) * clamp((x - a) / (b - a));
export const ease = {
  inQuad: (t) => t * t, outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOut: (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  outCubic: (t) => 1 - Math.pow(1 - t, 3), inCubic: (t) => t * t * t,
  outExpo: (t) => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t),
  outBack: (t) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  outElastic: (t) => t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
};
// exponential approach that is frame-rate independent: x += (target - x) * damp(rate, dt)
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export function rng(seed = 1) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// The film's palette. HOT is the reaction and appears in every world as the one hot accent.
export const PAL = { ink: '#070605', char: '#15120e', line: '#2e2a23', bone: '#f3eee4', soft: '#d8d1c4', mute: '#a8a093', hot: '#ff4b1f', pale: '#ffd9b8' };
export const FONT = { display: '"Bricolage Grotesque", "Arial Narrow", Arial, sans-serif', mono: '"JetBrains Mono", Menlo, Consolas, monospace' };

/* ---------- GLSL you can paste into any shader (classic GLSL: varying, gl_FragColor, texture2D) ---------- */
export const GLSL = {
  noise: /* glsl */`
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash13(vec3 p3){ p3=fract(p3*.1031); p3+=dot(p3,p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
vec3 hash33(vec3 p3){ p3=fract(p3*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yxz+33.33); return fract((p3.xxy+p3.yxx)*p3.zyx); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return s; }
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec3(17.1,9.2,5.7); a*=.5; } return s; }
vec3 curl(vec3 p){ const float e=.1; vec3 dx=vec3(e,0,0), dy=vec3(0,e,0), dz=vec3(0,0,e);
  float x1=vnoise(p+dy+31.4)-vnoise(p-dy+31.4), x2=vnoise(p+dz+17.8)-vnoise(p-dz+17.8);
  float y1=vnoise(p+dz)-vnoise(p-dz), y2=vnoise(p+dx+31.4)-vnoise(p-dx+31.4);
  float z1=vnoise(p+dx+17.8)-vnoise(p-dx+17.8), z2=vnoise(p+dy)-vnoise(p-dy);
  return vec3(x1-x2,y1-y2,z1-z2)/(2.*e); }
`,
  color: /* glsl */`
vec3 toLin(vec3 c){ return pow(max(c,0.),vec3(2.2)); }
vec3 toSrgb(vec3 c){ return pow(max(c,0.),vec3(1./2.2)); }
float luma(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
const vec3 HOT=vec3(1.,.07,.012);      // #ff4b1f in linear light
const vec3 BONE=vec3(.896,.851,.774);
const vec3 INK=vec3(.0021,.0018,.0015);
`,
};

/* ---------- render targets ---------- */
let floatOK = null;
export function target(renderer, w, h, o = {}) {
  if (floatOK === null) { const gl = renderer.getContext(); floatOK = !!(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float')); }
  const t = new THREE.WebGLRenderTarget(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)), {
    type: o.type || (floatOK ? THREE.HalfFloatType : THREE.UnsignedByteType), format: THREE.RGBAFormat,
    minFilter: o.filter || THREE.LinearFilter, magFilter: o.filter || THREE.LinearFilter,
    depthBuffer: o.depth !== false, stencilBuffer: false, samples: o.samples || 0, generateMipmaps: false,
  });
  t.texture.colorSpace = THREE.NoColorSpace; t.texture.wrapS = t.texture.wrapT = o.wrap || THREE.ClampToEdgeWrapping;
  if (o.depthTex) { t.depthTexture = new THREE.DepthTexture(t.width, t.height); t.depthTexture.type = THREE.UnsignedIntType; t.depthTexture.format = THREE.DepthFormat; t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter; }
  return t;
}

/* ---------- full-screen pass: write a fragment shader body, get a thing you can render ---------- */
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
const passCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const PASS_VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
// frag: classic GLSL. `varying vec2 vUv;` plus GLSL.noise and GLSL.color are already declared for you.
export function pass(renderer, frag, uniforms = {}, o = {}) {
  const u = {}; for (const k in uniforms) u[k] = { value: uniforms[k] };
  const material = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: PASS_VERT,
    fragmentShader: 'precision highp float;\nvarying vec2 vUv;\n' + GLSL.noise + GLSL.color + frag,
    depthTest: false, depthWrite: false, transparent: !!o.blend, blending: o.blend || THREE.NoBlending, toneMapped: false,
  });
  const mesh = new THREE.Mesh(tri, material); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  return { u, material, mesh, scene,
    render(t = null) { const prev = renderer.autoClear; renderer.autoClear = !o.blend; renderer.setRenderTarget(t); renderer.render(scene, passCam); renderer.autoClear = prev; },
    dispose() { material.dispose(); } };
}

/* ---------- text drawn to a canvas, as a texture for in-world labels and numerals ---------- */
// lines: string or [{ text, size, weight, font: 'display'|'mono', color, gap, track }]. Returns { texture, w, h, aspect, canvas, redraw(lines) }.
export function textTexture(lines, o = {}) {
  const cv = document.createElement('canvas'); const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const out = { texture: tex, canvas: cv, w: 1, h: 1, aspect: 1 };
  out.redraw = (ln) => {
    const L = (typeof ln === 'string' ? [{ text: ln }] : ln).map(l => ({ size: o.size || 96, weight: o.weight || 700, font: o.font || 'display', color: o.color || PAL.bone, gap: 0.22, track: 0, ...l }));
    const pad = o.pad ?? 24; const fontOf = (l) => `${l.weight} ${l.size}px ${FONT[l.font] || l.font}`;
    let w = 0, h = pad * 2; const ms = L.map(l => { g.font = fontOf(l); try { g.letterSpacing = l.track + 'px'; } catch (e) { /* older browsers */ } const m = g.measureText(l.text); w = Math.max(w, m.width); h += l.size * (1 + l.gap); return m; });
    cv.width = Math.min(4096, Math.ceil(w + pad * 2)); cv.height = Math.min(4096, Math.ceil(h));
    if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, cv.width, cv.height); } else g.clearRect(0, 0, cv.width, cv.height);
    let y = pad; g.textBaseline = 'top';
    L.forEach((l, i) => { g.font = fontOf(l); try { g.letterSpacing = l.track + 'px'; } catch (e) { /* older browsers */ } g.fillStyle = l.color;
      const x = o.align === 'center' ? (cv.width - ms[i].width) / 2 : o.align === 'right' ? cv.width - pad - ms[i].width : pad;
      g.fillText(l.text, x, y + l.size * 0.08); y += l.size * (1 + l.gap); });
    out.w = cv.width; out.h = cv.height; out.aspect = cv.width / cv.height; tex.needsUpdate = true; return out;
  };
  return out.redraw(lines);
}

/* ---------- camera framing that respects where the copy sits ---------- */
// Landscape: copy is bottom-left, so the subject is pushed right and a little up. Portrait: copy is the bottom half, so the subject goes up.
// fov is the vertical fov you want in landscape; portrait widens it so the same width stays in frame.
export function frame(cam, s, o = {}) {
  const fov = o.fov ?? 38, a = s.aspect;
  const want = (o.portraitWiden ?? 1) * Math.atan(Math.tan(fov * Math.PI / 360) * clamp(1.25 / a, 1, o.maxWiden ?? 2.1)) * 360 / Math.PI;
  cam.fov = s.portrait ? want : fov; cam.aspect = a;
  const sx = s.portrait ? (o.px ?? 0) : (o.x ?? 0.13), sy = s.portrait ? (o.py ?? 0.19) : (o.y ?? 0.03);
  cam.setViewOffset(s.w, s.h, -sx * s.w, sy * s.h, s.w, s.h); cam.updateProjectionMatrix();
}
export { THREE };
