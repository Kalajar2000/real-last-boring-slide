// The player. Owns the renderer, the two scene buffers, transitions, the finishing pass, timing, input and the test rig.
import * as THREE from 'three';
import * as kit from './kit.js';
import { clamp, target, pass, textTexture } from './kit.js';
import { makePost, GRADE, mixGrade } from './post.js';
import { makeAudio } from './audio.js';
import { makeUI } from './ui.js';
import { applyRig, restoreRig, resetRig, camCfg } from './camera.js';

const FADE = { dur: 0.8, create(ctx) { const f = ctx.pass('uniform sampler2D tA,tB; uniform float p; void main(){ gl_FragColor=mix(texture2D(tA,vUv),texture2D(tB,vUv),smoothstep(0.,1.,p)); }', { tA: null, tB: null, p: 0 });
  return { render({ A, B, p, out }) { f.u.tA.value = A.texture; f.u.tB.value = B.texture; f.u.p.value = p; f.render(out); } }; } };
const TIERS = [1, 0.84, 0.7, 0.58];

export async function boot({ scenes, transitions = {}, title = '' }) {
  if (title) { document.title = title; const sl = document.querySelector('#slate span'); if (sl) sl.textContent = title; }
  const qs = new URLSearchParams(location.search), headless = qs.has('headless');
  const CAMERA = qs.has('cam') ? qs.get('cam') !== '0' : !!window.GC_CAMERA;   // the camera cut: operator moves and depth of field
  const canvas = document.querySelector('#gl');
  const mobile = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const audio = makeAudio({ headless });
  let renderer;
  const nav = { next: () => advance(), back: () => back(), jump: (si, bi) => jump(si, bi), pointer: (type, x, y) => { const o = I[cur] && I[cur].obj; return !tr && o && o.pointer ? o.pointer(type, x, y, I[cur].s) : false; } };
  const ui = makeUI({ scenes, headless, audio, on: nav });
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: headless });
    if (!renderer.capabilities.isWebGL2) throw new Error('webgl2');
  } catch (e) {
    ui.showBeat(scenes[0].beats[0], true); ui.message('This device could not start the 3D stage. The talk still works as text: use the arrows.');
    let si = 0, bi = 0; const show = () => { ui.showBeat(scenes[si].beats[bi]); ui.setTick(si, bi); };
    nav.next = () => { if (bi < scenes[si].beats.length - 1) bi++; else if (si < scenes.length - 1) { si++; bi = 0; } show(); };
    nav.back = () => { if (bi > 0) bi--; else if (si > 0) { si--; bi = scenes[si].beats.length - 1; } show(); };
    nav.jump = (a, b) => { si = a; bi = b; show(); }; show(); window.ready = true; return null;
  }
  renderer.setClearColor(0x000000, 1); renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const post = makePost(renderer);
  const TR = { fade: FADE, ...transitions }, trInst = {};

  /* ---------- size ---------- */
  let W = 1, H = 1, RW = 2, RH = 2, aspect = 1, portrait = false, tier = 0, tA, tB, tC;
  const samples = (mobile || qs.has('nomsaa')) ? 0 : 4;
  function resize() {
    ui.letterbox();
    W = Math.max(1, canvas.clientWidth || innerWidth); H = Math.max(1, canvas.clientHeight || innerHeight); aspect = W / H; portrait = aspect < 0.8;
    let dpr = Math.min(window.devicePixelRatio || 1, 2); if (qs.get('px')) dpr = +qs.get('px');
    let pw = W * dpr, ph = H * dpr; const budget = mobile ? 1.45e6 : 3.1e6, k = Math.min(1, Math.sqrt(budget / (pw * ph))) * TIERS[tier];
    RW = Math.max(2, Math.round(pw * k)); RH = Math.max(2, Math.round(ph * k));
    renderer.setPixelRatio(1); renderer.setSize(RW, RH, false);
    [tA, tB, tC].forEach(t => t && t.dispose());
    const ms = samples && RW * RH > 2.3e6 ? 2 : samples;   // lighter anti-aliasing on big buffers keeps the frame rate
    tA = target(renderer, RW, RH, { samples: ms, depthTex: CAMERA }); tB = target(renderer, RW, RH, { samples: ms, depthTex: CAMERA }); tC = target(renderer, RW, RH, { depth: false });
    post.resize(RW, RH); ui.portrait = portrait; ui.fit();
    for (const it of I) if (it && it.obj) { syncSize(it.s); it.obj.resize && it.obj.resize(RW, RH, aspect); }
  }
  const syncSize = (s) => { s.w = RW; s.h = RH; s.aspect = aspect; s.portrait = portrait; s.q = TIERS[tier]; s.mobile = mobile; };

  /* ---------- scenes ---------- */
  const I = scenes.map(() => null);
  let flashV = 0, time = 0;
  const ctx = { renderer, THREE, kit, audio, mobile, headless,
    pass: (frag, uniforms, o) => pass(renderer, frag, uniforms, o),
    target: (o = {}) => target(renderer, o.w || RW, o.h || RH, o),
    text: textTexture, label: ui.label, flash: (a) => { flashV = Math.max(flashV, a); },
    get size() { return { w: RW, h: RH, aspect, portrait }; } };
  async function ensure(i) {
    if (i < 0 || i >= scenes.length) return null;
    if (I[i]) return I[i].promise;
    const def = scenes[i], n = def.beats.length;
    const it = I[i] = { def, obj: null, s: { id: def.id, beat: 0, p: new Array(n).fill(0), since: new Array(n).fill(0), t: 0, bt: 0, enter: 1, time: 0, dt: 0, hud: null } };
    syncSize(it.s);
    it.promise = (async () => { try { it.obj = await def.create(ctx); } catch (e) { console.error('scene failed to build: ' + def.id, e); it.obj = { update() {}, render() {} }; }
      it.obj.resize && it.obj.resize(RW, RH, aspect);
      // compile its shaders ahead of time with one hidden frame, so the transition into it does not stutter
      if (!headless && I[cur] && I[cur] !== it) setTimeout(() => { if (tr || I[cur] === it) return; try { const q = audio.quiet; audio.quiet = true; reset(it, 0); step(it, 1 / 60); draw(it, tB); audio.quiet = q; } catch (e) { console.warn('warm', def.id, e); } }, 400);
      return it; })();
    return it.promise;
  }
  function reset(it, beat = 0, done = false) {
    const s = it.s; s.beat = beat; s.t = 0; s.bt = 0; s.hud = null;
    for (let i = 0; i < s.p.length; i++) { const full = i < beat || (done && i <= beat); s.p[i] = full ? 1 : 0; s.since[i] = full ? 99 : 0; }
    syncSize(s); resetRig(it); it.obj.enter && it.obj.enter(s);
  }
  const bd = (b) => ({ delay: b.delay || 0, dur: b.dur || 2.5, hold: b.hold ?? 5.5 });
  function step(it, dt) {
    const s = it.s, B = it.def.beats; s.t += dt; s.time = time; s.dt = dt; s.hud = null;
    for (let i = 0; i < B.length; i++) {
      const { delay, dur } = bd(B[i]);
      if (i <= s.beat) { s.since[i] += dt; if (s.since[i] > delay) s.p[i] = Math.min(1, s.p[i] + dt / dur * (i < s.beat ? 3 : 1)); }
      else { s.p[i] = Math.max(0, s.p[i] - dt / dur * 2.4); s.since[i] = 0; }
    }
    s.bt = s.since[s.beat];
    if (CAMERA) restoreRig(it);
    it.obj.update && it.obj.update(s, dt);
    if (CAMERA) applyRig(it, scenes.indexOf(it.def), dt);
  }
  function draw(it, t) { renderer.setRenderTarget(t); renderer.clear(); if (it.obj.render) it.obj.render(t, it.s); else renderer.render(it.obj.scene, it.obj.camera); }

  /* ---------- navigation ---------- */
  let cur = 0, tr = null, pending = false, busy = false;
  const showBeat = (instant) => { const it = I[cur]; ui.showBeat(it.def.beats[it.s.beat], instant); ui.setTick(cur, it.s.beat); ui.setSlate(cur, it.def.title); };
  async function go(to, name, o = {}) {
    if (tr || busy || to === cur || to < 0 || to >= scenes.length) return;
    busy = true; const it = await ensure(to); busy = false;
    let T = TR[name] || FADE; try { if (!trInst[name]) trInst[name] = T.create(ctx); } catch (e) { console.error('transition failed to build: ' + name, e); name = 'fade'; T = FADE; if (!trInst.fade) trInst.fade = FADE.create(ctx); }
    reset(it, o.beat || 0, !!o.done); it.s.enter = 0;
    tr = { from: cur, to, name, T, inst: trInst[name], p: 0, dur: o.dur || T.dur || 1, speed: 1, shown: false };
    ui.hideCopy(); if (!headless) audio.sfx(o.sfx || 'whoosh', { gain: 0.6 });
  }
  function advance() {
    if (tr) { tr.speed = 3.5; return; }   // a tap during a scene change only hurries it; it never skips the next beat
    const it = I[cur]; if (!it || !it.obj) return;
    if (it.s.beat < it.def.beats.length - 1) { it.s.beat++; showBeat(); }
    else if (cur < scenes.length - 1) go(cur + 1, scenes[cur + 1].enterWith || 'fade');
    else ui.setAuto(false);
  }
  function back() {
    if (tr) return; const it = I[cur]; if (!it || !it.obj) return;
    if (it.s.beat > 0) { it.s.beat--; showBeat(); }
    else if (cur > 0) go(cur - 1, 'fade', { beat: scenes[cur - 1].beats.length - 1, done: true, dur: 0.6 });
  }
  function jump(si, bi = 0) {
    if (tr) return;
    if (si === cur) { const it = I[cur]; if (it.s.beat !== bi) { it.s.beat = bi; for (let i = 0; i < bi; i++) { it.s.p[i] = 1; it.s.since[i] = 99; } showBeat(); } }
    else go(si, 'fade', { beat: bi, done: false, dur: 0.6 });
  }

  /* ---------- frame ---------- */
  let last = performance.now(), slow = 0, sdt = 1 / 60, frameNo = 0, fadeIn = headless ? 0 : 1;
  function tick(dt) {
    time += dt; ui.labelsBegin();
    if (tr) {
      tr.p = Math.min(1, tr.p + dt / tr.dur * tr.speed);
      const a = I[tr.from], b = I[tr.to]; b.s.enter = tr.p;
      audio.weight = 1 - tr.p; step(a, dt); audio.weight = tr.p; step(b, dt); audio.weight = 1;
      if (!tr.shown && tr.p >= 0.55) { tr.shown = true; ui.showBeat(b.def.beats[b.s.beat], true); ui.setTick(tr.to, b.s.beat); ui.setSlate(tr.to, b.def.title); }
      ui.setHud(tr.p < 0.5 ? '' : (b.s.hud || b.def.beats[b.s.beat].hud || ''));
      if (tr.p >= 1) { const from = I[tr.from]; cur = tr.to; b.s.enter = 1; tr = null; from.obj.exit && from.obj.exit(from.s); ensure(cur + 1); if (pending) { pending = false; advance(); } }
    } else {
      const it = I[cur]; audio.weight = 1; step(it, dt);
      ui.setHud(it.s.hud || it.def.beats[it.s.beat].hud || '');
      if (ui.auto) { const b = bd(it.def.beats[it.s.beat]); if (it.s.since[it.s.beat] >= b.delay + b.dur + b.hold) advance(); }
    }
    ui.labelsEnd(!!tr);
    audio.frame(dt);
    flashV *= Math.exp(-3.4 * dt);
  }
  // where the finishing pass should hold focus for a scene, if it left depth behind
  const dofOf = (it, tgt, k) => { if (!CAMERA) return null; const c = it.obj.camera, cfg = camCfg(it.def.id, it.s.beat); if (!c || !c.isPerspectiveCamera || !tgt.depthTexture) return null;
    it.dofK = it.dofK == null || headless ? cfg.dof : it.dofK + (cfg.dof - it.dofK) * (1 - Math.exp(-2.5 * sdt));   // the aperture eases when a beat asks for a different one
    if (!(it.dofK > 0.01)) return null;
    const f = (portrait ? cfg.focusP : cfg.focus) || (portrait ? [0.5, 0.68] : [0.62, 0.5]); return { depth: tgt.depthTexture, near: c.near, far: c.far, amount: it.dofK * k, fx: f[0], fy: f[1], dt: sdt, snap: headless }; };
  function render() {
    if (tr) {
      const a = I[tr.from], b = I[tr.to];
      if (!(frameNo & 1) || tr.p < 0.03) draw(a, tA);   // the outgoing world is redrawn every other frame: it is being covered anyway
      draw(b, tB);
      try { tr.inst.render({ A: tA, B: tB, p: tr.p, out: tC, time, aspect, w: RW, h: RH }); }
      catch (e) { if (!tr.broke) { tr.broke = true; console.error('transition failed: ' + tr.name, e); } if (!trInst.fade) trInst.fade = FADE.create(ctx); trInst.fade.render({ A: tA, B: tB, p: tr.p, out: tC }); }
      // focus eases out as the change begins and back in as it lands
      const dof = tr.p < 0.2 ? dofOf(a, tA, 1 - kit.ss(0, 0.2, tr.p)) : tr.p > 0.8 ? dofOf(b, tB, kit.ss(0.8, 1, tr.p)) : null;
      post.render(tC, mixGrade(a.def.grade || GRADE, b.def.grade || GRADE, kit.ss(0.25, 0.75, tr.p)), time, { flash: flashV, fade: fadeIn, dof });
    } else {
      const it = I[cur]; draw(it, tA);
      post.render(tA, it.def.grade || GRADE, time, { flash: flashV, fade: fadeIn, dof: dofOf(it, tA, 1) });
    }
  }
  function loop(now) {
    const raw = (now - last) / 1000; last = now; frameNo++;
    // smooth the clock: uneven frame times are what the eye reads as stutter
    sdt += (Math.min(0.05, Math.max(0.001, raw)) - sdt) * (raw > 0.1 ? 1 : 0.2); const dt = sdt;
    if (fadeIn > 0) fadeIn = Math.max(0, fadeIn - dt / 1.8);
    try { tick(dt); render(); } catch (e) { if (!loop.broke) { loop.broke = true; console.error('frame failed', e); } }
    slow = raw > 0.024 ? slow + 1 : Math.max(0, slow - 1.5);
    if (slow > 45 && tier < TIERS.length - 1 && !tr) { tier++; slow = 0; resize(); }
    requestAnimationFrame(loop);
  }
  window.addEventListener('resize', () => { resize(); if (headless && I[cur] && I[cur].obj) render(); });

  /* ---------- test rig: jump to any moment, deterministically ---------- */
  const find = (id) => scenes.findIndex(d => d.id === id);
  function settle(it, beat, t) {
    reset(it, 0); it.s.enter = 1; const B = it.def.beats, h = 1 / 60;
    for (let b = 0; b <= beat; b++) { it.s.beat = b; const d = bd(B[b]); const len = b < beat ? d.delay + d.dur + Math.min(1.5, d.hold) : t; for (let x = 0; x < len; x += h) { time += h; step(it, Math.min(h, len - x)); } }
  }
  const test = {
    resize, render,
    info: () => scenes.map(d => ({ id: d.id, title: d.title, enterWith: d.enterWith || 'fade', beats: d.beats.map(bd) })),
    async seek(id, beat = 0, t = 0) {
      const i = find(id); if (i < 0) throw new Error('no scene ' + id); audio.quiet = true; tr = null; time = 0;
      const it = await ensure(i); cur = i; ui.labelsBegin(); settle(it, beat, t); ui.labelsEnd(false);
      ui.showBeat(it.def.beats[beat], true); ui.setTick(i, beat); ui.setSlate(i, it.def.title); ui.setHud(it.s.hud || it.def.beats[beat].hud || ''); render();
    },
    // the transition INTO scene `id`, frozen at progress p (0..1). via: transition name, defaults to the scene's enterWith.
    async trans(id, p, via) {
      const i = find(id); if (i < 1) throw new Error('no scene before ' + id); audio.quiet = true; time = 0;
      const a = await ensure(i - 1), b = await ensure(i); const name = via || scenes[i].enterWith || 'fade', T = TR[name] || FADE;
      const lastBeat = a.def.beats.length - 1; ui.labelsBegin(); settle(a, lastBeat, 3); settle(b, 0, p * (T.dur || 1)); b.s.enter = p; ui.labelsEnd(true);
      if (!trInst[name]) trInst[name] = T.create(ctx);
      tr = { from: i - 1, to: i, name, T, inst: trInst[name], p, dur: T.dur || 1, speed: 1, shown: true }; ui.hideCopy(); ui.setHud(''); render(); tr = null;
    },
  };

  /* ---------- start ---------- */
  if (document.fonts && document.fonts.load) { try { await Promise.race([Promise.all([document.fonts.load('700 40px "Bricolage Grotesque"'), document.fonts.load('500 20px "JetBrains Mono"')]), new Promise(r => setTimeout(r, 1800))]); } catch (e) { /* fallback fonts */ } }
  resize();
  const m = /^#([a-z0-9]+)(?:-(\d+))?$/.exec(location.hash || ''); let si = m ? find(m[1]) : 0; if (si < 0) si = 0;
  const first = await ensure(si); cur = si; const fb = m && m[2] ? clamp(+m[2] - 1, 0, first.def.beats.length - 1) : 0;
  reset(first, fb); first.s.enter = 1; showBeat(true);
  const api = { test, inst: (id) => I[find(id)], next: advance, back, jump, get cur() { return { scene: scenes[cur].id, index: cur, beat: I[cur].s.beat, transition: tr ? tr.name : null }; }, ui, audio, scenes };
  window.__gc = api;
  if (headless) { tick(1 / 60); render(); } else { ensure(cur + 1); last = performance.now(); requestAnimationFrame(loop);
    // compile every transition's shader ahead of time, one per idle moment, so the first scene change does not hitch
    const names = [...new Set(scenes.map(d => d.enterWith || 'fade').concat('fade'))]; let wi = 0;
    const warmNext = () => { if (wi >= names.length) return; if (tr) { setTimeout(warmNext, 900); return; } const n = names[wi++];
      try { if (!trInst[n]) trInst[n] = (TR[n] || FADE).create(ctx); trInst[n].render({ A: tA, B: tA, p: 0.5, out: tC, time, aspect, w: RW, h: RH }); } catch (e) { console.warn('warm transition', n, e); }
      setTimeout(warmNext, 350); };
    setTimeout(warmNext, 1500); }
  window.ready = true;
  return api;
}
