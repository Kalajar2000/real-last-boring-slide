// stop: back in the dark court. Three safety devices stand in three pools of light; then the floor beyond becomes 1,596 tiles, 97 of them fixed.
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, lerp, clamp, ease, PAL } from '../engine/kit.js';
import { mats } from './stop/mat.js';
import { rodDrive, axe, ropePost, bucket, plate } from './stop/props.js';
import { buildRoom } from './stop/room.js';
import { makeCookie, makeCone, makeDust, makeTiles, FIXED, TOTAL } from './stop/fx.js';

const TIMING = [{ delay: 1.0, dur: 4.6, hold: 4.5 }, { dur: 5.5, hold: 4.5 }, { dur: 8, hold: 4.5 }];
const ON = [0.04, 0.36, 0.68];                 // where in beat 0 each lamp is switched on
const PITCH = 0.2, GX0 = -4.2, GZ0 = -3.0;     // the grid: 42 tiles across, 38 deep, starting just behind the pools

// camera marks: start of beat 0, end of beat 0, beat 1, beat 2
const LAND = [
  { p: [3.7, 1.75, 9.0], t: [-0.5, 0.85, -0.3], fov: 28, x: 0.02, y: 0.17 },
  { p: [3.3, 1.85, 8.4], t: [-0.45, 0.85, -0.3], fov: 28, x: 0.02, y: 0.17 },
  { p: [1.6, 8.0, 33], t: [-1.2, 2.2, -7], fov: 23, x: 0.27, y: 0.0 },
  { p: [0, 21, 5.5], t: [0, 0, -4.4], fov: 35.5, x: 0.265, y: 0.07 },
];
const PORT = [
  { p: [6.9, 4.7, 8.4], t: [-0.2, 0.5, -0.1], fov: 30, x: 0, y: 0.2 },
  { p: [6.5, 4.8, 8.0], t: [-0.2, 0.5, -0.1], fov: 30, x: 0, y: 0.2 },
  { p: [2, 9, 34], t: [-1, 2.5, -7], fov: 26, x: 0, y: 0.2 },
  { p: [0, 28, 5.5], t: [0, 0, -4.4], fov: 30, x: 0, y: 0.245 },
];
const mixKey = (a, b, t) => ({ p: a.p.map((v, i) => lerp(v, b.p[i], t)), t: a.t.map((v, i) => lerp(v, b.t[i], t)), fov: lerp(a.fov, b.fov, t), x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

// a filament coming up: quick rise, a small overshoot, then steady
function lamp(p, at) { const x = (p - at) / 0.13; if (x <= 0) return 0; if (x >= 1) return 1; const r = 1 - Math.pow(1 - x, 3); return r * (1 + 0.3 * Math.sin(x * Math.PI) * (1 - x)); }
// the count: quick at first, the last few arrive slowly
const counted = (p) => FIXED * (1 - Math.pow(1 - clamp((p - 0.33) / 0.62), 1.7));

function studio(renderer) {
  const es = new THREE.Scene(); es.background = new THREE.Color(0.004, 0.005, 0.007);
  const add = (w, h, pos, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col[0], col[1], col[2]), side: THREE.DoubleSide })); m.position.set(pos[0], pos[1], pos[2]); m.lookAt(0, 0, 0); es.add(m); };
  add(5, 5, [0, 7, 1.8], [3.4, 3.2, 2.8]);            // the lamp overhead
  add(16, 0.55, [0, 2.1, -8], [1.5, 2.2, 3.4]);        // a cold strip low behind: rims, and the glint on the liquid
  add(1.1, 6, [-8, 3, 1.5], [1.7, 1.7, 1.7]);         // two tall strips either side
  add(1.1, 6, [8, 3, -1], [0.9, 1.15, 1.6]);
  add(10, 6, [0, 2.5, 9], [0.1, 0.1, 0.11]);          // weak fill from the viewer's side
  add(30, 30, [0, -1.2, 0], [0.05, 0.036, 0.024]);    // the floor
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(es, 0.02, 0.1, 50); pm.dispose(); return rt.texture;
}

