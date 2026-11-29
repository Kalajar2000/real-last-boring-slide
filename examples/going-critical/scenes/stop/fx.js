// stop: light and air. The lamp cookie, the visible cones, dust in the cones, and the grid of 1,596 tiles.
import * as THREE from 'three';
import { rng, GLSL } from '../../engine/kit.js';

/* ---------- the three pools, drawn into a texture that the key light projects ---------- */
// The key light is one far spot. Its shadow matrix tells each texel of the cookie where it lands on the floor, so the pools are true circles there.
export function makeCookie(ctx, inv, centres, R) {
  const rt = ctx.target({ w: 512, h: 512, depth: false });
  const P = ctx.pass(/* glsl */`
    uniform mat4 uInv; uniform vec3 uC[3]; uniform vec3 uCol[3]; uniform float uR;
    void main(){
      vec4 a = uInv * vec4(vUv, 0., 1.), b = uInv * vec4(vUv, 1., 1.);
      vec3 pa = a.xyz / a.w, pb = b.xyz / b.w, rd = normalize(pb - pa);
      vec2 f = (pa + rd * (-pa.y / rd.y)).xz;
      vec3 c = vec3(0.);
      for (int i = 0; i < 3; i++) {
        vec2 d = f - uC[i].xz; float r = length(d) / uR;
        float n = fbm(d * 2.4 + float(i) * 7.) - .5;                 // no lamp is perfectly even
        float m = smoothstep(1.18, .4, r + n * .12); m = m * m * (3. - 2. * m);
        m *= .78 + .22 * smoothstep(.8, 0., r);
        m += .028 * exp(-r * r * .32);                                // a little spill far past the edge
        c += uCol[i] * m;
      }
      gl_FragColor = vec4(c, 1.);
    }`, { uInv: inv, uC: centres, uCol: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], uR: R });
  return { texture: rt.texture, col: P.u.uCol.value, render() { P.render(rt); } };
}

