// stop: the court itself. The worn floor, the pile as a dark stepped mass, its timber cradle, the second rod hung above it, the far wall.
import * as THREE from 'three';
import { rng, ss, lerp, GLSL } from '../../engine/kit.js';
import { floorMaterial, mats } from './mat.js';
import { builder } from './props.js';

const PI = Math.PI;

export function buildRoom(scene, o) {      // o: { pileZ, wallZ, fog, fogDensity, sheave (Vector3, above exhibit two), U }
  const M = mats(null, o.U);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), floorMaterial()); floor.rotation.x = -PI / 2; floor.receiveShadow = true; scene.add(floor);

  /* ---- the pile: only the bricks you could see, as instances ---- */
  const bw = 0.165, bl = 0.66, bh = 0.165, LAYERS = 44, W0 = 5.2, Y0 = 0.32, PZ = o.pileZ, PX = o.pileX || 0;
  const half = (l) => { const t = (l + 0.5) / LAYERS, w = t < 0.4 ? lerp(0.8, 1, ss(0, 0.4, t)) : Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.4) / 0.64, 2))); return Math.max(1.3, Math.round(W0 * w / (bl / 2)) * (bl / 2)); };
  const inside = (l, x, z) => { if (l < 0 || l >= LAYERS) return false; const w = half(l); return Math.pow(Math.abs(x) / w, 3.4) + Math.pow(Math.abs(z) / w, 3.4) <= 1; };
  const list = [], r = rng(1942);
  for (let l = 0; l < LAYERS; l++) { const alongX = l % 2 === 0, sx = alongX ? bl : bw, sz = alongX ? bw : bl, w = half(l), nx = Math.ceil(w / sx) + 1, nz = Math.ceil(w / sz) + 1, sh = (l % 4 < 2 ? 0 : 0.5);
    for (let ix = -nx; ix <= nx; ix++) for (let iz = -nz; iz <= nz; iz++) { const x = (ix + (alongX ? sh : 0)) * sx, z = (iz + (alongX ? 0 : sh)) * sz;
      if (!inside(l, x, z)) continue;
      const top = !inside(l + 1, x, z), side = !inside(l, x - sx, z) || !inside(l, x + sx, z), front = !inside(l, x, z + sz), under = l > 0 && !inside(l - 1, x, z) && z > -1;
      if (!(top || side || front || under)) continue; if (z < -w * 0.62 && !top) continue;
      list.push([PX + x, Y0 + (l + 0.5) * bh, PZ + z, sx * 0.975, sz * 0.975, 0.72 + 0.28 * r()]); } }
  const bricks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x3a3c41, roughness: 0.86, metalness: 0 }), list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  list.forEach((b, i) => { m4.compose(p.set(b[0], b[1], b[2]), q, sc.set(b[3], bh * 0.965, b[4])); bricks.setMatrixAt(i, m4); bricks.setColorAt(i, c.setRGB(b[5], b[5], b[5] * 1.04)); });
  bricks.instanceMatrix.needsUpdate = true; bricks.instanceColor.needsUpdate = true; bricks.frustumCulled = false; scene.add(bricks);
  const top = Y0 + LAYERS * bh;

  /* ---- timber: the cradle round the lower half, a beam overhead, the second rod on its rope ---- */
  const B = builder(), timber = M.timber([0.022, 0.016, 0.011], [0.1, 0.075, 0.05]), iron = M.dark(0x121314, 0.5), pale = M.steel(0x9c9e9a, 0.45);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), CW = W0 + 0.14, CH = Y0 + LAYERS * bh * 0.42;
  B.add(timber, box(CW * 2 + 0.6, Y0 - 0.02, CW * 2 + 0.6), [PX, (Y0 - 0.02) / 2, PZ]);                           // the timber bed it stands on
  for (const s of [-1, 1]) {                                                                                      // a frame up each side, where the pile overhangs
    for (let i = -2; i <= 3; i++) B.add(timber, box(0.2, CH, 0.2), [PX + s * CW, CH / 2, PZ + i * CW / 3]);
    for (const y of [CH * 0.36, CH * 0.82]) B.add(timber, box(0.16, 0.2, CW * 1.8), [PX + s * (CW + 0.18), y, PZ + CW * 0.18]);
    B.add(timber, box(0.16, CH * 1.15, 0.16), [PX + s * (CW + 0.95), CH * 0.47, PZ + CW * 0.6], [0, 0, s * 0.5]);
    B.add(timber, box(0.16, CH * 1.15, 0.16), [PX + s * (CW + 0.95), CH * 0.47, PZ - CW * 0.1], [0, 0, s * 0.5]); }
  const beamY = top + 3.4, rodX = PX + 0.7, rodZ = PZ + 0.4;
  B.add(timber, box(16, 0.3, 0.24), [PX, beamY, rodZ]);
  B.add(iron, new THREE.TorusGeometry(0.13, 0.03, 8, 20), [rodX, beamY - 0.34, rodZ], [0, PI / 2, 0]);
  B.add(pale, box(0.11, 2.7, 0.024), [rodX, top + 0.25 + 1.35, rodZ]);                                             // the second rod, hanging over its slot
  // the sheave the rope from exhibit two runs up to, on its own short beam
  const a = o.sheave;
  B.add(timber, box(4, 0.26, 0.22), [a.x, a.y + 0.36, a.z]); B.add(iron, new THREE.TorusGeometry(0.13, 0.03, 8, 20), [a.x, a.y + 0.02, a.z], [0, PI / 2, 0]);
  const tg = B.build(); tg.traverse(m => { m.castShadow = false; }); scene.add(tg);

  /* ---- the far wall: painted brick, a cold wash of daylight from a window out of sight ---- */
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(120, 30), new THREE.ShaderMaterial({
    uniforms: { uFog: { value: new THREE.Color(o.fog) }, uDen: { value: o.fogDensity }, uWash: { value: 1 }, uC: { value: new THREE.Vector2(PX + 1.8, 6.2) } },
    vertexShader: 'varying vec3 vWp; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'precision highp float;\n' + GLSL.noise + /* glsl */`
      uniform vec3 uFog; uniform vec2 uC; uniform float uDen, uWash; varying vec3 vWp;
      void main(){
        vec2 q = vWp.xy, b = q * vec2(1. / .62, 1. / .2); b.x += .5 * floor(b.y); vec2 fb = fract(b), w = fwidth(b);
        float mortar = smoothstep(0., .05 + w.x, fb.x) * smoothstep(1., .95 - w.x, fb.x) * smoothstep(0., .1 + w.y, fb.y) * smoothstep(1., .9 - w.y, fb.y);
        mortar = mix(mortar, .8, smoothstep(.2, .8, w.y));
        float n = fbm(q * .3), tone = hash12(floor(b));
        vec3 c = vec3(.0035, .0045, .007) * (.5 + .5 * mortar) * (.55 + .9 * n) * (.8 + .4 * tone);
        vec2 wv = (q - uC) * vec2(.1, .15);
        float wash = exp(-dot(wv, wv)) + .35 * exp(-dot(wv * .45, wv * .45));
        c += vec3(.4, .56, .9) * .03 * wash * uWash * (.55 + .45 * mortar) * (.6 + .7 * n);
        float d = length(vWp - cameraPosition), fg = 1. - exp(-uDen * uDen * d * d);
        c = mix(c, uFog, fg);
        gl_FragColor = vec4(c, 1.);
      }`, fog: false }));
  wall.position.set(0, 15, o.wallZ); scene.add(wall);

  /* ---- three lamp heads, hung on their flex ---- */
  const lampMats = [], LB = builder(), can = M.dark(0x0b0c0d, 0.6), up = new THREE.Vector3(0, 1, 0), lq = new THREE.Quaternion().setFromUnitVectors(up, o.dir), le = new THREE.Euler().setFromQuaternion(lq);
  o.apex.forEach((ap) => {
    LB.add(can, new THREE.CylinderGeometry(0.05, 0.085, 0.17, 16, 1, true), [ap.x, ap.y, ap.z], [le.x, le.y, le.z]);
    LB.add(can, new THREE.CylinderGeometry(0.03, 0.052, 0.03, 16), [ap.x + o.dir.x * 0.1, ap.y + o.dir.y * 0.1, ap.z + o.dir.z * 0.1], [le.x, le.y, le.z]);
    LB.add(can, new THREE.CylinderGeometry(0.008, 0.008, 4, 5), [ap.x, ap.y + 2.1, ap.z]);
    const lm = new THREE.MeshBasicMaterial({ color: 0x000000 }), bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), lm);
    bulb.position.copy(ap).addScaledVector(o.dir, -0.07); scene.add(bulb); lampMats.push(lm);
  });
  const lg = LB.build(); lg.traverse(m => { m.castShadow = false; m.receiveShadow = false; if (m.material) m.material.side = THREE.DoubleSide; }); scene.add(lg);

  return { floor, bricks, wall, lampMats, pileTop: top, brickCount: list.length };
}