export default {
  id: 'stop', title: 'Three ways to stop', enterWith: 'ember',
  grade: { bloom: 0.55, threshold: 0.95, halation: 0.2, vignette: 0.43, contrast: 1.08, grain: 0.045 },
  beats: CONTENT.stop.map((c, i) => ({ ...c, ...TIMING[i] })),
  create(ctx) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.2, 260);
    const FOG = new THREE.Color(0.0032, 0.0042, 0.0066), DEN = 0.0105;
    scene.fog = new THREE.FogExp2(FOG, DEN); scene.background = FOG.clone();
    const U = { uTime: { value: 0 } }, env = studio(ctx.renderer);

    /* ---- where things stand ---- */
    const C = [new THREE.Vector3(-2.35, 0, -1.25), new THREE.Vector3(0, 0, 0), new THREE.Vector3(2.25, 0, 1.3)], R = 1.15;
    const DIR = new THREE.Vector3(-0.27, 0.94, 0.22).normalize(), LEN = 6.3;        // from each pool up to its lamp
    const APEX = C.map(c => c.clone().addScaledVector(DIR, LEN));

    /* ---- light ---- */
    const key = new THREE.SpotLight(new THREE.Color(1, 0.95, 0.87), 8.5, 0, Math.atan(4.95 / 30), 0, 0);
    key.position.copy(DIR).multiplyScalar(30); key.target.position.set(0, 0, 0); key.castShadow = true;
    const SM = ctx.mobile ? 1024 : 2048; key.shadow.mapSize.set(SM, SM); key.shadow.focus = 1.07; key.shadow.camera.near = 14; key.shadow.camera.far = 34;      // focus > 1: the cookie's square must fully contain the cone, or its rim leaks raw light
    key.shadow.bias = -0.0005; key.shadow.normalBias = 0.01; key.shadow.radius = ctx.mobile ? 2.5 : 4.5;
    scene.add(key, key.target); key.updateMatrixWorld(true); key.target.updateMatrixWorld(true); key.shadow.camera.updateProjectionMatrix(); key.shadow.updateMatrices(key);
    const cookie = makeCookie(ctx, key.shadow.matrix.clone().invert(), C, R); key.map = cookie.texture;
    const win = new THREE.DirectionalLight(new THREE.Color(0.5, 0.68, 1), 0.34); win.position.set(9, 4.2, -40); scene.add(win);       // cold daylight, low, from the far end
    scene.add(new THREE.HemisphereLight(new THREE.Color(0.35, 0.45, 0.7), new THREE.Color(0.05, 0.04, 0.03), 0.06));
    const bounce = C.map(c => { const l = new THREE.PointLight(new THREE.Color(1, 0.78, 0.56), 0, 4.5, 2); l.position.set(c.x, -0.9, c.z + 0.3); scene.add(l); return l; });   // light coming back up off the boards
    const pileLight = new THREE.SpotLight(new THREE.Color(0.5, 0.62, 0.95), 2.1, 0, 0.44, 1, 0); pileLight.position.set(-17, 12, -1); pileLight.target.position.set(-3.2, 3, -16); scene.add(pileLight, pileLight.target);   // a patch of cold window light on the pile
    const glow = [[0.6, 2.6, -5.4], [-1.6, 3, -9.6]].map(p => { const l = new THREE.PointLight(new THREE.Color(1, 0.16, 0.035), 0, 18, 2); l.position.set(p[0], p[1], p[2]); scene.add(l); return l; });

    /* ---- room ---- */
    const postAt = new THREE.Vector3(0.14, 0, -0.04), sheave = postAt.clone().add(new THREE.Vector3(5.7, 12.4, 1.2));
    const room = buildRoom(scene, { pileX: -3.2, pileZ: -16.6, wallZ: -25, fog: FOG, fogDensity: DEN, sheave, dir: DIR, apex: APEX, U });

    /* ---- the three exhibits ---- */
    const sets = [mats(env, U), mats(env, U), mats(env, U)];
    const drive = rodDrive(sets[0]); drive.group.position.copy(C[0]).add(new THREE.Vector3(0.14, 0, 0.05)); drive.group.rotation.y = 0.2; scene.add(drive.group);
    const rp = ropePost(sets[1], { top: sheave.clone().sub(postAt) }); rp.group.position.copy(C[1]).add(postAt); scene.add(rp.group);
    const ax = axe(sets[1]), lean = 0.42, yaw = 0.25, ah = new THREE.Group(); ah.position.copy(C[1]).add(postAt); ah.rotation.y = yaw; scene.add(ah);
    ax.rotation.order = 'ZYX'; ax.rotation.set(0, Math.PI, -lean); ax.scale.setScalar(1.08); ax.position.set(-0.385, -0.004, 0.02); ah.add(ax);
    const pails = new THREE.Group(); pails.position.copy(C[2]); pails.rotation.y = 0.3; scene.add(pails);
    const b1 = bucket(sets[2], { fold: 1.37, fill: 0.287 }); b1.position.set(-0.19, 0, 0.12); b1.rotation.y = 0.5; pails.add(b1);
    const b2 = bucket(sets[2], { fold: -1.37, fill: 0.28 }); b2.position.set(0.2, 0, -0.16); b2.rotation.y = -0.5; pails.add(b2);
    const plates = ['01', '02', '03'].map((n, i) => { const pl = plate(ctx.text([{ text: n, font: 'mono', size: 120, weight: 500, color: PAL.bone }], { pad: 10 }), sets[i]);
      pl.group.position.copy(C[i]).add(new THREE.Vector3(0.42, 0, 0.84)); pl.group.rotation.y = 0.35; scene.add(pl.group); return pl; });

    /* ---- air ---- */
    const cones = APEX.map(a => { const c = makeCone(a, DIR, LEN, R, ctx.mobile); scene.add(c.mesh); return c; });
    const dust = makeDust(APEX, DIR, LEN, R, ctx.mobile); scene.add(dust.points);
    const tiles = makeTiles({ x0: GX0, z0: GZ0, pitch: PITCH }); scene.add(tiles.mesh);

    const L = [0, 0, 0], was = [false, false, false], pos = new THREE.Vector3(), tgt = new THREE.Vector3(); let lastN = 0, gridOn = false, pulled = false, cookieSig = -1;
    const sync = (s) => { for (let i = 0; i < 3; i++) was[i] = s.p[0] > ON[i]; lastN = Math.min(FIXED, Math.ceil(counted(s.p[2]))); gridOn = s.p[2] > 0.01; pulled = s.p[1] > 0.02; };

    return {
      scene, camera,
      enter(s) { sync(s); cookieSig = -1; },
      update(s, dt) {
        const t = s.t, p0 = s.p[0], e1 = ease.inOut(s.p[1]), e2 = ease.inOut(clamp(s.p[2] / 0.55));   // the camera is over the floor before most of the count
        U.uTime.value = t;

        /* lamps, one after another */
        for (let i = 0; i < 3; i++) {
          L[i] = lamp(p0, ON[i]); const warm = 1 - ss(0.3, 1, L[i]);            // the filament starts orange and whitens
          cookie.col[i].set(L[i], L[i] * (1 - 0.45 * warm), L[i] * (1 - 0.75 * warm));
          for (const m of sets[i].all) m.envMapIntensity = m.userData.env * L[i];
          bounce[i].intensity = 0.95 * L[i];
          cones[i].u.uLevel.value = L[i] * (1 - 0.85 * e2); cones[i].u.uT.value = t;
          room.lampMats[i].color.setRGB(26 * L[i], 24 * L[i] * (1 - 0.3 * warm), 20 * L[i] * (1 - 0.6 * warm));
          plates[i].mat.color.setScalar(0.03 + 0.8 * Math.min(1, L[i]));
          const on = p0 > ON[i]; if (on && !was[i]) ctx.audio.sfx('switch', { gain: 0.8, pan: [-0.5, 0, 0.5][i] }); was[i] = on;
        }
        const sig = L[0] + L[1] * 7 + L[2] * 49; if (sig !== cookieSig) { cookie.render(); cookieSig = sig; }      // the pools only need redrawing while a lamp is changing
        dust.u.uLv.value.set(L[0], L[1], L[2]); dust.u.uT.value = t;

        /* the automatic rod keeps trimming itself: a few centimetres in, a few out */
        const dx = 0.034 * Math.sin(t * 0.8) * ss(0, 2, t) + 0.012 * Math.sin(t * 2.1 + 1);
        drive.rod.position.x = drive.rodX + dx; drive.wheel.rotation.z = -dx / drive.drumR; drive.pulley.rotation.z = -dx / drive.drumR * drive.ratio;
        drive.lampMat.color.setRGB(7 + 2 * Math.sin(t * 2.2), 0.5, 0.09);

        /* the grid */
        const fade = ss(0, 0.26, s.p[2]), c = counted(s.p[2]), N = Math.min(FIXED, Math.ceil(c - 1e-6));
        tiles.mesh.visible = fade > 0; tiles.u.uFade.value = fade; tiles.u.uCount.value = c; tiles.u.uT.value = t;
        glow.forEach((g, i) => { g.intensity = fade * (i === 1 ? 17 : 13) * (0.93 + 0.07 * Math.sin(t * 0.7 + i * 2)); });
        room.wall.material.uniforms.uWash.value = 1 + 1.6 * e1;
        if (s.beat >= 2 || s.p[2] > 0) s.hud = `fixed\n<b>${N} of ${TOTAL.toLocaleString('en-US')}</b>`;
        if (N > lastN && (N % 4 === 0 || N === FIXED)) ctx.audio.sfx(N === FIXED ? 'ping' : 'tick', { gain: N === FIXED ? 0.5 : 0.35, rate: 0.9 + 0.3 * (N / FIXED), pan: 0.3 }); lastN = N;
        const g2 = s.p[2] > 0.01; if (g2 && !gridOn) ctx.audio.sfx('shimmer', { gain: 0.4 }); gridOn = g2;
        const pl = s.p[1] > 0.02; if (pl && !pulled) ctx.audio.sfx('creak', { gain: 0.35 }); pulled = pl;
        ctx.audio.set({ room: 0.5, hum: 0.05 + 0.07 * (L[0] + L[1] + L[2]) + 0.12 * fade, machine: 0.07 * (1 - e1), wind: 0.12 * e1 });

        /* camera: close on the row, then back and up, then over the floor */
        const K = s.portrait ? PORT : LAND;
        let k = mixKey(K[0], K[1], 0.55 * ease.outCubic(p0) + 0.45 * (1 - Math.exp(-t / 14)));
        k = mixKey(k, K[2], e1); k.x = lerp(K[1].x, K[2].x, ease.outCubic(s.p[1])); k = mixKey(k, K[3], e2);     // the picture slides clear of the copy early in the pull-back
        const far = 1 + 2.2 * e1 - 2.6 * e2;
        pos.set(k.p[0] + Math.sin(t * 0.11) * 0.16 * far, k.p[1] + Math.sin(t * 0.16 + 1) * 0.05 * far, k.p[2] + Math.cos(t * 0.09) * 0.12 * far); tgt.set(k.t[0], k.t[1], k.t[2]);
        camera.position.copy(pos); camera.lookAt(tgt);
        const squeeze = s.portrait ? 1 : Math.max(1, 1.7 / s.aspect);                    // on a squarer landscape screen, widen so the row still fits
        frame(camera, s, { fov: 2 * Math.atan(Math.tan(k.fov * Math.PI / 360) * squeeze) * 180 / Math.PI, x: k.x, y: k.y, px: k.x, py: k.y });
        dust.u.uPx.value = s.h / (2 * Math.tan(camera.fov * Math.PI / 360));
      },
    };
  },
};
