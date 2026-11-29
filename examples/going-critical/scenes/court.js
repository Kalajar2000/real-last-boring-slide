// court: Chicago, 2 December 1942. The squash court, the pile, one rod, one counter.
// b0 the room · b1 the rod comes out in five pulls · b2 the count runs away, drawn as light · b3 rod in, the light dies.
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, lerp, clamp, ease } from '../engine/kit.js';
import { K, SUN, CORE, SUNC, LAMPC } from './court/shared.js';
import { buildPile } from './court/pile.js';
import { buildRoom } from './court/room.js';
import { buildDust, buildVolume } from './court/atmos.js';

const TIMING = [{ delay: 0.3, dur: 6, hold: 4 }, { dur: 9.5, hold: 2.5 }, { dur: 8.5, hold: 3.5 }, { dur: 6, hold: 5 }];
const PULL_AT = [1.9, 3.4, 4.9, 6.4, 7.9], PULL_LEN = 0.42;       // seconds into beat 1
const RATES = [1.3, 3, 6, 10, 17, 28];                            // clicks per second before the first pull and after each one
const FLASH_AT = 0.78;                                            // progress of beat 2 where the light floods the room
const HUD = ['counter\n<b>about one click a second</b>', 'counter\n<b>faster after each pull, then level</b>', '3:25 pm\n<i>what the counter hears, drawn as light</i>', '3:53 pm\n<b>rod in</b>'];

// camera marks: [position, look-at, fov, shift right, shift up]; landscape and portrait
const CAM = {
  land: {
    a0: [[0.4, 1.7, 18.8], [0.6, 3.2, 0], 38, 0.19, 0.07], a1: [[1.1, 1.9, 16.0], [0.6, 3.2, 0], 38, 0.19, 0.07],
    b: [[5.3, 2.2, 2.75], [4.25, 1.97, 1.1], 34, 0.14, 0.2],           // b is given in the pile's own frame
    c: [[2.8, 1.55, 14.6], [0.3, 3.0, 0], 38, 0.19, 0.07],
    d: [[0.0, 2.7, 16.6], [0.4, 2.9, 0], 38, 0.19, 0.07],
  },
  port: {
    a0: [[0.2, 2.1, 19.4], [0, 3.5, 0], 38, 0, 0.19], a1: [[0.7, 2.3, 17.6], [0, 3.5, 0], 38, 0, 0.19],
    b: [[5.2, 2.3, 3.6], [3.98, 1.96, 1.1], 34, 0, 0.2],
    c: [[1.9, 1.8, 18.2], [0, 3.4, 0], 38, 0, 0.19],
    d: [[0.0, 2.7, 18.6], [0, 3.4, 0], 38, 0, 0.19],
  },
};

