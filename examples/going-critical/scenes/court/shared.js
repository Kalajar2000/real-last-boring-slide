// court: constants, the material patch helper and the light maths shared by the dust and the volumetric pass.
import * as THREE from 'three';
import { GLSL } from '../../engine/kit.js';

// Room, in metres. Floor is y = 0, the pile stands on the origin, the camera looks down -z.
export const K = {
  XL: -7.5, XR: 8.5, ZB: -8, ZG: -11.5, ZF: 20, H: 10.5,           // left wall, right wall, back wall, gallery back, wall behind camera, ceiling
  WY0: 5.3, SH: 0.42, SP: 0.86, NS: 4, WT: 0.1, WZ0: -5, PITCH: 2.0, NP: 9, MUL: 0.16,   // the high slit window in the left wall: three slits, nine bays
  BALC: 6.1,                                                        // balcony floor height
  BASE: 0.3,                                                        // timber platform under the pile
  ROT: -0.5,                                                        // the pile stands turned in the room, a corner toward the camera
  LAYERS: [6, 6, 6, 6, 7, 7, 7, 7, 7, 6, 6, 6, 5, 5, 5, 4, 4, 4, 3, 3],   // side of each brick layer in metres (bricks are 1 x 0.25 x 0.25)
  ROD: { y: 0.3 + 6 * 0.25 + 0.125, z: 1.125, face: 3.5, inch: 0.0254 },
};
export const SUN = new THREE.Vector3(0.78, -0.42, -0.47).normalize();   // the way daylight travels
export const CORE = new THREE.Vector3(0, 2.9, 0);
export const SUNC = new THREE.Color(0.56, 0.74, 1.0);                    // cold daylight
export const LAMPC = new THREE.Color(1.0, 0.8, 0.6);                     // tungsten work lamp

const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
// Light that got in through the slit window, and the pile's shadow inside it. Needs `uniform vec3 uSun`.
export const PILE_GLSL = `vec3 toPileF(vec3 v){ return vec3(v.x*${f(Math.cos(K.ROT))}-v.z*(${f(Math.sin(K.ROT))}), v.y, v.x*(${f(Math.sin(K.ROT))})+v.z*${f(Math.cos(K.ROT))}); }`;
export const LIGHT_GLSL = /* glsl */`
float slit(vec3 p){
  float s=(p.x-(${f(K.XL)}))/uSun.x; vec3 q=p-uSun*s; float e=.02+.009*s;
  float ys=(q.y-(${f(K.WY0)}))/${f(K.SP)}; float fy=fract(ys)*${f(K.SP)}; float sh=${f(K.SH)}-${f(K.WT)}*(-uSun.y/uSun.x);
  float my=step(0.,ys)*step(ys,${f(K.NS)})*smoothstep(-e,e,fy)*smoothstep(sh+e,sh-e,fy);
  my=max(my,step(0.,ys)*step(ys,${f(K.NS)})*smoothstep(e,-e,fy-${f(K.SP)}));
  float zz=(q.z-(${f(K.WZ0)}))/${f(K.PITCH)}; float fz=fract(zz)*${f(K.PITCH)}; float m=${f(K.MUL * 0.5 + 0.03)};
  float mz=step(0.,zz)*step(zz,${f(K.NP)})*smoothstep(m-e,m+e,fz)*smoothstep(${f(K.PITCH)}-m+e,${f(K.PITCH)}-m-e,fz);
  return my*mz*step(0.,s);
}
vec3 toPile(vec3 v){ return vec3(v.x*${f(Math.cos(K.ROT))}-v.z*(${f(Math.sin(K.ROT))}), v.y, v.x*(${f(Math.sin(K.ROT))})+v.z*${f(Math.cos(K.ROT))}); }
float boxHit(vec3 ro, vec3 inv, vec3 bmin, vec3 bmax){ vec3 t0=(bmin-ro)*inv, t1=(bmax-ro)*inv; vec3 tn=min(t0,t1), tf=max(t0,t1);
  float a=max(max(tn.x,tn.y),tn.z), b=min(min(tf.x,tf.y),tf.z); return step(a,b)*step(0.,b); }
float pileShade(vec3 pw){ vec3 p=toPile(pw); vec3 inv=-1./toPile(uSun);
  float h=boxHit(p,inv,vec3(-3.5,0.,-3.5),vec3(3.5,2.55,3.5));
  h=max(h,boxHit(p,inv,vec3(-2.75,2.55,-2.75),vec3(2.75,3.9,2.75)));
  h=max(h,boxHit(p,inv,vec3(-1.75,3.9,-1.75),vec3(1.75,5.3,1.75)));
  return 1.-h; }
`;

