// fizzle / bed: the heap of charcoal lumps, the ash floor, and the material that makes them glow, cool and ash over.
import * as THREE from 'three';
import { rng, clamp, lerp, ss } from '../../engine/kit.js';

export const FAR = 40;                 // view depth is written to alpha as z / FAR for the depth-of-field pass
const TILE = 0.74;                     // world size of one detail-texture tile
const ENV_SPAN = 9;                    // the height envelope texture covers [-4.5, 4.5] in x and z

/* ---------- one irregular lump: a wobbly sphere cut by random planes, with normals taken from the surface function ---------- */
function lumpGeo(seed, detail) {
  const R = rng(seed), src = new THREE.IcosahedronGeometry(1, detail).attributes.position;
  const planes = [], nP = 7 + Math.floor(R() * 6);
  for (let i = 0; i < nP; i++) { const u = R() * 2 - 1, a = R() * 6.2832, q = Math.sqrt(1 - u * u); planes.push([q * Math.cos(a), u, q * Math.sin(a), 0.5 + 0.36 * R()]); }
  const waves = []; for (let i = 0; i < 6; i++) waves.push([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1, 1.3 + R() * 3.4, R() * 6.2832, 0.035 + 0.075 * R()]);
  const surf = (x, y, z, o) => {
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    let r = 1; for (const w of waves) r += w[5] * Math.sin((x * w[0] + y * w[1] + z * w[2]) * w[3] + w[4]);
    for (const p of planes) { const c = x * p[0] + y * p[1] + z * p[2]; if (c > 1e-3) r = Math.min(r, p[3] / c); }
    o[0] = x * r; o[1] = y * r; o[2] = z * r; };
  // weld the icosphere's duplicate vertices so the vertex shader runs once per corner
  const map = new Map(), pos = [], nor = [], idx = [], P = [0, 0, 0], A = [0, 0, 0], B = [0, 0, 0], e = 0.035;
  for (let i = 0; i < src.count; i++) {
    const x = src.getX(i), y = src.getY(i), z = src.getZ(i), key = Math.round(x * 4096) + ',' + Math.round(y * 4096) + ',' + Math.round(z * 4096);
    let k = map.get(key);
    if (k === undefined) {
      k = pos.length / 3; map.set(key, k); surf(x, y, z, P);
      // two tangents to the direction, then the surface normal by finite differences (plane edges come out lightly bevelled)
      let ax = 0, ay = 1, az = 0; if (Math.abs(y) > 0.8) { ax = 1; ay = 0; }
      let t1x = y * az - z * ay, t1y = z * ax - x * az, t1z = x * ay - y * ax; const tl = Math.hypot(t1x, t1y, t1z); t1x /= tl; t1y /= tl; t1z /= tl;
      const t2x = y * t1z - z * t1y, t2y = z * t1x - x * t1z, t2z = x * t1y - y * t1x;
      surf(x + e * t1x, y + e * t1y, z + e * t1z, A); surf(x + e * t2x, y + e * t2y, z + e * t2z, B);
      const ux = A[0] - P[0], uy = A[1] - P[1], uz = A[2] - P[2], vx = B[0] - P[0], vy = B[1] - P[1], vz = B[2] - P[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      if (nx * x + ny * y + nz * z < 0) { nx = -nx; ny = -ny; nz = -nz; }
      pos.push(P[0], P[1], P[2]); nor.push(nx, ny, nz);
    }
    idx.push(k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

/* ---------- the surface detail, baked once on the GPU into a tiling texture ---------- */
// R: distance to the nearest crack, G: a random value per block, B and A: slope of the height field (for the bump)
function bakeDetail(ctx) {
  const N = ctx.mobile ? 512 : 1024;
  const rt = ctx.target({ w: N, h: N, depth: false, type: THREE.UnsignedByteType, wrap: THREE.RepeatWrapping });
  rt.texture.generateMipmaps = true; rt.texture.minFilter = THREE.LinearMipmapLinearFilter; rt.texture.anisotropy = 4;
  const P = ctx.pass(/* glsl */`
    uniform float uPx;
    float h1(vec2 p, float per){ return hash12(mod(p, per) + 5.7); }
    vec2 h2(vec2 p, float per){ return hash22(mod(p, per) + 17.3); }
    float vn(vec2 p, float per){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(h1(i,per),h1(i+vec2(1,0),per),f.x), mix(h1(i+vec2(0,1),per),h1(i+vec2(1,1),per),f.x), f.y); }
    float fb(vec2 p, float per){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vn(p,per); p*=2.; per*=2.; a*=.5; } return s; }
    vec3 vor(vec2 p, float per){ vec2 i=floor(p), f=fract(p); float d1=9., d2=9., id=0.;
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 r=g+h2(i+g,per)-f; float d=dot(r,r);
        if(d<d1){ d2=d1; d1=d; id=h1(i+g+3.1,per); } else if(d<d2) d2=d; }
      return vec3(sqrt(d2)-sqrt(d1), id, sqrt(d1)); }
    float H(vec2 uv, out float e1, out float id, out float e3){
      vec2 w=uv+(vec2(fb(uv*4.,4.), fb(uv*4.+vec2(2.3,1.7),4.))-.5)*.07;
      vec3 a=vor(w*6.,6.); e1=a.x; id=a.y;
      vec3 b=vor(w*19.+3.,19.); e3=b.x;
      float blocks=smoothstep(0.,.13,a.x);
      return blocks*.52 + (a.y-.5)*.3*blocks + smoothstep(0.,.1,b.x)*.13 + fb(uv*8.,8.)*.3 + fb(uv*64.,64.)*.07; }
    void main(){
      float e1,id,e3,e2,id2,e4; float h=H(vUv,e1,id,e3);
      float hx=H(vUv+vec2(uPx,0.),e2,id2,e4)-H(vUv-vec2(uPx,0.),e2,id2,e4);
      float hy=H(vUv+vec2(0.,uPx),e2,id2,e4)-H(vUv-vec2(0.,uPx),e2,id2,e4);
      vec2 g=vec2(hx,hy)/(2.*uPx);
      gl_FragColor=vec4(clamp(min(e1*1.6, e3*1.1+.035),0.,1.), id, clamp(g/60.+.5,0.,1.));
    }`, { uPx: 1 / N });
  P.render(rt); ctx.renderer.setRenderTarget(null);
  return rt.texture;
}

/* ---------- shader pieces spliced into MeshStandardMaterial ---------- */
const VERT_PARS = /* glsl */`
#ifdef USE_INSTANCING
attribute vec4 aHeat; attribute vec4 aSeed;
#endif
varying vec3 vWP; varying vec3 vOP; varying vec3 vON; varying mat3 vN2W; varying vec4 vHeat; varying vec4 vSeed; varying float vDepthN;
`;
const VERT_MAIN = /* glsl */`
vDepthN = -mvPosition.z / ${FAR.toFixed(1)};
#ifdef USE_INSTANCING
  mat3 fzI = mat3(instanceMatrix);
  vec3 fzS = vec3(length(fzI[0]), length(fzI[1]), length(fzI[2]));
  vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
  vOP = position * fzS; vON = normalize(normal / fzS);
  vN2W = mat3(fzI[0] / fzS.x, fzI[1] / fzS.y, fzI[2] / fzS.z);
  vHeat = aHeat; vSeed = aSeed;
#else
  vWP = (modelMatrix * vec4(transformed, 1.)).xyz;
  vOP = vWP; vON = normal; vN2W = mat3(1.); vHeat = vec4(0.); vSeed = vec4(0.);
#endif
`;
const FRAG_PARS = () => SKY + /* glsl */`
uniform sampler2D uDet; uniform sampler2D uEnv; uniform sampler2D uNz; uniform float uCool, uAfter, uT, uFlare, uEnvH, uHeatG, uKeyG;
varying vec3 vWP; varying vec3 vOP; varying vec3 vON; varying mat3 vN2W; varying vec4 vHeat; varying vec4 vSeed; varying float vDepthN;
// value noise in 3D from one texture fetch: the green channel is the red one shifted by (37,17), so two layers come back at once
float fzN(vec3 x){ vec3 p=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  vec2 rg=texture2D(uNz,(p.xy+vec2(37.,17.)*p.z+f.xy+.5)/256.).yx;
  return mix(rg.x,rg.y,f.z); }
// what a surface at temperature T gives off: nothing, then dull red, the reaction orange, and a paler orange only when very hot
vec3 fzEmber(float T){
  float x=pow(max(T-.2,0.),2.2); float I=3.7*x/(1.+.9*x);
  vec3 c=mix(vec3(1.,.03,.004), vec3(1.,.07,.012), smoothstep(.3,.62,T));
  c=mix(c, vec3(1.,.09,.02), smoothstep(.75,1.2,T));
  c=mix(c, vec3(1.,.2,.075), smoothstep(1.25,2.,T));
  return c*I; }
`;
export const SKY = /* glsl */`
// what lies behind the bed: near black, warm air low down while it burns, a little cold light from high on the left as it dies
vec3 fzSky(vec3 d, float heat, float key){
  vec3 c=vec3(.0011,.0011,.0013);
  float k=pow(max(dot(d,normalize(vec3(-.5,.42,-.75))),0.),2.5); c+=vec3(.32,.46,.8)*.02*key*k;
  float w=exp(-pow((d.y+.03)/.2,2.))*exp(-pow((atan(d.x,-d.z)-.12)/.75,2.)); c+=vec3(1.,.09,.016)*.03*heat*w;
  return c; }
`;
const FRAG_SURF = /* glsl */`
vec3 fzQ = vOP * ${(1 / TILE).toFixed(4)}; fzQ.x *= .55; fzQ += vSeed.xyz * 9.;
vec3 fzN0 = normalize(vON);
vec3 fzW = pow(abs(fzN0), vec3(6.)); fzW /= (fzW.x + fzW.y + fzW.z);
vec4 fzX = texture2D(uDet, fzQ.zy), fzY = texture2D(uDet, fzQ.xz), fzZ = texture2D(uDet, fzQ.xy);
float fzEdge = dot(fzW, vec3(fzX.r, fzY.r, fzZ.r));
float fzCell = dot(fzW, vec3(fzX.g, fzY.g, fzZ.g));
vec2 fzGx = fzX.ba - .5, fzGy = fzY.ba - .5, fzGz = fzZ.ba - .5;
vec3 fzG = (fzW.x * vec3(0., fzGx.y, fzGx.x) + fzW.y * vec3(fzGy.x, 0., fzGy.y) + fzW.z * vec3(fzGz.x, fzGz.y, 0.)) * 60.;
vec3 fzNg = normalize(vN2W * fzN0);

// temperature of this lump: its own start and end, its own time window, then the slow breathing
float fzTc = mix(vHeat.x, vHeat.y, smoothstep(vHeat.z, vHeat.w, uCool));
fzTc *= (1. - .24 * smoothstep(0., 1., uCool)) * (1. - .17 * uAfter);
fzTc += uFlare * step(.5, vHeat.x);
float fzBr = fzN(vWP * 1.25 + vec3(uT * .21, -uT * .1, uT * .17)) - .5;
float fzFl = sin(uT * (.55 + vSeed.w * 1.1) + vSeed.w * 40.) * .6 + sin(uT * (1.6 + vSeed.z * 1.9) + vSeed.z * 17.) * .4;
fzTc *= 1. + fzBr * .6 + fzFl * .07;
float fzUnder = clamp(.5 - .5 * fzNg.y, 0., 1.);
float fzEnvY = texture2D(uEnv, vWP.xz / ${ENV_SPAN.toFixed(1)} + .5).r * uEnvH;
float fzDeep = clamp((fzEnvY - vWP.y) / .38, 0., 1.);
float fzPatch = fzN(vOP * 6.5 + vSeed.xyz * 11.);                         // mottling across a lump
float fzHalo = exp(-fzEdge * 7.);                                        // heat leaking out around each crack
float fzCrack = 1. - smoothstep(0., .028 + .06 * clamp(fzTc, 0., 1.2), fzEdge);
float fzCrust = .2 + .3 * smoothstep(.72, 1.25, fzTc);                  // a hot lump glows all over, a cooling one only where it is sheltered
float fzT = fzTc * (fzCrust + .2 * fzUnder + .26 * fzDeep + .18 * fzHalo + .3 * fzCrack + (fzPatch - .5) * .3 + (fzCell - .5) * .12);

// ash: settles on what has cooled and faces up, last of all over the cracks
float fzCold = 1. - smoothstep(.28, .95, fzTc);
float fzAshN = fzCell * .26 + fzN(vOP * 21. + vSeed.xyz * 5.) * .34 + fzN(vWP * 3.3) * .26;
float fzAsh = smoothstep(.42, .76, fzCold * .4 + (fzNg.y * .5 + .5) * .7 + fzAshN - .62 - fzCrack * .3 * (1. - fzCold) + uCool * .3 + uAfter * .06);
#ifdef FZ_FLOOR
  fzAsh = smoothstep(.2, .7, fzAshN + fzCell * .3); fzTc = 0.; fzT = 0.;
#endif
vec3 fzNs = normalize(fzN0 - (fzG - fzN0 * dot(fzG, fzN0)) * FZ_BUMP * (1. - .62 * fzAsh));     // ash fills the cracks and rounds the surface
vec3 fzNw = normalize(vN2W * fzNs);
float fzFleck = smoothstep(.35, .95, fzN(vOP * 43. + 3.) * .62 + fzCell * .5);
vec3 fzChar = vec3(.013, .012, .0115) * (.55 + .95 * fzCell);
vec3 fzAshC = mix(vec3(.22, .217, .212), vec3(.62, .61, .6), fzFleck);
#ifndef FZ_LITE
  fzAshC *= (.62 + .76 * fzN(vOP * 150.)) * (.8 + .4 * fzN(vOP * 37. + 9.));       // powder
#endif
#ifdef FZ_FLOOR
  fzAshC *= .2; fzChar *= .6;
#endif
diffuseColor.rgb = mix(fzChar, fzAshC, fzAsh);
roughnessFactor = mix(.4 + .3 * fzCell, 1., fzAsh);
vec3 fzE = fzEmber(fzT) * (1. - .82 * fzAsh * (1. - .6 * fzCrack)) * (.45 + 1.1 * fzN(vOP * 31. + vSeed.zxy * 3.));
// light from the neighbours: a warm fill on undersides and in the gaps, standing in for the bounce between hot lumps
fzE += diffuseColor.rgb * fzEmber(fzTc * .86) * (.25 + .75 * fzUnder) * (.3 + .7 * fzDeep) * .45;
totalEmissiveRadiance = fzE;
normal = normalize((viewMatrix * vec4(fzNw, 0.)).xyz);
`;
const FRAG_AO = /* glsl */`
float fzAO = mix(1., .2, fzDeep) * (.45 + .55 * clamp(fzNg.y * .5 + .6, 0., 1.)) * mix(.55 + .45 * smoothstep(0., .12, fzEdge), 1., .75 * fzAsh);
// the cold light is a pool on the right of the heap; it dies away to the left and towards the lens, where the words sit
float fzPool = mix(.05, 1., smoothstep(1.9, .55, length((vWP.xz - vec2(1.05, -.05)) * vec2(1., .8))));
reflectedLight.indirectDiffuse *= fzAO * fzPool;
reflectedLight.directDiffuse *= mix(1., fzAO, .65) * fzPool;
reflectedLight.directSpecular *= mix(1., fzAO, .65) * fzPool;
`;
function emberMaterial(U, floor, lite) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.defines = { ...m.defines, FZ_BUMP: '0.032' }; if (floor) m.defines.FZ_FLOOR = 1; if (lite) m.defines.FZ_LITE = 1;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_PARS + '#include <common>').replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS())
      .replace('#include <normal_fragment_maps>', FRAG_SURF).replace('#include <aomap_fragment>', FRAG_AO)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        vec3 fzV = vWP - cameraPosition; float fzD = length(fzV);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fzSky(fzV / fzD, uHeatG, uKeyG), smoothstep(4.5, 13., fzD));
        gl_FragColor.a = vDepthN;`);
  };
  m.customProgramCacheKey = () => 'fizzle-' + (floor ? 'floor' : 'lump') + (lite ? '-lite' : '');
  return m;
}

/* ---------- the heap ---------- */
// The shader's cooling law again in JS, so the sparks know which lumps are still hot.
export const lumpTemp = (l, cool) => lerp(l.T0, l.T1, ss(l.c0, l.c1, cool)) * (1 - 0.24 * ss(0, 1, cool));

export function buildBed(ctx) {
  const mobile = ctx.mobile, R = rng(90210), L = [];
  const ray = () => Math.sqrt(-2 * Math.log(1 - R() * 0.9995));
  const add = (n, r0, r1, sigma, cls) => { for (let i = 0; i < n; i++) { const a = R() * 6.2832, d = ray() * sigma;
    L.push({ x: Math.cos(a) * d * 1.14 + 0.1, z: Math.sin(a) * d * 0.94, r: r0 + (r1 - r0) * Math.pow(R(), 1.5), cls, y: 0 }); } };
  add(mobile ? 120 : 170, 0.17, 0.33, 1.0, 0);
  add(mobile ? 230 : 380, 0.08, 0.17, 1.3, 1);
  // embers lying further back: out of focus, they wink out one by one
  for (let i = 0, n = mobile ? 50 : 80; i < n; i++) { const r = 0.05 + 0.13 * R(); L.push({ x: -3.2 + R() * 8.5, z: -1.9 - R() * R() * 7, r, cls: r > 0.1 ? 1 : 2, y: 0, back: true }); }
  add(mobile ? 380 : 760, 0.022, 0.08, 1.6, 2);
  for (let i = 0, n = mobile ? 90 : 190; i < n; i++) { const a = R() * 6.2832, d = 1.5 + R() * 3.4; L.push({ x: Math.cos(a) * d + 0.1, z: Math.sin(a) * d, r: 0.014 + 0.05 * R() * R(), cls: 2, y: 0 }); }

  // drop each lump onto the ones already there (spheres a little smaller than the lumps, so they nest), then let it roll
  // downhill a few steps to the lowest pocket nearby, which is what keeps the heap a heap and not a tower
  const rest = (x, z, ra, n) => { let y = ra * 0.5;
    for (let j = 0; j < n; j++) { const b = L[j], rr = ra + b.re, dx = x - b.x, dz = z - b.z, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) { const yy = b.y + Math.sqrt(rr * rr - d2) * 0.84; if (yy > y) y = yy; } }
    return y; };
  for (let i = 0; i < L.length; i++) { const a = L[i], ra = a.re = a.r * 0.78; let y = rest(a.x, a.z, ra, i);
    for (let it = 0; it < (a.back ? 0 : 5); it++) { let bx = a.x, bz = a.z, by = y; const st = ra * 1.15, a0 = R() * 6.2832;
      for (let k = 0; k < 6; k++) { const an = a0 + k * 1.0472, cx = a.x + Math.cos(an) * st, cz = a.z + Math.sin(an) * st, cy = rest(cx, cz, ra, i); if (cy < by - 0.012) { by = cy; bx = cx; bz = cz; } }
      if (by === y) break; a.x = bx; a.z = bz; y = by; }
    a.y = y; }

  // the envelope: how high the heap stands at each point, so the shader knows how deep in the pile a surface is
  const EN = 96, env = new Float32Array(EN * EN); let envMax = 0.01;
  for (const l of L) { const re = l.r * 0.8, c = (v) => (v / ENV_SPAN + 0.5) * EN, x0 = Math.max(0, Math.floor(c(l.x - re))), x1 = Math.min(EN - 1, Math.ceil(c(l.x + re))), z0 = Math.max(0, Math.floor(c(l.z - re))), z1 = Math.min(EN - 1, Math.ceil(c(l.z + re)));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) { const wx = ((ix + 0.5) / EN - 0.5) * ENV_SPAN - l.x, wz = ((iz + 0.5) / EN - 0.5) * ENV_SPAN - l.z, d2 = wx * wx + wz * wz;
      if (d2 < re * re) { const h = l.y + Math.sqrt(re * re - d2); if (h > env[iz * EN + ix]) env[iz * EN + ix] = h; } } }
  for (let pass = 0; pass < 2; pass++) { const src = env.slice();
    for (let iz = 1; iz < EN - 1; iz++) for (let ix = 1; ix < EN - 1; ix++) { let s = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) s += src[(iz + a) * EN + ix + b]; env[iz * EN + ix] = s / 9; } }
  for (let i = 0; i < env.length; i++) envMax = Math.max(envMax, env[i]);
  const envPix = new Uint8Array(EN * EN * 4); for (let i = 0; i < env.length; i++) { envPix[i * 4] = Math.round(env[i] / envMax * 255); envPix[i * 4 + 3] = 255; }
  const envTex = new THREE.DataTexture(envPix, EN, EN, THREE.RGBAFormat, THREE.UnsignedByteType); envTex.minFilter = envTex.magFilter = THREE.LinearFilter; envTex.needsUpdate = true;
  const envAt = (x, z) => { const fx = clamp((x / ENV_SPAN + 0.5) * EN - 0.5, 0, EN - 1.001), fz = clamp((z / ENV_SPAN + 0.5) * EN - 0.5, 0, EN - 1.001), ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    return lerp(lerp(env[iz * EN + ix], env[iz * EN + ix + 1], tx), lerp(env[(iz + 1) * EN + ix], env[(iz + 1) * EN + ix + 1], tx), tz); };

  // where the last of the glow holds out: three gaps, the first one in front where the lens is focused
  const gaps = [[0.5, 0.62, 0.42, 1.15], [0.0, -0.35, 0.3, 0.55], [1.15, -0.45, 0.32, 0.5]].map(([x, z, rad, amt]) => ({ x, z, y: envAt(x, z) - 0.1, rad, amt }));

  // heat: each lump has a start temperature, an end temperature and its own window of the beat in which it cools
  for (const l of L) {
    const dx = l.x - 0.42, dz = l.z + 0.02, d2 = (dx > 0 ? (dx / 1.7) ** 2 : (dx / 0.7) ** 2) + (dz > 0 ? (dz / 1.55) ** 2 : (dz / 1.25) ** 2), hot = clamp(1 - d2);
    const buried = clamp((envAt(l.x, l.z) - (l.y + 0.45 * l.r)) / 0.28);                 // 0 for the top layer, 1 for what lies under it
    let T0 = 1.28 - 0.8 * d2 + 0.14 * buried + (R() - 0.5) * 0.26, T1 = 0.06 + 0.08 * R() + 0.3 * buried * hot, near = 0;
    for (const g of gaps) { const k = Math.exp(-((l.x - g.x) ** 2 + (l.y - g.y) ** 2 * 0.6 + (l.z - g.z) ** 2) / (g.rad * g.rad)); T1 += g.amt * k * (0.55 + 0.6 * buried); near = Math.max(near, k * g.amt / 0.8); }
    let c0 = 0.02 + 0.36 * hot + 0.16 * buried + 0.18 * near + (R() - 0.5) * 0.14, c1 = c0 + 0.3 + 0.24 * R();
    if (l.back) { T0 = R() < 0.62 ? 0.95 + 0.5 * R() : 0.2 * R(); T1 = R() < 0.08 ? 1.1 : 0.08 * R(); c0 = 0.04 + 0.62 * R(); c1 = c0 + 0.12 + 0.16 * R(); }
    if (l.cls === 2 && !l.back) { T0 *= 0.82 + 0.3 * R(); c0 *= 0.7; c1 = c0 + 0.22 + 0.2 * R(); }      // crumbs lose their heat sooner
    T0 = clamp(T0, 0.05, 1.42); l.T0 = T0; l.T1 = Math.min(T1, T0); l.c0 = clamp(c0, 0, 0.72); l.c1 = clamp(c1, l.c0 + 0.12, 1);
  }

  // the last ember: one lump on top of the front gap keeps a live core to the end
  { let best = null, bd = 1e9; const g = gaps[0];
    for (const l of L) { if (l.cls !== 0 || l.back || envAt(l.x, l.z) - (l.y + 0.45 * l.r) > 0.14) continue; const d = (l.x - g.x - 0.12) ** 2 + (l.z - g.z) ** 2; if (d < bd) { bd = d; best = l; } }
    if (best) { best.T0 = Math.max(best.T0, 1.25); best.T1 = 1.06; best.c0 = 0.55; best.c1 = 1; best.last = true; } }

  /* meshes: a few geometry variants per size class, one instanced mesh each */
  const tex = bakeDetail(ctx);
  const nz = new Uint8Array(256 * 256 * 4), NR = rng(1234), nr = new Uint8Array(256 * 256); for (let i = 0; i < nr.length; i++) nr[i] = Math.floor(NR() * 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * 4; nz[i] = nr[y * 256 + x]; nz[i + 1] = nr[((y - 17) & 255) * 256 + ((x - 37) & 255)]; nz[i + 3] = 255; }
  const nzTex = new THREE.DataTexture(nz, 256, 256, THREE.RGBAFormat, THREE.UnsignedByteType); nzTex.wrapS = nzTex.wrapT = THREE.RepeatWrapping; nzTex.minFilter = nzTex.magFilter = THREE.LinearFilter; nzTex.needsUpdate = true;
  const U = { uDet: { value: tex }, uEnv: { value: envTex }, uNz: { value: nzTex }, uEnvH: { value: envMax }, uCool: { value: 0 }, uAfter: { value: 0 }, uT: { value: 0 }, uFlare: { value: 0 }, uHeatG: { value: 1 }, uKeyG: { value: 0.3 } };
  const mat = emberMaterial(U, false, mobile), group = new THREE.Group();
  const detail = mobile ? [5, 3, 1] : [8, 4, 2], variants = [4, 4, 3];
  const m4 = new THREE.Matrix4(), e = new THREE.Euler(), v = new THREE.Vector3();
  for (let cls = 0; cls < 3; cls++) for (let k = 0; k < variants[cls]; k++) {
    const mine = L.filter((l, i) => l.cls === cls && (i % variants[cls]) === k); if (!mine.length) continue;
    // shape and turn of each lump first (in heap order, so the heap is the same whatever the draw order) ...
    mine.forEach((l) => {
      const flat = cls === 2 ? 1 : 0.72 + 0.26 * R(); l.s = new THREE.Vector3(l.r * (0.84 + 0.42 * R()), l.r * flat * (0.8 + 0.3 * R()), l.r * (0.8 + 0.36 * R()));
      if (cls === 2) e.set(R() * 6.2832, R() * 6.2832, R() * 6.2832); else e.set((R() - 0.5) * 1.1, R() * 6.2832, (R() - 0.5) * 1.1);
      l.q = new THREE.Quaternion().setFromEuler(e); l.seed = [R(), R(), R(), R()];
    });
    // ... then nearest the lens first, so hidden lumps fail the depth test before they are shaded
    const dc = (l) => (l.x + 0.45) ** 2 + (l.y - 1.6) ** 2 + (l.z - 3.1) ** 2; mine.sort((a, b) => dc(a) - dc(b));
    const g = lumpGeo(1000 + cls * 37 + k * 11, detail[cls]), mesh = new THREE.InstancedMesh(g, mat, mine.length);
    const heat = new Float32Array(mine.length * 4), seed = new Float32Array(mine.length * 4);
    mine.forEach((l, i) => { v.set(l.x, l.y, l.z); m4.compose(v, l.q, l.s); mesh.setMatrixAt(i, m4); l.mesh = mesh; l.i = i;
      heat.set([l.T0, l.T1, l.c0, l.c1], i * 4); seed.set(l.seed, i * 4); });
    g.setAttribute('aHeat', new THREE.InstancedBufferAttribute(heat, 4)); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh);
  }

  // the ash floor: a wide plane with low dunes
  const fg = new THREE.PlaneGeometry(40, 40, 90, 90); fg.rotateX(-Math.PI / 2);
  const fp = fg.attributes.position, hN = (x, z) => Math.sin(x * 1.3 + 1.7) * Math.sin(z * 1.1 + 0.4) * 0.03 + Math.sin(x * 3.1 + z * 2.3) * 0.012;
  for (let i = 0; i < fp.count; i++) fp.setY(i, hN(fp.getX(i), fp.getZ(i)) - 0.012);
  fg.computeVertexNormals();
  const floor = new THREE.Mesh(fg, emberMaterial(U, true, mobile)); floor.receiveShadow = true; floor.renderOrder = 1; group.add(floor);

  // sources for sparks: the hot lumps near the surface
  const hot = L.filter(l => l.T0 > 0.8 && l.cls < 2 && !l.back && envAt(l.x, l.z) - l.y < 0.3);
  // a lump settles as what is under it burns away: k 0..1 drops and tips it
  const tip = new THREE.Quaternion(), ax = new THREE.Vector3();
  const settle = (l, k, drop, turn) => { ax.set(Math.cos(l.seed[0] * 6.2832), 0, Math.sin(l.seed[0] * 6.2832)); tip.setFromAxisAngle(ax, turn * k).multiply(l.q);
    v.set(l.x, l.y - drop * k, l.z); m4.compose(v, tip, l.s); l.mesh.setMatrixAt(l.i, m4); l.mesh.instanceMatrix.needsUpdate = true; };
  return { group, U, lumps: L, hot, gaps, envAt, envMax, settle, last: L.find(l => l.last) };
}
