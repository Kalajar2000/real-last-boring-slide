// lattice/shaders.js: every shader of the lattice world. Classic GLSL; Three adds position, normal, the matrices and cameraPosition.
// Every opaque surface writes 1 / distance into alpha: the depth-of-field pass at the end reads it as the lens does.
import { GLSL } from '../../engine/kit.js';

export const NEV = 16;   // how many hot lumps can throw light on their surroundings at once

// Shared by every material: the fog, the cool far light, the list of flashing lumps, the runaway front.
export const COMMON = /* glsl */`
#define NEV ${NEV}
${GLSL.noise}
${GLSL.color}
uniform vec3 uG;          // direction towards the far cool light
uniform vec4 uEv[NEV];    // xyz: a lump that is flashing now. w: how hard (negative: it lights its surroundings only)
uniform vec3 uO;          // where the runaway starts
uniform float uC2, uTF0, uFill, uDMax, uFogHot, uBlast, uTime, uFogK, uFar, uPortrait, uDim;
uniform vec2 uRes;
const vec3 ORANGE = vec3(1., .19, .04);   // the light the reaction throws
float runHeat(float age){ return step(0., age) * (1. + 1.9 * exp(-max(age, 0.) / .22)); }
// 0 before the front of the runaway reaches P, 1 after
float front(vec3 P){ float d = length(P - uO); return smoothstep(0., .8, uC2 - (uTF0 + uFill * pow(min(d / uDMax, 1.2), .7))); }
float fogT(float d){ float x = d * uFogK; return exp(-x * x); }
// the shape of a lump: smooth lobes, different for every seed
float lump(vec3 d, float s){ vec3 q = d * 2.0 + s * 37.;
  return .5 + .26 * (sin(q.x * 1.3 + q.y * .7 + s * 11.) * cos(q.y * 1.1 - q.z * .9 + s * 5.) + .7 * sin(q.z * 1.7 + q.x * .6 + s * 3.) + .4 * sin(dot(q, vec3(1.9, -2.3, 1.4)))); }
const vec3 FILL = vec3(-.61, .49, .62);   // a faint second light from the open side, so the dark still has form
`;

// Fragment shaders only: the fog colour in a direction, and a mask that keeps the corner where the words sit from burning out.
export const FRAG = /* glsl */`
float copyMask(){ vec2 q = gl_FragCoord.xy / uRes;
  float a = uPortrait > .5 ? smoothstep(.62, .2, q.y) : smoothstep(.7, .1, q.x) * smoothstep(.78, .18, q.y);
  return 1. - uDim * a; }
vec3 fogBase(vec3 d){
  float g = max(dot(d, uG), 0.), gw = smoothstep(-.35, 1., dot(d, uG));
  vec3 c = mix(vec3(.0028, .0038, .0058), vec3(.020, .034, .058), gw * gw * gw) + vec3(.034, .058, .100) * pow(g, 10.);
  c *= 1. - .6 * smoothstep(.2, -.75, d.y);
  c += vec3(.050, .0062, .0014) * (.6 + .8 * g) * uFogHot;
  c += vec3(.55, .16, .05) * uBlast;
  return c; }
// with slow banks of thicker and thinner air
vec3 fogCol(vec3 d){ vec3 q = d * 2.1 + vec3(uTime * .012, 0., uTime * .008);
  float b = vnoise(q) * .62 + vnoise(q * 2.7 + 4.) * .38;
  return fogBase(d) * (.6 + .8 * b) * mix(1., copyMask(), .7 * min(uFogHot, 1.)); }
`;

