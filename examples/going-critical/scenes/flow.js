// flow: ten thousand agents on one problem, drawn as ten thousand lights carried by a turbulent flow that winds itself
// into a vortex tube. Then the result: 166 sheets leave the tube and settle into a stack under a lamp.
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, lerp, clamp, ease, rng } from '../engine/kit.js';
import { AGENT_VERT, AGENT_FRAG, TRAIL_VERT, TRAIL_FRAG, hazeFrag, BACK_VERT, BACK_FRAG, noise3D, axisOffJS, bulgeJS, R0 } from './flow/glsl.js';

const AGENTS = 10000;  // the fact: one light per agent. Never scaled down, on any device.
const LEADERS = 40;    // every 250th agent is drawn hot, with a trail. They are part of the 10,000, not extra.
const PAGES = 166;     // the fact: sheets in the stack
const TRAIL_SEG = 30;
const SW = 1.06, SL = 1.5, GAP = 0.0023;   // one sheet, and its share of the stack's height
const FLY = 0.125;                         // share of beat two that one sheet spends in the air
const START = 0.07;                        // the first sheet waits for the camera to find the plinth
const TAU = Math.PI * 2;

// Two layouts. Landscape: the tube runs from deep upper left to the near right, the stack sits lower right.
// Portrait: the tube crosses the top of the frame and the stack sits just under it, all above the copy.
const LAY = {
  land: { axis: [0.74, -0.14, 0.66], C: [0.3, 2.45, 0], fov: 38,
    cam0: [0.6, 1.5, 12.6], tgt0: [1.2, 0.9, 0], x0: 0.12, y0: 0, push: 0.22,
    cam1: [2.0, 2.6, 11.8], tgt1: [2.6, 0.35, 2], x1: 0.16, y1: 0,
    yP: 2.4, drop: [2.2, -2.6, 2.4], yaw: 1.15, tag: 1.15, tagAt: [-0.58, 0.93, 0.2], mask: [-0.4, 0.3, -0.45, 0.2, 0.62] },
  port: { axis: [0.62, -0.22, 0.75], C: [-0.2, 2.2, 0], fov: 38,
    cam0: [0, 1.7, 12], tgt0: [0.1, 2, 0], py0: 0.18, push: 0.2,
    cam1: [0.3, 2.7, 10.4], tgt1: [0.5, 0.3, 2.5], py1: 0.24,
    yP: 2.6, drop: [-0.9, -2.2, 1.6], yaw: 1.2, tag: 1.05, tagAt: [-0.5, 1.0, 0.12], mask: [2, 3, -0.5, 0.02, 0.8] },
};
for (const L of Object.values(LAY)) for (const k of ['axis', 'C', 'cam0', 'tgt0', 'cam1', 'tgt1', 'drop']) L[k] = new THREE.Vector3(...L[k]);

