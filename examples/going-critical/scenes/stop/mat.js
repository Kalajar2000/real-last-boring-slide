// stop: materials. Built-in standard materials with small procedural details injected, so lights, shadows and fog still work.
import * as THREE from 'three';
import { GLSL } from '../../engine/kit.js';

// streaky wood: L.x runs along the grain
const WOOD = /* glsl */`
vec3 woodCol(vec3 L, vec3 dark, vec3 light, out float gr){
  float ring = fbm(vec2((L.y * 1.3 + L.z) * 34., L.x * 1.6));
  float fine = vnoise(vec2((L.y + L.z * .8) * 260., L.x * 11.));
  gr = clamp(ring * .8 + fine * .3, 0., 1.);
  return mix(dark, light, smoothstep(.22, .78, gr));
}`;

let uid = 0;
// o: { key, local, uniforms, pars, color, tint (after vertex colour), rough, normal, emissive }. Chunks are GLSL statements dropped into the standard fragment shader.
export function detail(mat, o = {}) {
  const key = 'stop:' + (o.key || ('m' + uid++));
  mat.defines = { ...(mat.defines || {}), USE_UV: '' };
  mat.onBeforeCompile = (sh) => {
    if (o.uniforms) Object.assign(sh.uniforms, o.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vOp;${o.local ? ' attribute vec3 aL; varying vec3 vL;' : ''}`)
      .replace('#include <project_vertex>', `vOp = position;${o.local ? ' vL = aL;' : ''}\n{ vec4 wp4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwp4 = instanceMatrix * wp4;\n#endif\nvWp = (modelMatrix * wp4).xyz; }\n#include <project_vertex>`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vOp;${o.local ? ' varying vec3 vL;' : ''}\n${GLSL.noise}\n${WOOD}\n${o.pars || ''}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + (o.color || ''))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (o.tint || ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (o.rough || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (o.normal || ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (o.emissive || ''));
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// One set of materials per exhibit, so each set can take its own share of studio reflections as its lamp comes up.
export function mats(env, U) {
  const all = [];
  const std = (p, k = 1) => { const m = new THREE.MeshStandardMaterial(p); m.envMap = env; m.envMapIntensity = 0; m.userData.env = k; all.push(m); return m; };
  return {
    all,
    steel: (color = 0x9a9da0, roughness = 0.32) => detail(std({ color, metalness: 1, roughness }), { key: 'steel',
      rough: 'roughnessFactor = clamp(roughnessFactor * (.7 + .75 * vnoise(vOp * vec3(110., 16., 110.))), .08, 1.);' }),
    // forged axe head: dark scale on the cheeks, a ground and polished bevel (vertex colour carries which is which)
    forged: () => { const m = detail(std({ color: 0xffffff, metalness: 1, roughness: 0.5, vertexColors: true }, 1.3), { key: 'forged',
      tint: 'float fbev = smoothstep(.5, .8, diffuseColor.r); diffuseColor.rgb *= mix(.75 + .5 * fbm(vOp.xy * 60.), 1., fbev);',
      rough: 'roughnessFactor = mix(.42 + .3 * vnoise(vOp.xy * 90.), .16 + .1 * vnoise(vOp.yy * vec2(40., 600.)), fbev);' }); return m; },
    dark: (color = 0x16181a, roughness = 0.5) => detail(std({ color, metalness: 0.75, roughness }, 1.5), { key: 'dark',
      rough: 'roughnessFactor = clamp(roughnessFactor * (.75 + .6 * vnoise(vOp * 60.)), .1, 1.);' }),
    enamel: (color = 0x18282a) => detail(std({ color, metalness: 0, roughness: 0.3 }, 1.4), { key: 'enamel',
      color: 'diffuseColor.rgb *= .8 + .4 * vnoise(vOp * 70.);',
      rough: 'roughnessFactor = clamp(.24 + .25 * vnoise(vOp * 24.), .1, 1.);' }),
    rubber: () => std({ color: 0x0b0b0c, metalness: 0, roughness: 0.78 }, 0.5),
    // galvanised sheet: frosty spangle in both tone and gloss
    galv: () => detail(std({ color: 0xaab0b3, metalness: 1, roughness: 0.4 }, 1.1), { key: 'galv',
      color: 'float gsp = vnoise(vOp * 52.); float gsp2 = vnoise(vOp * 17. + 9.); diffuseColor.rgb *= .62 + .5 * gsp * gsp2 + .16 * gsp2;',
      rough: 'roughnessFactor = clamp(.22 + .42 * gsp2 + .16 * gsp, .12, 1.);' }),
    // the control rod: pale cadmium sheet on a flat strip, with inch marks along the top edge. Object space: x along the rod, y across the face.
    rod: (len = 2.5, h = 0.1) => detail(std({ color: 0xc4c6c1, metalness: 0.85, roughness: 0.4 }, 1.1), { key: 'rod',
      color: `float rx = vOp.x + ${(len / 2).toFixed(4)}; float ri = rx / .0508; float rid = floor(ri + .5);
        float rd = abs(ri - rid) * .0508; float rlen = mod(rid, 6.) < .5 ? .062 : (mod(rid, 3.) < .5 ? .042 : .026);
        float raa = fwidth(rx) * .8;
        float rmark = smoothstep(.0026 + raa, .0012, rd) * step(${(h / 2).toFixed(4)} - vOp.y, rlen) * step(.006, abs(vOp.z)) * smoothstep(.02, .0, raa);
        float rstreak = vnoise(vec2(vOp.x * 9., vOp.y * 160.));
        diffuseColor.rgb *= .72 + .36 * rstreak; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), rmark * .94);`,
      rough: 'roughnessFactor = clamp(.3 + .3 * rstreak + .4 * rmark, .1, 1.);' }),
    timber: (dark = [0.05, 0.035, 0.022], light = [0.2, 0.145, 0.095]) => detail(std({ color: 0xffffff, metalness: 0, roughness: 0.75 }, 0.45), { key: 'timber' + dark.join() + light.join(), local: true,
      color: `float tgr; diffuseColor.rgb = woodCol(vL, vec3(${dark.join(',')}), vec3(${light.join(',')}), tgr);`,
      rough: 'roughnessFactor = clamp(.55 + .4 * tgr, .2, 1.);' }),
    // hickory handle: grain runs along object y
    hickory: () => detail(std({ color: 0xffffff, metalness: 0, roughness: 0.5 }, 0.9), { key: 'hickory',
      color: `float hgr; diffuseColor.rgb = woodCol(vec3(vOp.y * .8, vOp.x, vOp.z), vec3(.2, .125, .065), vec3(.52, .4, .25), hgr);
        diffuseColor.rgb *= mix(.6, 1., smoothstep(.0, .2, vOp.y)) * mix(1., .72, smoothstep(.2, .5, vOp.y) * smoothstep(.62, .45, vOp.y) * .6);`,
      rough: 'roughnessFactor = clamp(.34 + .3 * hgr, .15, 1.);' }),
    // three-strand manila. uv.x follows a strand round the rope, uv.y is metres along it.
    rope: (fade = false) => detail(std({ color: 0xffffff, metalness: 0, roughness: 0.92 }, 0.5), { key: 'rope' + (fade ? '-up' : ''),
      color: `float rg = abs(fract(vUv.x * 3.) - .5) * 2.;                       // 1 in the groove between strands
        float ryarn = sin((vUv.x * 3. * 9. - vUv.y * 150.) * 1.0) * .5 + .5;   // yarns twist the other way inside each strand
        float rfz = vnoise(vec2(vUv.x * 90., vUv.y * 700.));
        vec3 rcol = mix(vec3(.3, .225, .13), vec3(.62, .5, .33), ryarn * .55 + rfz * .45);
        diffuseColor.rgb = rcol * mix(1., .22, smoothstep(.5, 1., rg));${fade ? ' diffuseColor.rgb *= 1. - .985 * smoothstep(1.0, 2.2, vWp.y);' : ''}`,
      rough: 'roughnessFactor = .9;' }),
    // the liquid: a dark, glassy surface with slow ripples
    liquid: () => { const m = new THREE.MeshPhysicalMaterial({ color: 0x0d1416, metalness: 0, roughness: 0.03, ior: 1.6, specularIntensity: 1 });
      m.envMap = env; m.envMapIntensity = 0; m.userData.env = 1.7; all.push(m);
      return detail(m, { key: 'liquid', uniforms: { uTime: U.uTime },
        pars: 'uniform float uTime;',
        normal: `{ vec2 lq = vWp.xz; vec2 lg = vec2(0.);
          float lr = length(vOp.xy);
          lg += normalize(vOp.xy + 1e-4) * (cos(lr * 120. - uTime * 2.6) * .035 * smoothstep(.02, .12, lr) + cos(lr * 54. + uTime * 1.7) * .03);
          lg += (vec2(vnoise(lq * 34. + uTime * .3), vnoise(lq * 34. + 17. - uTime * .27)) - .5) * .09;
          lg.x += sin(lq.y * 70. + uTime * 1.3 + lq.x * 20.) * .02;
          vec3 ln = normalize(vec3(-lg.x, 1., lg.y));
          normal = normalize((viewMatrix * vec4(ln, 0.)).xyz); }` }); },
  };
}

// the worn floor of the court: narrow boards running away from the camera, varnish rubbed thin in patches
export function floorMaterial() {
  return detail(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.5 }), { key: 'floor',
    color: `vec2 fq = vWp.xz; const float fpw = .094;
      float fcol = floor(fq.x / fpw), ffx = fract(fq.x / fpw);
      float flen = 1.9 + 1.3 * hash11(fcol * 3.71 + 2.);
      float fzz = (fq.y + hash11(fcol * 7.31) * 5.) / flen;
      float frow = floor(fzz), ffz = fract(fzz);
      float ftone = hash12(vec2(fcol, frow));
      float faa = clamp(fwidth(fq.x) / fpw, 0., 1.);
      float faz = clamp(fwidth(fq.y) / flen, 0., 1.);
      float fgx = smoothstep(0., .03 + faa, ffx) * smoothstep(1., .97 - faa, ffx);
      float fgz = smoothstep(0., .002 + faz, ffz) * smoothstep(1., .998 - faz, ffz);
      float fgap = mix(fgx * fgz, .94, smoothstep(.12, .55, faa));
      float fgrain = fbm(vec2(fq.x * 30. + ftone * 40., fq.y * 1.1 + ftone * 9.));
      float ffine = vnoise(vec2(fq.x * 210., fq.y * 7. + ftone * 3.));
      float fwear = fbm(fq * .42 + 7.3);
      float fscuff = smoothstep(.5, .78, fbm(vec2(fq.x * 1.7, fq.y * .55) + 21.));
      vec3 fwood = mix(vec3(.085, .06, .04), vec3(.235, .175, .12), clamp(ftone * .5 + fgrain * .62 - .06, 0., 1.));
      fwood *= .8 + .35 * ffine;
      fwood = mix(fwood, fwood * 1.4 + vec3(.012), fwear * .5);
      fwood *= mix(.16, 1., fgap);
      diffuseColor.rgb = fwood;`,
    rough: 'float fseam = smoothstep(.88, 1., ffx) + 1. - smoothstep(0., .12, ffx); roughnessFactor = clamp(.3 + .34 * fwear + .2 * fscuff + .12 * fgrain + .3 * (1. - fgap) + .5 * fseam, .18, 1.);',
    normal: `{ float fk = 1. - smoothstep(.08, .4, faa);
      vec3 fnw = normalize(vec3((smoothstep(.93, 1., ffx) - (1. - smoothstep(0., .07, ffx))) * .2 * fk + ((ffine - .5) * .06 + (ftone - .5) * .05) * fk, 1., (hash12(vec2(frow, fcol) + 3.) - .5) * .03 * fk));
      normal = normalize((viewMatrix * vec4(fnw, 0.)).xyz); }` });
}