/* ---------- graphite bars ---------- */
export const BAR_V = COMMON + /* glsl */`
attribute vec3 aPos; attribute vec2 aRun; attribute float aSeed;
varying vec3 vW, vLoc, vN; varying vec2 vRun; varying float vSeed;
void main(){
  vLoc = position; vN = normal; vRun = aRun; vSeed = aSeed;
  vec3 j = hash33(aPos * 1.7 + aSeed) - .5;
  vec3 p = position * (1. + j.x * .05) + aPos + j * .03;      // laid by hand: nothing is quite square
  vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
export const BAR_F = COMMON + FRAG + /* glsl */`
uniform vec3 uHalf, uAxis; uniform float uLen;
varying vec3 vW, vLoc, vN; varying vec2 vRun; varying float vSeed;
void main(){
  vec3 N = normalize(vN);
  // a bevel that is only in the shading: bend the normal towards the next face near an edge
  vec3 q = uHalf - abs(vLoc);
  vec3 near = (1. - smoothstep(0., .04, q)) * (1. - abs(N));
  vec3 Nb = normalize(N + near * sign(vLoc) * .9);
  float edge = max(near.x, max(near.y, near.z));
  float s = dot(vLoc, uAxis), side = step(0., s);
  // two bricks end to end, each its own shade, with the machining running along the length
  float tone = .7 + .6 * hash11(vSeed * 13.7 + side * 5.3);
  vec3 ps = vW * 6.; ps -= uAxis * dot(ps, uAxis) * .85;
  float n1 = fbm(ps + vSeed * 9.), n2 = vnoise(vW * 52.);
  float chip = smoothstep(.56, .8, vnoise(vW * 9. + 3.)) * edge;
  float alb = .040 * tone * (.55 + .9 * n1) * (.86 + .28 * n2);
  alb = mix(alb, alb * 2.6, edge * .4 + chip * .6);
  float seam = smoothstep(.024, .006, abs(s));
  alb *= 1. - .85 * seam;
  float rough = clamp(.34 + .46 * n1 - .16 * edge, .14, .9);
  vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
  float ndv = max(dot(Nb, V), 0.);
  // contact shade where a bar runs into its lumps
  float dA = s + uLen * .5, dB = uLen * .5 - s;
  float ao = smoothstep(.28, .8, min(dA, dB)) * .6 + .4;
  // the far cool light, patchy, as if most of it is blocked on the way in
  float occ = .12 + .88 * smoothstep(.34, .7, vnoise(vW * .15 + 11.));
  float ndl = dot(Nb, uG), wrap = max((ndl + .2) / 1.2, 0.);
  vec3 H = normalize(uG + V); float sh = mix(80., 8., rough);
  float spec = pow(max(dot(Nb, H), 0.), sh) * (sh + 2.) / 8. * max(ndl, 0.);
  float fres = .04 + .96 * pow(1. - ndv, 5.);
  vec3 cool = vec3(.46, .66, 1.) * 3.2 * occ;
  vec3 col = alb * (fogBase(Nb) * 6. + cool * wrap) * ao + cool * spec * .07 * ao;
  col += fogBase(reflect(-V, Nb)) * fres * (1.35 - rough) * 2.4 * ao;
  col += alb * vec3(.62, .76, 1.) * max(dot(Nb, FILL) * .8 + .2, 0.) * .5 * ao;
  // light from lumps that are flashing
  for (int i = 0; i < NEV; i++) { vec4 ev = uEv[i]; float w = abs(ev.w); if (w < .002) continue;
    vec3 Lv = ev.xyz - vW; float d2 = dot(Lv, Lv); vec3 Ld = Lv * inversesqrt(d2);
    float nl = max(dot(Nb, Ld) * .75 + .25, 0.), at = w / (d2 + .25) * smoothstep(56., 6., d2);
    float sp = pow(max(dot(Nb, normalize(Ld + V)), 0.), sh) * (sh + 2.) / 8.;
    col += ORANGE * at * nl * (alb * 15. + sp * .5); }
  // the runaway: each end is lit by the lump it runs into, and the air itself glows
  float hA = runHeat(uC2 - vRun.x), hB = runHeat(uC2 - vRun.y);
  float gA = .9 / (1. + pow(dA / .36, 2.)) + .16 / (1. + pow(dA / 1.0, 2.));
  float gB = .9 / (1. + pow(dB / .36, 2.)) + .16 / (1. + pow(dB / 1.0, 2.));
  float lit = front(vW), far = smoothstep(uFar, uFar * .7, dist);
  vec3 hot = ORANGE * (hA * gA + hB * gB) * (alb * 8. + fres * .06) * (.7 + .6 * n1);
  hot += ORANGE * lit * (alb * .9 + fres * .05);
  col += hot * far * copyMask();
  float T = fogT(dist);
  gl_FragColor = vec4(col * T + fogCol(-V) * (1. - T), 1. / dist);
}`;

/* ---------- metal lumps ---------- */
export const LUMP_V = COMMON + /* glsl */`
attribute vec3 aPos; attribute float aRun, aSeed;
uniform float uR;
varying vec3 vW, vDir, vC; varying float vHeat, vSeed;
void main(){
  vec3 d = normalize(position);
  vec3 p = d * uR * (1. + (lump(d, aSeed) - .5) * .36) * vec3(1., .92, 1.) + aPos;      // cast, not turned: no two alike
  vW = p; vDir = d; vC = aPos; vSeed = aSeed;
  float h = 0.;
  for (int i = 0; i < NEV; i++) { vec3 e = uEv[i].xyz - aPos; h += max(uEv[i].w, 0.) * step(dot(e, e), .02); }
  vHeat = h + runHeat(uC2 - aRun);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
export const LUMP_F = COMMON + FRAG + /* glsl */`
varying vec3 vW, vDir, vC; varying float vHeat, vSeed;
void main(){
  vec3 d = normalize(vDir);
  // the normal of the same noise that pushed the surface about, plus pitting
  float e = .1, n0 = lump(d, vSeed);
  vec3 g = vec3(lump(d + vec3(e, 0, 0), vSeed) - n0, lump(d + vec3(0, e, 0), vSeed) - n0, lump(d + vec3(0, 0, e), vSeed) - n0) / e;
  vec3 sq = d * 12. + vSeed * 31.; float m0 = vnoise(sq);
  vec3 g2 = vec3(vnoise(sq + vec3(e, 0, 0)) - m0, vnoise(sq + vec3(0, e, 0)) - m0, vnoise(sq + vec3(0, 0, e)) - m0) / e;
  vec3 N = normalize(d - (g - d * dot(g, d)) * .40 - (g2 - d * dot(g2, d)) * .08);
  vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
  float ndv = max(dot(N, V), 0.);
  float mott = fbm(d * 3.1 + vSeed * 23.);
  vec3 alb = vec3(.135, .128, .115) * (.5 + 1.0 * mott);
  float rough = .3 + .45 * m0;
  float occ = .12 + .88 * smoothstep(.34, .7, vnoise(vC * .15 + 11.));
  float ndl = dot(N, uG), wrap = max((ndl + .2) / 1.2, 0.);
  vec3 H = normalize(uG + V); float sh = mix(70., 10., rough);
  float spec = pow(max(dot(N, H), 0.), sh) * (sh + 2.) / 8. * max(ndl, 0.);
  float fres = .1 + .9 * pow(1. - ndv, 5.);
  vec3 cool = vec3(.46, .66, 1.) * 3.2 * occ;
  vec3 col = alb * (fogBase(N) * 6. + cool * wrap) + cool * spec * .26;
  col += fogBase(reflect(-V, N)) * fres * 2.4;
  float fl = max(dot(N, FILL) * .8 + .2, 0.);
  col += vec3(.62, .76, 1.) * (alb * fl * .5 + pow(max(dot(N, normalize(FILL + V)), 0.), sh) * (sh + 2.) / 8. * fl * .03);
  for (int i = 0; i < NEV; i++) { vec4 ev = uEv[i]; float w = abs(ev.w); if (w < .002) continue;
    vec3 Lv = ev.xyz - vW; float d2 = dot(Lv, Lv); if (d2 < .4) continue; vec3 Ld = Lv * inversesqrt(d2);
    float nl = max(dot(N, Ld) * .75 + .25, 0.), at = w / (d2 + .25) * smoothstep(56., 6., d2);
    float sp2 = pow(max(dot(N, normalize(Ld + V)), 0.), sh) * (sh + 2.) / 8.;
    col += ORANGE * at * nl * (alb * 15. + sp2 * 1.4); }
  col += ORANGE * front(vW) * (alb * .8 + fres * .12) * copyMask();
  // heat: dull red, then the reaction orange, then pale at the moment of the hit
  float tw = 1. + .14 * sin(uTime * (2.1 + vSeed * 3.7) + vSeed * 50.) + 1.1 * pow(max(sin(uTime * (.5 + vSeed * .9) + vSeed * 80.), 0.), 24.) * step(1., vHeat);
  float h = vHeat * tw;
  float own = .55 + .9 * vSeed * vSeed;                  // every lump runs at its own temperature
  float scale = (.45 + 1.1 * mott) * mix(1., own, step(1., vHeat));
  vec3 em = HOT * 2.5 * min(h, 1.5) * scale * (.65 + .55 * ndv) + vec3(1., .40, .12) * 5.5 * max(h - 1., 0.) + vec3(1., .5, .16) * 2.2 * max(own - 1.05, 0.) * min(h, 1.);
  float far = smoothstep(uFar, uFar * .7, dist);
  col += em * far * copyMask();
  float T = fogT(dist);
  gl_FragColor = vec4(col * T + fogCol(-V) * (1. - T), 1. / dist);
}`;

/* ---------- hops: one quad per hop, turned to face the camera. The head flies, the trail it leaves cools. ---------- */
export const HOP_V = COMMON + /* glsl */`
attribute vec3 aA, aB; attribute vec4 aT; attribute vec3 aK;
uniform vec4 uClk, uWrap, uLoop, uW; uniform float uPx;
varying vec2 vUv; varying vec4 vP;   // vP: age, duration, tau, kind
varying vec3 vQ;                    // vQ: length, half width px, core px
varying float vDist, vW8;
float pick4(vec4 v, float i){ return i < .5 ? v.x : i < 1.5 ? v.y : i < 2.5 ? v.z : v.w; }
void main(){
  float tl = aT.z, age = pick4(uClk, tl) - aT.x, w = pick4(uW, tl) * step(aK.z, uC2);
  if (age < 0. && pick4(uWrap, tl) > .5) age += pick4(uLoop, tl);
  vec4 a = viewMatrix * vec4(aA, 1.), b = viewMatrix * vec4(aB, 1.);
  float zn = -.15;
  if (age < 0. || age > aT.y + aT.w * 5. || w < .002 || (a.z > zn && b.z > zn)) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float ta = 0., tb = 1.;
  if (a.z > zn) ta = (zn - a.z) / (b.z - a.z);
  if (b.z > zn) tb = (zn - a.z) / (b.z - a.z);
  vec4 ca = projectionMatrix * mix(a, b, ta), cb = projectionMatrix * mix(a, b, tb);
  vec2 dir = (cb.xy / cb.w - ca.xy / ca.w) * uRes; float dl = length(dir); dir = dl > 1e-3 ? dir / dl : vec2(1., 0.);
  vec2 nrm = vec2(-dir.y, dir.x);
  float u = position.x, kind = aK.x;
  vec4 c = mix(ca, cb, u);
  float wq = clamp(.26 * uPx / c.w, 3.6, uRes.y * (kind > .5 ? .012 : .034)), wc = clamp((kind > .5 ? .018 : .044) * uPx / c.w, .85, uRes.y * (kind > .5 ? .0026 : .008));
  c.xy += (nrm * position.y * wq + dir * (u * 2. - 1.) * wq) / uRes * 2. * c.w;
  gl_Position = c;
  float ext = wq / max(dl * .5, 1.) * (tb - ta);
  vUv = vec2(mix(ta, tb, u) + (u * 2. - 1.) * ext, position.y);
  vP = vec4(age, aT.y, aT.w, kind); vQ = vec3(length(aB - aA), wq, wc); vDist = c.w; vW8 = w;
}`;
export const HOP_F = COMMON + /* glsl */`
uniform float uXray;
varying vec2 vUv; varying vec4 vP; varying vec3 vQ; varying float vDist, vW8;
void main(){
  float s = vUv.x, age = vP.x, dur = vP.y, tau = vP.z, kind = vP.w, len = vQ.x;
  float head = clamp(age / dur, 0., 1.);
  float behind = (head - s) * len;                 // how far behind the head this point is, in world units
  float since = max(age - s * dur, 0.);            // how long ago the head passed it
  float on = step(0., s) * step(s, 1.) * step(0., behind);
  float flying = 1. - smoothstep(dur, dur + .06, age);
  float hl = kind > .5 ? 1.5 : .9;
  float comet = flying * (behind > 0. ? exp(-behind / hl) * step(0., s) : exp(behind / .07));
  float px = abs(vUv.y) * vQ.y;
  float cool = 1. - exp(-since / (tau * .6));
  float core = exp(-pow(px / (vQ.z * mix(1.3, .75, cool)), 2.)), halo = exp(-pow(px / (vQ.y * .42), 2.));
  vec3 col;
  if (kind > .5) { col = vec3(.80, .90, 1.) * (6. * comet * (core + halo * .12) + .4 * on * exp(-since / tau) * (core + halo * .08)); }
  else {
    vec3 trail = mix(HOT * 1.9, vec3(1., .34, .08) * 4., exp(-since / (tau * .3))) * exp(-since / tau);
    col = vec3(1., .56, .25) * 12. * comet * (core + halo * .2) + trail * on * (core + halo * .16); }
  col *= vW8 * uXray * fogT(vDist);
  if (max(col.r, col.b) < .004) discard;
  gl_FragColor = vec4(col, 1. / vDist);
}`;

/* ---------- a soft glow in the air round each lump that is flashing ---------- */
export const FLARE_V = COMMON + /* glsl */`
attribute float aI; varying vec2 vUv; varying float vI;
void main(){
  vec4 ev = uEv[int(aI + .5)]; float w = abs(ev.w);
  if (w < .01) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec4 mv = viewMatrix * vec4(ev.xyz, 1.);
  float r = .7 + .6 * sqrt(min(w, 4.));
  mv.xy += position.xy * r; mv.z += .5;
  vUv = position.xy; vI = w * fogT(-mv.z);
  gl_Position = projectionMatrix * mv;
}`;
export const FLARE_F = /* glsl */`
varying vec2 vUv; varying float vI;
void main(){ float r = length(vUv); float g = exp(-r * r * 7.) * .5 + exp(-r * r * 2.2) * .08;
  g *= smoothstep(1., .7, r);
  gl_FragColor = vec4(vec3(1., .21, .05) * g * vI, 0.); }`;

/* ---------- dust in the air ---------- */
export const DUST_V = COMMON + /* glsl */`
attribute float aSeed; uniform float uPx;
varying vec3 vCol;
void main(){
  float sd = aSeed;
  vec3 p = position + vec3(sin(uTime * .11 + sd * 40.), sin(uTime * .07 + sd * 71.) * .6, cos(uTime * .09 + sd * 23.)) * .9;
  vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; float dist = -mv.z;
  float size = (.014 + .034 * sd * sd) * uPx / max(dist, .3);
  gl_PointSize = clamp(size, 1.2, 30.);
  vec3 V = normalize(p - cameraPosition); float fwd = pow(max(dot(V, uG), 0.), 3.);
  vec3 c = vec3(.5, .64, .9) * (.010 + .075 * fwd);
  for (int i = 0; i < NEV; i++) { vec3 e = uEv[i].xyz - p; c += ORANGE * abs(uEv[i].w) / (dot(e, e) + .7) * .06; }
  c += ORANGE * front(p) * .04;
  float tw = .55 + .45 * sin(uTime * (.6 + sd * 1.7) + sd * 90.);
  vCol = c * tw * smoothstep(.5, 2.4, dist) * fogT(dist) * min(1., size / 1.2) * (size > 9. ? 9. / size : 1.);
}`;
export const DUST_F = /* glsl */`
varying vec3 vCol;
void main(){ float a = smoothstep(.5, 0., length(gl_PointCoord - .5)); gl_FragColor = vec4(vCol * a * a, 0.); }`;

/* ---------- what is behind everything: the fog itself ---------- */
export const SKY_V = /* glsl */`
uniform mat4 uProjInv, uCamW; varying vec3 vDir;
void main(){ vec4 v = uProjInv * vec4(position.xy, 1., 1.); vDir = mat3(uCamW) * (v.xyz / v.w); gl_Position = vec4(position.xy, 1., 1.); }`;
export const SKY_F = COMMON + FRAG + /* glsl */`
varying vec3 vDir;
void main(){ gl_FragColor = vec4(fogCol(normalize(vDir)), 0.); }`;

/* ---------- the lens: two gathers over a disc whose size comes from the depth in alpha ---------- */
export const dof = (taps) => /* glsl */`
uniform sampler2D tA; uniform vec2 uPxl; uniform float uFocus, uK, uMaxR, uSpread, uJit, uT;
float coc(float inv){ return clamp((inv - uFocus) * uK, -uMaxR, uMaxR); }
void main(){
  vec4 c0 = texture2D(tA, vUv); float a0 = abs(coc(c0.a)) * uSpread;
  vec3 acc = c0.rgb; float ws = 1.;
  float rot = uJit * 6.2832 * hash12(gl_FragCoord.xy + 17. * fract(uT));
  for (int i = 0; i < ${taps}; i++) { float fi = float(i) + .5, dpx = sqrt(fi / float(${taps})) * uMaxR * uSpread, th = fi * 2.39996 + rot;
    vec4 c = texture2D(tA, vUv + vec2(cos(th), sin(th)) * dpx * uPxl); float ar = abs(coc(c.a)) * uSpread;
    // a tap spreads onto this pixel if its own blur reaches this far. What is behind a sharp pixel does not bleed over it.
    float reach = c.a < c0.a ? min(ar, a0 * 2. + .6) : ar;
    float w = smoothstep(dpx - .9, dpx + .9, reach);
    acc += c.rgb * w; ws += w; }
  gl_FragColor = vec4(acc / ws, c0.a);
}`;