export default {
  id: 'flow', title: 'Ten thousand agents', enterWith: 'ripple',
  grade: { bloom: 0.7, threshold: 0.85, halation: 0.14, vignette: 0.46, contrast: 1.07, grain: 0.045, gain: [0.97, 1, 1.05] },
  beats: CONTENT.flow.map((c, i) => ({ ...c, ...[
    { delay: 1.4, dur: 6.2, hold: 3.2, hud: 'agents at work\n<b>10,000</b>' },
    { delay: 0.2, dur: 9, hold: 2.8, hud: 'status\n<b>neither confirmed nor refuted</b>' }][i] })),

  create(ctx) {
    const { renderer } = ctx;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    const R = rng(10000);

    /* ---------- the swarm: exactly 10,000 instanced quads, moved entirely in the vertex shader ---------- */
    const U = { uT: { value: 0 }, uG: { value: 0 }, uGR: { value: 0 }, uAc: { value: 1.3 }, uVc: { value: 1 }, uAcc: { value: new THREE.Vector4() }, uAccR: { value: new THREE.Vector4() }, uBend: { value: 0.3 },
      uRes: { value: new THREE.Vector2(2, 2) }, uPx: { value: 1 }, uScale: { value: 1 }, uFocus: { value: 12 }, uCoc: { value: 6.5 }, uDim: { value: 1 }, uShutter: { value: 0.11 }, uTrail: { value: 1.5 }, uMask: { value: new THREE.Vector4(-0.4, 0.3, -0.45, 0.2) }, uMaskK: { value: 0.6 } };
    const aA = new Float32Array(AGENTS * 4), aB = new Float32Array(AGENTS * 4), aLead = new Float32Array(AGENTS), lead = [];
    for (let i = 0; i < AGENTS; i++) {
      for (let k = 0; k < 4; k++) { aA[i * 4 + k] = R(); aB[i * 4 + k] = R(); }
      if (i % (AGENTS / LEADERS) === 0) {   // leaders ride the wall or a wide loop just outside it, where a trail reads best
        const j = lead.length; aLead[i] = 1; aA[i * 4] = 0.12 + 0.8 * R(); aB[i * 4 + 1] = j % 2 ? 0.3 : 0.9; aB[i * 4 + 2] = j % 2 ? R() : 0.12 + 0.42 * R(); aB[i * 4 + 3] = 0.6 + 0.4 * R(); lead.push(i);
      }
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('aA', new THREE.InstancedBufferAttribute(aA, 4)); geo.setAttribute('aB', new THREE.InstancedBufferAttribute(aB, 4)); geo.setAttribute('aLead', new THREE.InstancedBufferAttribute(aLead, 1));
    geo.instanceCount = AGENTS;
    const glowMat = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ uniforms: U, vertexShader, fragmentShader, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide });
    const agents = new THREE.Mesh(geo, glowMat(AGENT_VERT, AGENT_FRAG)); agents.frustumCulled = false; agents.renderOrder = 2;

    // trails: one ribbon per leader, every vertex asks where that same agent was a moment ago
    const nV = LEADERS * (TRAIL_SEG + 1) * 2, tA = new Float32Array(nV * 4), tB = new Float32Array(nV * 4), tK = new Float32Array(nV), tS = new Float32Array(nV), idx = [];
    lead.forEach((ai, j) => { for (let k = 0; k <= TRAIL_SEG; k++) for (let sd = 0; sd < 2; sd++) {
      const v = (j * (TRAIL_SEG + 1) + k) * 2 + sd; for (let c = 0; c < 4; c++) { tA[v * 4 + c] = aA[ai * 4 + c]; tB[v * 4 + c] = aB[ai * 4 + c]; } tK[v] = k / TRAIL_SEG; tS[v] = sd ? 1 : -1;
      if (k < TRAIL_SEG && sd === 0) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); } });
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nV * 3), 3)); tGeo.setAttribute('aA', new THREE.BufferAttribute(tA, 4)); tGeo.setAttribute('aB', new THREE.BufferAttribute(tB, 4));
    tGeo.setAttribute('aK', new THREE.BufferAttribute(tK, 1)); tGeo.setAttribute('aSide', new THREE.BufferAttribute(tS, 1)); tGeo.setIndex(idx);
    const trails = new THREE.Mesh(tGeo, glowMat(TRAIL_VERT, TRAIL_FRAG)); trails.frustumCulled = false; trails.renderOrder = 1;
    const tube = new THREE.Group(); tube.add(agents, trails); scene.add(tube);

    /* ---------- the fluid's body: haze marched at a third of the size, and a backdrop that carries it ---------- */
    const n3 = new THREE.Data3DTexture(noise3D(48, 5), 48, 48, 48); n3.format = THREE.RedFormat; n3.type = THREE.UnsignedByteType; n3.minFilter = n3.magFilter = THREE.LinearFilter;
    n3.wrapS = n3.wrapT = n3.wrapR = THREE.RepeatWrapping; n3.unpackAlignment = 1; n3.needsUpdate = true;
    const invVP = new THREE.Matrix4(), tubeInv = new THREE.Matrix4(), camPos = new THREE.Vector3();
    const haze = ctx.pass(hazeFrag(ctx.mobile ? 14 : 22), { tN: n3, uInvVP: invVP, uTubeInv: tubeInv, uCam: camPos, uT: 0, uG: 0, uDim: 1, uSwirl: 0.5, uCyc: 0, uAxial: 0, uBend: 0.3 });
    let hazeRT = ctx.target({ w: 64, h: 36, depth: false });
    const BU = { tHaze: { value: hazeRT.texture }, tN: { value: n3 }, uRes: U.uRes, uDir: { value: new THREE.Vector2(1, 0) }, uMid: { value: new THREE.Vector2(0.5, 0.5) }, uT: U.uT, uSpot: { value: 0 }, uDim: U.uDim, uMask: U.uMask, uMaskK: U.uMaskK, uInvVP: { value: invVP }, uCam: { value: camPos },
      uLp: { value: new THREE.Vector3() }, uLd: { value: new THREE.Vector3(0, -1, 0) }, uLh: { value: 6 }, uLtan: { value: 0.3 } };
    const back = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)),
      new THREE.ShaderMaterial({ uniforms: BU, vertexShader: BACK_VERT, fragmentShader: BACK_FRAG, depthTest: false, depthWrite: false }));
    back.frustumCulled = false; back.renderOrder = -1000; scene.add(back);

    /* ---------- what came back: 166 sheets, a plinth, a lamp, a tag ---------- */
    const set = new THREE.Group(); scene.add(set);   // everything that stands on the plinth; its origin is the centre of the plinth's top
    const speck = document.createElement('canvas'); speck.width = speck.height = 256;
    { const g = speck.getContext('2d'), im = g.createImageData(256, 256), Rs = rng(31); for (let i = 0; i < 256 * 256; i++) { const v = 150 + Rs() * 70 + (Rs() < 0.02 ? 35 : 0); im.data[i * 4] = v; im.data[i * 4 + 1] = v; im.data[i * 4 + 2] = v + 4; im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); }
    const speckTex = new THREE.CanvasTexture(speck); speckTex.colorSpace = THREE.SRGBColorSpace; speckTex.wrapS = speckTex.wrapT = THREE.RepeatWrapping; speckTex.repeat.set(3, 3); speckTex.anisotropy = 4;
    const stone = new THREE.MeshStandardMaterial({ color: 0x5d6168, map: speckTex, roughness: 0.74, metalness: 0.05 });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.35, 0.16, 96), stone); plinth.position.y = -0.08; plinth.receiveShadow = true; set.add(plinth);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.2, 7, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.8 })); stem.position.y = -3.66; set.add(stem);

    const sheetGeo = new THREE.BoxGeometry(SW, GAP, SL);
    const glowAttr = new THREE.InstancedBufferAttribute(new Float32Array(PAGES), 1); glowAttr.setUsage(THREE.DynamicDrawUsage); sheetGeo.setAttribute('aGlow', glowAttr);
    // the face of a page: grey rules where lines of a proof would be. Marks only, no characters.
    const page = document.createElement('canvas'); page.width = 362; page.height = 256;   // the long side of the sheet runs along u
    { const g = page.getContext('2d'), Rl = rng(88); g.fillStyle = '#f4efe5'; g.fillRect(0, 0, 362, 256); g.translate(362, 0); g.rotate(Math.PI / 2);   // draw upright: 256 wide, 362 tall
      g.fillStyle = 'rgba(40,36,32,.5)'; g.fillRect(34, 30, 120, 5);
      g.fillStyle = 'rgba(40,36,32,.3)'; let y = 52; while (y < 330) { const eq = Rl() < 0.16, w = eq ? 60 + Rl() * 70 : (Rl() < 0.14 ? 60 + Rl() * 80 : 178 + Rl() * 10); g.fillRect(eq ? 128 - w / 2 : 34, y, w, eq ? 3.4 : 2.6); y += eq ? 15 : (Rl() < 0.12 ? 17 : 8.5); } }
    const pageTex = new THREE.CanvasTexture(page); pageTex.colorSpace = THREE.SRGBColorSpace; pageTex.anisotropy = 8;
    const litFromSwarm = (m) => { m.onBeforeCompile = (sh) => {   // a sheet is still light when it leaves the swarm: glow per instance, bright at the nose
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying vec2 vGlow;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGlow=vec2(aGlow*(.1+1.5*pow(clamp(position.z/${SL.toFixed(3)}+.5,0.,1.),2.2)),aGlow);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGlow;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=1.-min(vGlow.y*.45,.95);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.42,.68,1.)*vGlow.x;'); }; return m; };
    const paper = litFromSwarm(new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.86, metalness: 0 })), paperTop = litFromSwarm(new THREE.MeshStandardMaterial({ color: 0xfbf8f1, map: pageTex, roughness: 0.86, metalness: 0 }));
    const sheets = new THREE.InstancedMesh(sheetGeo, [paper, paper, paperTop, paper, paper, paper], PAGES); sheets.castShadow = true; sheets.frustumCulled = false; sheets.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(sheets);
    const Rp = rng(166), SH = [], tint = new THREE.Color();
    const pace = (x) => lerp(x, x * x * x * (x * (6 * x - 15) + 10), 0.35);   // sheets sent by time x: a little slower at both ends
    // A real stack is made of small batches that sit a hair off each other, plus the odd sheet askew: neat, not perfect.
    let left = 0, gx = 0, gz = 0, gy = 0, gv = 1;
    for (let i = 0; i < PAGES; i++) {
      if (left-- <= 0) { left = 7 + Math.floor(Rp() * 22); gx = (Rp() - 0.5) * 0.009; gz = (Rp() - 0.5) * 0.009; gy = (Rp() - 0.5) * 0.009; gv = 0.88 + 0.11 * Rp(); }
      let lo = 0, hi = 1; for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (pace(mid) < i / (PAGES - 1)) lo = mid; else hi = mid; }
      const loose = Rp() < 0.06 && i < PAGES - 1;
      SH.push({ l: START + lo * (1 - START - FLY), yaw: gy + (loose ? (Rp() - 0.5) * 0.09 : 0), dx: gx + i * 0.00007 + (loose ? (Rp() - 0.5) * 0.04 : 0), dz: gz - i * 0.00005 + (loose ? (Rp() - 0.5) * 0.04 : 0),
        ys: -3.6 + Rp() * 5, ph: -2.2 + Rp() * 2.6, az: Rp() * TAU, r: Rp(), r2: Rp(), fp: Rp() * TAU });
      const v = loose ? 0.99 : gv; tint.setRGB(v, v * 0.992, v * 0.965); sheets.setColorAt(i, tint);
    }
    sheets.instanceColor.needsUpdate = true;

    const tagTex = ctx.text([{ text: '166 pages', size: 112, weight: 500, font: 'mono', color: '#1a1714' }], { pad: 30, bg: '#ebe5d8', align: 'center' });
    const TW = 0.8, TH = TW / tagTex.aspect, card = new THREE.MeshStandardMaterial({ color: 0xcfc9bc, roughness: 0.9 });
    const tagG = new THREE.Group(); tagG.rotation.order = 'YXZ'; set.add(tagG);
    const tag = new THREE.Mesh(new THREE.BoxGeometry(TW, TH, 0.016), [card, card, card, card, new THREE.MeshStandardMaterial({ map: tagTex.texture, roughness: 0.88 }), card]);
    tag.position.y = TH / 2; tag.castShadow = true; tag.receiveShadow = true; tagG.add(tag);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.022, TH, 0.02), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.2, 0.16, 0.03) })); stripe.position.set(-TW / 2 - 0.011, TH / 2, 0); tagG.add(stripe);

    const lamp = new THREE.SpotLight(0xfff0dc, 0, 0, 0.24, 0.9, 2); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.camera.near = 4; lamp.shadow.camera.far = 14; lamp.shadow.bias = -0.0007; lamp.shadow.normalBias = 0.012;
    scene.add(lamp, lamp.target);
    const swarmLight = new THREE.PointLight(0x7fb2ff, 0, 16, 2); scene.add(swarmLight);
    scene.add(new THREE.HemisphereLight(0x1b2c4a, 0x000000, 0.35));

    /* ---------- scratch and state ---------- */
    const acc = [0, 0, 0, 0]; let prevG = 0, first = true, landedSeen = 0, wasTight = false, layout = null;
    const Xl = new THREE.Vector3(), Yl = new THREE.Vector3(), Zl = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), AZ = new THREE.Vector3(0, 0, 1);
    const S = new THREE.Vector3(), C1 = new THREE.Vector3(), C2 = new THREE.Vector3(), E = new THREE.Vector3(), nrm = new THREE.Vector3(), tan = new THREE.Vector3(), bx = new THREE.Vector3(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), vel = new THREE.Vector3();
    const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q = new THREE.Quaternion(), qf = new THREE.Quaternion(), m4 = new THREE.Matrix4(), basis = new THREE.Matrix4();
    const camP = new THREE.Vector3(), camT = new THREE.Vector3(), peel = new THREE.Vector3(), stack = new THREE.Vector3(), tmp = new THREE.Vector3();
    function place(L) {   // turn tube space into the world for this layout, and stand the plinth under the peel point
      layout = L; Yl.copy(L.axis).normalize(); Zl.copy(UP).addScaledVector(Yl, -UP.dot(Yl)).normalize(); Xl.crossVectors(Yl, Zl);
      basis.makeBasis(Xl, Yl, Zl); tube.quaternion.setFromRotationMatrix(basis); tube.position.copy(L.C); tube.updateMatrixWorld(true);
      peel.set(0, L.yP, 0).applyMatrix4(tube.matrixWorld); stack.copy(peel).add(L.drop); set.position.copy(stack); stack.x += 0.2; stack.z -= 0.14;
      tagG.scale.setScalar(L.tag); tagG.position.set(L.tagAt[0], 0, L.tagAt[1]); tagG.rotation.set(-0.3, L.tagAt[2], 0);
      U.uMask.value.set(L.mask[0], L.mask[1], L.mask[2], L.mask[3]); U.uMaskK.value = L.mask[4];
      lamp.position.copy(set.position).add(tmp.set(-1.0, 9, 2.2)); lamp.target.position.copy(set.position).add(tmp.set(0, 0.1, 0.1)); lamp.target.updateMatrixWorld();
      BU.uLp.value.copy(lamp.position); BU.uLd.value.copy(lamp.target.position).sub(lamp.position); BU.uLh.value = BU.uLd.value.length(); BU.uLd.value.normalize(); BU.uLtan.value = Math.tan(lamp.angle) * 0.8;
      tubeInv.copy(tube.matrixWorld).invert();
    }

    return {
      scene, camera,
      enter(s) { acc[0] = acc[1] = acc[2] = acc[3] = 0; prevG = ss(0, 1, s.p[0]); first = true; landedSeen = 0; wasTight = prevG > 0.8; },
      resize(w, h) { hazeRT.dispose(); hazeRT = ctx.target({ w: Math.max(32, Math.round(w / 3)), h: Math.max(32, Math.round(h / 3)), depth: false }); BU.tHaze.value = hazeRT.texture; },
      update(s, dt) {
        const L = s.portrait ? LAY.port : LAY.land; if (L !== layout) place(L);
        const t = s.t, G = ss(0, 1, s.p[0]), p1 = s.p[1], e1 = ease.inOut(ss(0, 0.24, p1)), bend = 0.3;
        // four running sums stand in for "how long has an agent with this delay been in the vortex"
        for (let j = 0; j < 4; j++) { const r = ss(j / 6, j / 6 + 0.5, G); acc[j] += r * dt; U.uAccR.value.setComponent(j, r); U.uAcc.value.setComponent(j, acc[j]); }
        U.uGR.value = (G - prevG) / Math.max(dt, 1e-4); prevG = G; U.uT.value = t; U.uG.value = G; U.uBend.value = bend;

        // camera: a slow drift, a push in as the tube tightens, then a move down and back to take in the stack
        camP.copy(L.cam0).lerp(L.tgt0, L.push * G).lerp(L.cam1, e1); camT.copy(L.tgt0).lerp(L.tgt1, e1);
        camP.x += 0.4 * Math.sin(t * 0.11); camP.y += 0.2 * Math.sin(t * 0.083 + 1); camP.z += 0.25 * Math.sin(t * 0.07 + 2);
        camera.position.copy(camP); camera.lookAt(camT);
        frame(camera, s, { fov: L.fov, x: lerp(L.x0 ?? 0.13, L.x1 ?? 0.13, e1), y: lerp(L.y0 ?? 0.03, L.y1 ?? 0.03, e1), py: lerp(L.py0 ?? 0.19, L.py1 ?? 0.19, e1) });
        camera.updateMatrixWorld(); invVP.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); camPos.copy(camera.position);
        tmp.copy(tube.position).project(camera); pos.copy(tube.position).addScaledVector(Yl, 4).project(camera);   // the axis as the screen sees it
        BU.uMid.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5); BU.uDir.value.set((pos.x - tmp.x) * s.aspect, pos.y - tmp.y).normalize();
        const dim = lerp(1, 0.36, e1);
        U.uRes.value.set(s.w, s.h); U.uPx.value = s.h / (2 * Math.tan(camera.fov * Math.PI / 360)); U.uScale.value = Math.sqrt(s.w * s.h / (1280 * 720));
        U.uFocus.value = lerp(camP.distanceTo(tube.position), camP.distanceTo(stack), e1); U.uCoc.value = lerp(4, 9, e1); U.uDim.value = dim; U.uTrail.value = lerp(1.7, 0.8, G); U.uShutter.value = lerp(0.3, 0.16, G);
        const hu = haze.u; hu.uT.value = t; hu.uG.value = G; hu.uDim.value = lerp(1, 0.5, e1); hu.uSwirl.value = 0.5 + 4.2 * G; hu.uCyc.value = t / 5.5; hu.uAxial.value = t * 0.8; hu.uBend.value = bend;

        // the lamp comes up, the swarm's own light falls on whatever is near it
        const on = ss(0.35, 1, e1); set.visible = sheets.visible = p1 > 0; stripe.material.color.setRGB(2.2 * on, 0.16 * on, 0.03 * on);
        lamp.intensity = 300 * on; BU.uSpot.value = on; swarmLight.intensity = 9 * G * lerp(1, 0.6, e1); swarmLight.position.copy(peel);

        // sheets: each one rides the wall of the tube for a moment, lets go along the tangent, and comes in over the plinth from its own side
        const glow = glowAttr.array;
        for (let i = 0; i < PAGES; i++) {
          const h = SH[i], u = clamp((p1 - h.l) / FLY, 0, 1);
          if (u <= 0) { m4.makeScale(0, 0, 0); sheets.setMatrixAt(i, m4); glow[i] = 0; continue; }
          E.set(stack.x + h.dx, stack.y + (i + 0.5) * GAP, stack.z + h.dz); q1.setFromAxisAngle(UP, L.yaw + h.yaw);
          if (u >= 1) { m4.compose(E, q1, ONE); sheets.setMatrixAt(i, m4); glow[i] = 0; continue; }
          // in the air it is still light: a thin blade flying nose first, like the streaks it came from.
          // Just above the plinth it turns flat, opens to its full width and lands.
          const phi = h.ph + 2.6 * (u - 0.25), yl = L.yP + h.ys + 0.5 * u, off = axisOffJS(yl, t, bend), rS = R0 * bulgeJS(yl, t) * 1.05, c = Math.cos(phi), sn = Math.sin(phi);
          S.set(rS * c + off[0], yl, rS * sn + off[1]).applyMatrix4(tube.matrixWorld);
          nrm.copy(Xl).multiplyScalar(c).addScaledVector(Zl, sn); tan.copy(Xl).multiplyScalar(-sn).addScaledVector(Zl, c);
          C1.copy(S).addScaledVector(tan, 1.3).addScaledVector(nrm, 0.7);
          C2.set(E.x + Math.cos(h.az) * 1.1, E.y + 0.8 + 0.4 * h.r, E.z + Math.sin(h.az) * 1.1);
          const e = lerp(u, 1 - (1 - u) * (1 - u), ss(0.8, 1, u) * 0.5), k = 1 - e;   // steady in the air, a soft last hand's width
          pos.set(0, 0, 0).addScaledVector(S, k * k * k).addScaledVector(C1, 3 * k * k * e).addScaledVector(C2, 3 * k * e * e).addScaledVector(E, e * e * e);
          vel.set(0, 0, 0).addScaledVector(S, -k * k).addScaledVector(C1, k * k - 2 * k * e).addScaledVector(C2, 2 * k * e - e * e).addScaledVector(E, e * e).normalize();
          tmp.copy(camP).sub(pos); bx.crossVectors(tmp, vel).normalize(); nrm.crossVectors(vel, bx); basis.makeBasis(bx, nrm, vel); q0.setFromRotationMatrix(basis);
          qf.setFromAxisAngle(AZ, 0.95 * Math.sin(TAU * (0.5 + 0.5 * h.r2) * u + h.fp)); q0.multiply(qf);   // it rocks about its own length, never quite edge on to the lens
          const open = ss(0.74, 0.97, u); q.copy(q0).slerp(q1, ss(0.7, 0.97, u));
          sc.set(lerp(0.06 + 0.07 * h.r, 1, open), 1, lerp(0.26 + 0.14 * h.r2, 1, open) * ss(0, 0.08, u)); m4.compose(pos, q, sc); sheets.setMatrixAt(i, m4); glow[i] = 2.3 * (1 - ss(0.62, 0.9, u));
        }
        sheets.instanceMatrix.needsUpdate = true; glowAttr.needsUpdate = true;

        // sound: water and a low hum that rises with the spin; a sheet of paper now and then
        let landed = 0; for (let i = 0; i < PAGES; i++) if (p1 >= SH[i].l + FLY - 1e-6) landed++;
        const tight = G > 0.8;
        if (!first) {
          if (Math.floor(landed / 9) > Math.floor(landedSeen / 9)) ctx.audio.sfx('paper', { gain: 0.3, rate: 0.9 + 0.3 * SH[Math.min(landed, PAGES - 1)].r, pan: s.portrait ? 0 : 0.4 });
          if (tight && !wasTight) ctx.audio.sfx('shimmer', { gain: 0.35 });
        }
        landedSeen = landed; wasTight = tight; first = false;
        ctx.audio.set({ water: 0.4 * dim + 0.1, wind: 0.22 * (1 - G), hum: (0.08 + 0.34 * G) * dim });
      },
      render(target) {
        haze.render(hazeRT);
        renderer.setRenderTarget(target); renderer.render(scene, camera);
      },
    };
  },
};