export default {
  id: 'court', title: 'Chicago, 1942', enterWith: 'fade',
  grade: { exposure: 1.12, bloom: 0.72, threshold: 0.95, halation: 0.3, ca: 0.0011, contrast: 1.08, sat: 0.97, vignette: 0.5, grain: 0.05, lift: [0, 0.002, 0.007], gain: [0.96, 1, 1.06] },
  beats: CONTENT.court.map((c, i) => ({ ...c, ...TIMING[i] })),
  create(ctx) {
    const mobile = !!ctx.mobile;
    ctx.renderer.shadowMap.type = THREE.PCFShadowMap;      // what this three.js build falls back to anyway; avoids a console warning
    const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x05070b, 0.016); scene.background = new THREE.Color(0x020304);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.25, 90);

    const U = {
      uT: { value: 0 }, uHeat: { value: 0 }, uCore: { value: CORE.clone() }, uSun: { value: SUN.clone() },
      uSunC: { value: new THREE.Vector3(SUNC.r, SUNC.g, SUNC.b) }, uLampC: { value: new THREE.Vector3(LAMPC.r, LAMPC.g, LAMPC.b) },
      uLampPos: { value: new THREE.Vector3() }, uLampDir: { value: new THREE.Vector3() }, uLamp: { value: 1 }, uBalc: { value: new THREE.Vector3(4.6, K.BALC + 2.1, K.ZB - 1.6) },
      uShaft: { value: 0.02 }, uHot: { value: 0 }, uPx: { value: 500 }, uFocus: { value: 14 }, uRise: { value: 0 },
    };

    const pile = buildPile(U), room = buildRoom(U), turned = new THREE.Group();
    turned.rotation.y = K.ROT; turned.add(pile.group, room.props); scene.add(room.group, turned); turned.updateMatrixWorld(true);
    const toRoom = (a) => new THREE.Vector3(a[0], a[1], a[2]).applyMatrix4(turned.matrixWorld);
    for (const C of [CAM.land, CAM.port]) if (!C.b.done) { C.b[0] = toRoom(C.b[0]).toArray(); C.b[1] = toRoom(C.b[1]).toArray(); C.b.done = true; }
    const lampW = room.lampPos.clone().applyMatrix4(turned.matrixWorld), aimW = room.lampAim.clone().applyMatrix4(turned.matrixWorld);
    U.uLampPos.value.copy(lampW); U.uLampDir.value.copy(aimW).sub(lampW).normalize();
    const dust = buildDust(U, mobile ? 7000 : 14000); scene.add(dust);
    const volume = buildVolume(ctx, U); volume.vol.u.uSteps.value = mobile ? 16 : 28;

    /* ---------- lights ---------- */
    const sun = new THREE.DirectionalLight(SUNC, 11);
    const mid = new THREE.Vector3((K.XL + K.XR) / 2, K.H / 2, (K.ZG + K.ZF) / 2);
    sun.position.copy(mid).addScaledVector(SUN, -45); sun.target.position.copy(mid); scene.add(sun, sun.target);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5;
    { // fit the shadow camera to the room
      sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); const cam = sun.shadow.camera; cam.position.copy(sun.position); cam.lookAt(mid); cam.updateMatrixWorld();
      const inv = cam.matrixWorld.clone().invert(), v = new THREE.Vector3(), b = new THREE.Box3();
      for (const x of [K.XL - 0.6, K.XR + 0.6]) for (const y of [0, K.H + 0.5]) for (const z of [K.ZG - 0.6, K.ZF + 0.6]) b.expandByPoint(v.set(x, y, z).applyMatrix4(inv));
      cam.left = b.min.x; cam.right = b.max.x; cam.bottom = b.min.y; cam.top = b.max.y; cam.near = Math.max(0.5, -b.max.z - 1); cam.far = -b.min.z + 1; cam.updateProjectionMatrix();
    }
    const hemi = new THREE.HemisphereLight(0x8fa9cf, 0x101214, 0.5); scene.add(hemi);
    const bounce = new THREE.PointLight(0x7f9fd2, 14, 16, 2); bounce.position.set(1.2, 0.3, 6.4); scene.add(bounce);   // daylight coming back up off the floor
    const lamp = new THREE.SpotLight(LAMPC, 70, 16, 0.44, 0.8, 2); lamp.position.copy(lampW); lamp.target.position.copy(aimW); scene.add(lamp, lamp.target);
    lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.0008; lamp.shadow.normalBias = 0.02; lamp.shadow.radius = 3; lamp.shadow.camera.near = 0.3; lamp.shadow.camera.far = 16;
    const wash = new THREE.PointLight(0x86a2cf, 26, 22, 2); wash.position.set(-3.2, 4.6, -5.6); scene.add(wash);       // daylight lying on the back wall, so the pile stands dark against it
    const spill = new THREE.PointLight(0x9fbcea, 9, 12, 2); spill.position.set(K.XL + 2.4, 7.6, 2.5); scene.add(spill);   // glow round the window
    const balc = new THREE.PointLight(LAMPC, 5, 9, 2); balc.position.copy(U.uBalc.value); scene.add(balc);
    const hot = new THREE.PointLight(new THREE.Color(1, 0.1, 0.018), 0, 0, 2); hot.position.copy(CORE); scene.add(hot);
    sun.shadow.autoUpdate = false; lamp.shadow.autoUpdate = false;

    /* ---------- state that is integrated over time (reset in enter) ---------- */
    let phase = 0, clickAge = 9, clickN = 0, lastPull = -1, lastRod = -9, boomed = true, rise = 0, lastBeat = -1, needleA = 0.6;
    const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    const P = new THREE.Vector3(), T = new THREE.Vector3(), P2 = new THREE.Vector3(), T2 = new THREE.Vector3();
    const mix = (out, a, b, w) => out.set(lerp(a[0], b[0], w), lerp(a[1], b[1], w), lerp(a[2], b[2], w));
    let flashOwn = 0;
    const rodDir = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), K.ROT);

    return {
      scene, camera,
      resize(w, h) { volume.resize(w, h); },
      enter(s) { phase = 0; clickAge = 9; clickN = 0; lastPull = -1; lastRod = -9; boomed = s.p[2] >= FLASH_AT; rise = 0; lastBeat = -1; needleA = 0.6; sun.shadow.needsUpdate = true; lamp.shadow.needsUpdate = true; },
      update(s, dt) {
        const [p0, p1, p2, p3] = s.p, t1 = p1 * TIMING[1].dur, t2 = p2 * TIMING[2].dur, t3 = p3 * TIMING[3].dur;
        U.uT.value = s.t;

        /* ----- the rod and the counter ----- */
        let pulls = 0, started = 0, rate = RATES[0];
        for (let k = 0; k < 5; k++) { const x = (t1 - PULL_AT[k]) / PULL_LEN; if (x > 0) { started = k + 1; pulls += ease.outCubic(clamp(x)); rate = lerp(RATES[k], RATES[k + 1], 1 - Math.exp(-(t1 - PULL_AT[k]) / 0.4)); } }
        const rodIn = ease.inOut(clamp(t3 / 1.5));
        const rodOut = pulls * 6 * K.ROD.inch * (1 - rodIn);
        room.rod.position.x = room.rodStart + rodOut;
        if (Math.abs(rodOut - lastRod) > 1e-4) { lastRod = rodOut; lamp.shadow.needsUpdate = true; }
        // neutron intensity: level after each pull, then it stops levelling off
        const up = (Math.exp(2.7 * p2) - 1) / (Math.exp(2.7) - 1);
        const fall = Math.exp(-Math.max(t3 - 0.4, 0) * 0.62) * (1 - ss(0.72, 1, p3));
        const heat = clamp(up * fall), breathe = 1 + 0.035 * Math.sin(s.t * 2.3) * ss(0.6, 1, p2);
        U.uHeat.value = heat * breathe;
        rate = rate * Math.exp(5 * p2) * (0.012 + 0.988 * fall) + 0.35 * p3;
        // the light it throws into the room
        hot.intensity = 26 * Math.pow(heat, 1.6) * breathe; U.uHot.value = 150 * Math.pow(heat, 1.6) * breathe;
        rise += dt * heat * 0.25; U.uRise.value = rise;
        U.uLamp.value = 1;

        // neon lamp on the counter: one flash per click
        phase += rate * dt; clickAge += dt;
        if (phase >= 1) { phase -= Math.floor(phase); clickN++; phase -= hash(clickN) * 0.6; clickAge = 0; }
        const glowOn = Math.max(Math.exp(-clickAge * 16), clamp((rate - 14) / 40));
        room.neonMat.color.setRGB(0.05 + 9 * glowOn, 0.004 + 0.7 * glowOn, 0.001 + 0.12 * glowOn);
        needleA += ((0.62 - 1.24 * clamp(Math.log(rate / 1.3 + 1e-3) / Math.log(60))) - needleA) * (1 - Math.exp(-6 * dt)); room.needle.rotation.z = needleA + 0.02 * Math.exp(-clickAge * 20);

        /* ----- sound ----- */
        ctx.audio.set({ geiger: Math.min(rate, 240), room: 0.35, hum: 0.05 + 0.55 * heat, roar: clamp((rate - 45) / 260) * 0.9 * (0.3 + 0.7 * fall) });
        if (lastPull < 0) lastPull = started;
        if (started > lastPull && s.beat === 1) { ctx.audio.sfx('thunk', { gain: 0.8, pan: 0.3 }); ctx.audio.sfx('creak', { gain: 0.5, pan: 0.3, delay: 0.05 }); }
        lastPull = started;
        if (p2 >= FLASH_AT && !boomed && s.beat === 2) { boomed = true; ctx.audio.sfx('boom', { gain: 1 }); ctx.audio.sfx('sub', { gain: 0.7, delay: 0.1 }); if (!ctx.headless) ctx.flash(0.32); }
        if (p2 < FLASH_AT - 0.05) boomed = false;
        if (lastBeat >= 0 && s.beat === 3 && lastBeat !== 3) ctx.audio.sfx('thunk', { gain: 0.9, pan: 0.3 });
        lastBeat = s.beat;
        // in the test rig the engine's flash never decays, so draw the same flash here from the beat clock
        const since = (p2 - FLASH_AT) * TIMING[2].dur + (p2 >= 1 ? Math.max(0, s.bt - TIMING[2].dur) : 0);
        flashOwn = ctx.headless && s.beat === 2 && p2 >= FLASH_AT ? 0.32 * Math.exp(-since * 3.4) : 0;

        /* ----- camera ----- */
        const C = s.portrait ? CAM.port : CAM.land;
        const push = ease.outCubic(p0) * 0.82 + 0.18 * (1 - Math.exp(-s.t * 0.05));
        mix(P, C.a0[0], C.a1[0], push); mix(T, C.a0[1], C.a1[1], push);
        let fov = C.a0[2], sx = C.a0[3], sy = C.a0[4];
        const w1 = ease.inOut(clamp(t1 / 2.1)), w2 = ease.inOut(clamp((t2 - 0.9) / 3.4)), w3 = ease.inOut(clamp(t3 / 4.5));
        const blend = (m, w) => { if (w <= 0) return; P2.set(m[0][0], m[0][1], m[0][2]); T2.set(m[1][0], m[1][1], m[1][2]); P.lerp(P2, w); T.lerp(T2, w); fov = lerp(fov, m[2], w); sx = lerp(sx, m[3], w); sy = lerp(sy, m[4], w); };
        blend(C.b, w1);
        // on the rod: follow the marks a little as they come out
        P.addScaledVector(rodDir, rodOut * 0.35 * w1 * (1 - w2)); T.addScaledVector(rodDir, rodOut * 0.5 * w1 * (1 - w2));
        blend(C.c, w2); blend(C.d, w3);
        P.x += 0.1 * Math.sin(s.t * 0.13) * (1 - 0.7 * w1 * (1 - w2)); P.y += 0.04 * Math.sin(s.t * 0.17 + 1);
        P.z += 0.5 * ss(0.5, 1, p2) * (1 - w3);      // ease back as the room fills with light
        camera.position.copy(P); camera.lookAt(T);
        frame(camera, s, { fov, x: sx, y: sy, px: sx, py: sy });
        U.uPx.value = s.h / (2 * Math.tan(camera.fov * Math.PI / 360)); U.uFocus.value = P.distanceTo(T);

        s.hud = HUD[s.beat];
      },
      render(target) {
        const r = ctx.renderer;
        r.setRenderTarget(target); r.render(scene, camera);
        volume.render(target, scene, camera, [dust], flashOwn);
      },
    };
  },
};
