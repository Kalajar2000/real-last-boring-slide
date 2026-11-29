// probe: a throwaway scene that exercises the engine. Built-in materials, lights, instancing, a bright emitter for bloom.
import * as THREE from 'three';
import { frame, ease } from '../engine/kit.js';

export default {
  id: 'probe', title: 'Probe', enterWith: 'fade',
  beats: [
    { kicker: 'Probe · beat one', head: 'Built-in materials and lights work.', body: 'A ring of instanced boxes around a bright core.', chip: { tag: 'm', why: 'Engine test scene, not part of the talk.', links: [] }, dur: 2, hold: 3 },
    { kicker: 'Probe · beat two', big: '42', head: 'Second beat spins the ring up.', body: 'Progress p[1] drives it.', chip: null, dur: 3, hold: 3 },
  ],
  create(ctx) {
    const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x050403, 0.03);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    const N = 240, ring = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.7, metalness: 0.1 }), N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    scene.add(ring);
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 1.1, 0.3) })); scene.add(core);   // values above 1 feed the bloom
    const light = new THREE.PointLight(0xff4b1f, 60, 30, 2); scene.add(light); scene.add(new THREE.HemisphereLight(0x8fa3c4, 0x0c0906, 0.5));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x14110e, roughness: 0.9 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -3; scene.add(floor);
    let spin = 0;
    return {
      scene, camera,
      enter() { spin = 0; },
      update(s, dt) {
        spin += dt * (0.2 + 2.2 * ease.inOut(s.p[1]));
        for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2 * 3 + spin, r = 3 + (i % 8) * 0.45, y = Math.sin(i * 0.7 + s.t) * 1.2;
          v.set(Math.cos(a) * r, y, Math.sin(a) * r); e.set(a, a * 2, 0); q.setFromEuler(e); m.compose(v, q, one); ring.setMatrixAt(i, m); }
        ring.instanceMatrix.needsUpdate = true;
        core.scale.setScalar(0.6 + 0.4 * ease.outCubic(s.p[0]));
        camera.position.set(Math.sin(s.t * 0.2) * 14, 4, Math.cos(s.t * 0.2) * 14); camera.lookAt(0, 0, 0); frame(camera, s);
        s.hud = `probe\n<b>t ${s.t.toFixed(1)} s</b>  ·  p0 ${s.p[0].toFixed(2)}  p1 ${s.p[1].toFixed(2)}`;
      },
    };
  },
};
