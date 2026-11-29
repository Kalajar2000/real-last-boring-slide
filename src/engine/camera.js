// The camera operator. Scenes place their own camera; this adds what a person behind it would: a slow continuous move in every beat
// (push, arc, crane, a different one each beat), a little handheld life, and it tells the finishing pass where to hold focus.
// It never fights the scene: the scene's own camera is restored before each update, then moved again after it.
import * as THREE from 'three';
import { clamp, damp } from './kit.js';

// arc, crane: degrees. push: fraction of the distance to the subject. hand: handheld amount. dof: 0 off .. 1 strong.
// pivot: distance to the subject along the view (auto when missing). focus: where the subject sits on screen [x, y] landscape, focusP portrait (uv, y up).
export const CAMS = {
  default:   { arc: 2.2, crane: 0.8, push: 0.045, hand: 1, dof: 0 },
  court:     { arc: 2.8, crane: 0.9, push: 0.06, hand: 1, dof: 0.5, focus: [0.66, 0.5], focusP: [0.5, 0.68], beats: { 1: { dof: 0.45, focus: [0.47, 0.66], focusP: [0.4, 0.67] } } },   // beat 1 holds focus on the rod
  lattice:   { arc: 2.4, crane: 1.0, push: 0.08, hand: 1.2, dof: 0 },
  panel:     { arc: 1.1, crane: 0.4, push: 0.02, hand: 0.6, dof: 0 },
  wall:      { arc: 0.9, crane: 0.3, push: 0.0, hand: 0.5, dof: 0 },
  plant:     { arc: 3.0, crane: 0.7, push: 0.07, hand: 0.5, dof: 0 },   // a wide aerial stays in deep focus
  flow:      { arc: 3.2, crane: 1.0, push: 0.06, hand: 1, dof: 0 },
  threshold: { arc: 1.6, crane: 0.5, push: 0.0, hand: 0.8, dof: 0, pivot: 26 },
  corridor:  { arc: 0.9, crane: 0.3, push: 0.0, hand: 1.4, dof: 0, pivot: 14 },
  stop:      { arc: 3.0, crane: 1.0, push: 0.07, hand: 1, dof: 0.5, focus: [0.565, 0.5], focusP: [0.5, 0.67], beats: { 1: { dof: 0.3 }, 2: { dof: 0 } } },   // the tile count must stay crisp
  fizzle:    { arc: 2.2, crane: 0.8, push: 0.05, hand: 0.9, dof: 0 },
};
// one kind of move per beat, cycling: arc direction, crane direction, push in or ease out
const SHOTS = [{ a: 1, c: 0.5, p: 1 }, { a: -1, c: -0.3, p: 0.7 }, { a: 0.55, c: 1, p: -0.6 }, { a: -0.75, c: 0.2, p: 1 }, { a: 1, c: -0.6, p: 0.4 }];
const DEG = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0);
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), piv = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
export const camCfg = (id, beat) => { const c = { ...CAMS.default, ...(CAMS[id] || {}) }; return beat != null && c.beats && c.beats[beat] ? { ...c, ...c.beats[beat] } : c; };

// before the scene updates: give it back the camera exactly as it left it
export function restoreRig(it) { const r = it.rig, c = it.obj.camera; if (r && r.saved && c) { c.position.copy(r.pos); c.quaternion.copy(r.quat); } }
export function resetRig(it) { if (it.rig) { it.rig.yaw = it.rig.pitch = it.rig.dolly = 0; it.rig.saved = false; it.rig.fresh = true; } }
// after the scene updates: remember its camera, then operate it
export function applyRig(it, index, dt, amount = 1) {
  const c = it.obj.camera; if (!c || !c.isPerspectiveCamera) return;
  const r = it.rig || (it.rig = { yaw: 0, pitch: 0, dolly: 0, saved: false, fresh: true, pos: new THREE.Vector3(), quat: new THREE.Quaternion() });
  r.pos.copy(c.position); r.quat.copy(c.quaternion); r.saved = true;
  const s = it.s, cfg = camCfg(it.def.id), shot = SHOTS[(index * 2 + s.beat) % SHOTS.length];
  const m = 1 - Math.exp(-s.bt / 8);                       // the move starts with the beat and never quite stops
  const k = r.fresh ? 1 : damp(1.4, dt); r.fresh = false;  // re-frame over a second or so when the beat changes
  r.yaw += (cfg.arc * shot.a * (m - 0.3) - r.yaw) * k; r.pitch += (cfg.crane * shot.c * (m - 0.3) - r.pitch) * k; r.dolly += (cfg.push * shot.p * m - r.dolly) * k;
  const t = s.t, h = cfg.hand * amount, n = index * 1.7;
  const yaw = (r.yaw * amount + h * 0.1 * (Math.sin(t * 0.53 + n) + 0.6 * Math.sin(t * 1.31 + 2 * n))) * DEG;
  const pitch = (r.pitch * amount + h * 0.08 * (Math.sin(t * 0.47 + 1.7 + n) + 0.5 * Math.sin(t * 1.13 + n))) * DEG;
  const roll = h * 0.06 * Math.sin(t * 0.39 + 0.5 + n) * DEG;
  c.getWorldDirection(fwd);
  let D = cfg.pivot; if (!D) { const d0 = -c.position.dot(fwd); D = clamp(d0 > 0.5 ? d0 : c.position.length() * 0.8, c.near * 6, c.far * 0.25); }
  piv.copy(c.position).addScaledVector(fwd, D); right.set(1, 0, 0).applyQuaternion(c.quaternion);
  q.setFromAxisAngle(UP, yaw); q2.setFromAxisAngle(right, pitch); q.multiply(q2);
  c.position.sub(piv).applyQuaternion(q).add(piv); c.quaternion.premultiply(q);
  c.getWorldDirection(fwd); c.position.addScaledVector(fwd, D * r.dolly * amount); c.rotateZ(roll); c.updateMatrixWorld(true);
}