// The pile's own light on the room, added by hand so it can be broken into bands and spokes, the way light leaves a stack through its joints.
// Needs `uniform float uHot, uT; uniform vec3 uCore;` and runs after the normal is known.
export const HOT_PARS = /* glsl */`uniform float uHot; uniform float uT; uniform vec3 uCore;`;
export const HOT_LIGHT = /* glsl */`
  if (uHot > .001) { vec3 hl = uCore - vWP; float hd2 = dot(hl, hl); vec3 hdir = hl * inversesqrt(hd2);
    vec3 wN = inverseTransformDirection(normal, viewMatrix); float ndl = max(dot(wN, hdir), 0.);
    float az = atan(hdir.z, hdir.x), el = hdir.y;
    float g1 = vnoise(vec2(az * 2.6 + 1.7, el * 34. + uT * .05)), g2 = vnoise(vec2(az * 19. + uT * .04, el * 3. + 9.)), g3 = vnoise(vec2(az * 5. - uT * .03, el * 9.));
    float gobo = .5 + .95 * smoothstep(.3, .75, g1) + .55 * smoothstep(.35, .8, g2) * g3;
    gobo = mix(gobo, 1.15, smoothstep(5., 16., sqrt(hd2)) * .55);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .1, .018) * (uHot * .32 * ndl / (hd2 + 2.) * gobo); }
`;

// Extend a built-in material: world position, local position and local normal are handed to the fragment stage,
// and snippets are spliced in after the standard colour, roughness, normal and emissive steps.
export function patch(mat, o) {
  // centroid sampling plus a clamp: a face seen exactly edge-on must not hand the fragment stage runaway interpolated values
  const V = 'centroid varying vec3 vWPr; centroid varying vec3 vLPr; centroid varying vec3 vLNr;\n';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, o.uniforms || {});
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + V + (o.vpars || ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLPr = position; vLNr = normal;
        #ifdef USE_INSTANCING
          vWPr = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
        #else
          vWPr = (modelMatrix * vec4(transformed, 1.)).xyz;
        #endif
        ` + (o.vmain || ''));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + V + GLSL.noise + GLSL.color + (o.fpars || ''))
      .replace('void main() {', 'void main() {\n vec3 vWP = clamp(vWPr, -90., 90.); vec3 vLP = clamp(vLPr, -90., 90.); vec3 vLN = vLNr;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (o.color || ''))
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + (o.rough || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (o.normal || ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (o.emissive || ''));
  };
  mat.customProgramCacheKey = () => 'court-' + o.key;
  return mat;
}

// A unit box instanced many times with its own size and turn: timbers, rails, furniture.
export function boxes(list, material, { cast = true, receive = true } = {}) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, list.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  list.forEach((b, i) => { p.set(b.p[0], b.p[1], b.p[2]); s.set(b.s[0], b.s[1], b.s[2]); e.set(b.r ? b.r[0] : 0, b.r ? b.r[1] : 0, b.r ? b.r[2] : 0); q.setFromEuler(e); m.compose(p, q, s); mesh.setMatrixAt(i, m); });
  mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.frustumCulled = false;
  return mesh;
}