/* ---------- a cone of lit dust under each lamp ---------- */
// Drawn on the back faces of a loose cone; the shader walks back along the view ray and adds up the light it passes through.
export function makeCone(apex, dir, len, R, mobile) {
  const tan = R / len, H = len * 1.12, g = new THREE.ConeGeometry(R * 1.12 * 1.7, H, 24, 1, false); g.translate(0, -H / 2, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uApex: { value: apex.clone() }, uDir: { value: dir.clone().multiplyScalar(-1) }, uTan: { value: tan * 1.2 }, uLen: { value: len }, uLevel: { value: 0 }, uT: { value: 0 }, uCol: { value: new THREE.Color(1, 0.95, 0.86) } },
    vertexShader: 'varying vec3 vWp; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `precision highp float;\n#define STEPS ${mobile ? 9 : 16}\n` + GLSL.noise + /* glsl */`
      uniform vec3 uApex, uDir, uCol; uniform float uTan, uLen, uLevel, uT; varying vec3 vWp;
      void main(){
        vec3 ro = cameraPosition, rd = normalize(vWp - ro), v = ro - uApex;
        // where the view ray is inside the cone: solve it exactly, so every step lands in lit air
        float c2 = 1. / (1. + uTan * uTan), dv = dot(rd, uDir), vv = dot(v, uDir);
        float a = dv * dv - c2, b = 2. * (dv * vv - c2 * dot(rd, v)), c = vv * vv - c2 * dot(v, v), disc = b * b - 4. * a * c, ta = 0., tb = 1e4;
        if (abs(a) < 1e-6) discard;
        if (a < 0.) { if (disc <= 0.) discard; float sq = sqrt(disc); ta = (-b + sq) / (2. * a); tb = (-b - sq) / (2. * a); }
        else if (disc > 0.) { float sq = sqrt(disc); if (dv > 0.) ta = (-b + sq) / (2. * a); else tb = (-b - sq) / (2. * a); }
        float hMin = .2, hMax = uLen * 1.25;                              // below the lamp, above the floor
        if (abs(dv) > 1e-4) { float t0 = (hMin - vv) / dv, t1 = (hMax - vv) / dv; ta = max(ta, min(t0, t1)); tb = min(tb, max(t0, t1)); }
        else if (vv < hMin || vv > hMax) discard;
        if (rd.y < -1e-4) tb = min(tb, -ro.y / rd.y);
        ta = max(ta, 0.); if (tb <= ta) discard;
        float dt = (tb - ta) / float(STEPS), j = hash12(gl_FragCoord.xy + fract(uT * 7.13) * 91.7), acc = 0.;
        for (int i = 0; i < STEPS; i++) {
          vec3 p = ro + rd * (ta + (float(i) + j) * dt), q = p - uApex; float h = max(dot(q, uDir), .05);
          float r = length(q - uDir * h) / (h * uTan);
          float prof = smoothstep(1., .5, r) * (.55 + .45 * smoothstep(.9, 0., r));
          float fall = pow(min(uLen / h, 3.5), 1.35);
          float haze = .5 + vnoise(p * vec3(.8, .45, .8) + vec3(uT * .05, -uT * .035, uT * .02)) + .35 * vnoise(p * 2.6 - vec3(0., uT * .06, 0.));
          acc += prof * fall * haze * dt * smoothstep(.2, 1.1, h);
        }
        gl_FragColor = vec4(uCol * acc * uLevel * .019, 1.);
      }`,
    side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, fog: false,
  });
  const m = new THREE.Mesh(g, mat); m.position.copy(apex).addScaledVector(dir, len * 0.02); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); m.renderOrder = 10; m.frustumCulled = false;
  return { mesh: m, u: mat.uniforms };
}

/* ---------- dust motes: they only show where a cone lights them ---------- */
export function makeDust(apexes, dir, len, R, mobile) {
  const N = mobile ? 500 : 1000, r = rng(42), pos = new Float32Array(N * 3), seed = new Float32Array(N * 4), down = dir.clone().multiplyScalar(-1);
  const side = new THREE.Vector3(1, 0, 0), fwd = new THREE.Vector3().crossVectors(side, down).normalize();
  for (let i = 0; i < N; i++) { const k = i % 3, h = len * (0.3 + 0.7 * Math.sqrt(r())), rr = R * 1.15 * (h / len) * Math.sqrt(r()), an = r() * Math.PI * 2;
    const p = apexes[k].clone().addScaledVector(down, h).addScaledVector(side, Math.cos(an) * rr).addScaledVector(fwd, Math.sin(an) * rr);
    pos[i * 3] = p.x; pos[i * 3 + 1] = Math.max(0.03, p.y); pos[i * 3 + 2] = p.z; seed[i * 4] = r(); seed[i * 4 + 1] = r(); seed[i * 4 + 2] = r(); seed[i * 4 + 3] = k; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uApex: { value: apexes.map(a => a.clone()) }, uDir: { value: down }, uTan: { value: R / len * 1.1 }, uLv: { value: new THREE.Vector3() }, uT: { value: 0 }, uPx: { value: 600 } },
    vertexShader: /* glsl */`
      attribute vec4 aSeed; uniform vec3 uApex[3]; uniform vec3 uDir, uLv; uniform float uTan, uT, uPx; varying float vA;
      void main(){
        vec3 p = position;
        p += vec3(sin(uT * (.09 + .1 * aSeed.x) + aSeed.y * 6.28), sin(uT * (.06 + .07 * aSeed.y) + aSeed.z * 6.28) * .7, cos(uT * (.08 + .09 * aSeed.z) + aSeed.x * 6.28)) * .28;
        int k = int(aSeed.w + .5);
        vec3 q = p - (k == 0 ? uApex[0] : (k == 1 ? uApex[1] : uApex[2])); float h = dot(q, uDir);
        float r = length(q - uDir * h) / max(h * uTan, 1e-3);
        float prof = smoothstep(1., .35, r) * step(.3, h);
        float lv = k == 0 ? uLv.x : (k == 1 ? uLv.y : uLv.z);
        float glint = .25 + 1.6 * pow(abs(sin(uT * (.5 + aSeed.x * 1.4) + aSeed.z * 30.)), 10.);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        float px = uPx * (.005 + .008 * aSeed.y) / max(-mv.z, .3);
        gl_PointSize = clamp(px, 1.3, 6.);
        vA = prof * lv * glint * min(1., px / 1.3) * step(.02, p.y);
      }`,
    fragmentShader: 'precision highp float; varying float vA; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1., .94, .84) * vA * smoothstep(.5, .12, d) * .24, 1.); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 11;
  return { points: pts, u: mat.uniforms };
}

/* ---------- the grid: exactly 42 across x 38 deep = 1,596 tiles, exactly 97 of them fixed ---------- */
export const COLS = 42, ROWS = 38, TOTAL = COLS * ROWS, FIXED = 97;
export function makeTiles(o) {     // o: { x0, z0, pitch }  x0: left edge, z0: near edge; rows run away from the viewer
  // choose the 97 with a seeded shuffle; texel red holds the order each one is fixed in (0..96), 255 means still open
  const r = rng(1596), order = Array.from({ length: TOTAL }, (_, i) => i);
  for (let i = TOTAL - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
  const data = new Uint8Array(TOTAL * 4); let fixed = 0;
  for (let i = 0; i < TOTAL; i++) { data[i * 4] = 255; data[i * 4 + 1] = Math.floor(r() * 256); data[i * 4 + 2] = Math.floor(r() * 256); data[i * 4 + 3] = 255; }
  for (let k = 0; k < FIXED; k++) data[order[k] * 4] = k;
  for (let i = 0; i < TOTAL; i++) if (data[i * 4] < 200) fixed++;
  if (TOTAL !== 1596 || fixed !== 97) throw new Error('stop: tile counts are wrong: ' + fixed + ' of ' + TOTAL);
  const tex = new THREE.DataTexture(data, COLS, ROWS, THREE.RGBAFormat); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
  const w = COLS * o.pitch, d = ROWS * o.pitch, g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex }, uFade: { value: 0 }, uCount: { value: 0 }, uT: { value: 0 }, uO: { value: new THREE.Vector3(o.x0, o.z0, o.pitch) } },
    vertexShader: 'uniform vec3 uO; varying vec2 vG; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vG = vec2((w.x - uO.x) / uO.z, (uO.y - w.z) / uO.z); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'precision highp float;\n' + GLSL.color + /* glsl */`
      uniform sampler2D uMap; uniform float uFade, uCount, uT; varying vec2 vG;
      void main(){
        vec2 id = clamp(floor(vG), vec2(0.), vec2(${COLS - 1}., ${ROWS - 1}.)), f = vG - id;
        vec4 d = texture2D(uMap, (id + .5) / vec2(${COLS}., ${ROWS}.));
        float rank = floor(d.r * 255. + .5), r1 = d.g, r2 = d.b, isFix = step(rank, 200.);
        float st = id.y / ${ROWS - 1}. * .55 + r1 * .2;                          // the wave runs away from the three lights
        float ap = smoothstep(st, st + .25, uFade);
        vec2 e = abs(f - .5), w = fwidth(vG) * .75;
        float face = smoothstep(.435 + w.x, .435 - w.x, e.x) * smoothstep(.435 + w.y, .435 - w.y, e.y);
        float on = isFix * clamp((uCount - rank) * 3., 0., 1.);
        float pulse = isFix * step(rank, uCount) * exp(-max(uCount - rank, 0.) * .3);
        float breathe = .84 + .16 * sin(uT * (.45 + r2 * 1.2) + r1 * 40.);
        vec3 open = vec3(1., .2, .035) * (.25 + .16 * r2) * breathe;            // still open: dim hot orange
        vec3 fixedC = BONE * (2. + 4. * pulse);                                // fixed: bone white
        vec3 col = mix(open, fixedC, on) * (1. - .4 * smoothstep(.12, .435, max(e.x, e.y)));
        vec3 c = mix(mix(open, fixedC, on) * .05, col, face);
        gl_FragColor = vec4(c * ap, ap * (.55 + .45 * face));
      }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, fog: false,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.position.set(o.x0 + w / 2, 0.004, o.z0 - d / 2); mesh.renderOrder = 2;
  return { mesh, u: mat.uniforms, fixed, total: TOTAL };
}
