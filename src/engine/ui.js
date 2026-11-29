// Everything that is DOM: the copy block, the confidence chip, the readout, progress ticks, controls, sources, pinned labels.
import { clamp } from './kit.js';

const $ = (s) => document.querySelector(s);
const TAGS = { c: 'Confirmed', s: 'Supported', m: 'My read' };
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const linkHtml = (l) => `<a href="${l[1]}" rel="noopener">${l[0]}</a>${l[2] ? ` “${l[2]}”` : ''}`;
const chipHtml = (c) => c ? `<span class="tag ${c.tag}">${TAGS[c.tag]}</span><span>${c.why}</span>${c.links.map(l => `<span>${linkHtml(l)}</span>`).join('')}` : '';
const fmtCount = (c, v) => (c.pre || '') + (c.sep ? Math.round(v).toLocaleString('en-US') : Math.round(v)) + (c.suf || '');

export function makeUI({ scenes, headless, audio, on }) {
  const copy = $('#copy'), chip = $('#chip'), hud = $('#hud'), ticks = $('#ticks'), canvas = $('#gl'), labelLayer = $('#labels');
  if (headless) document.body.classList.add('instant');
  const flat = []; scenes.forEach((d, si) => d.beats.forEach((b, bi) => flat.push({ si, bi })));
  const UI = { flat, portrait: false, auto: false };

  /* sources panel */
  $('#srcList').innerHTML = scenes.flatMap(d => d.beats).filter(b => b.chip).map(b => `<li><span class="tag ${b.chip.tag}">${TAGS[b.chip.tag]}</span><h3>${b.head}</h3><p>${b.chip.why}${b.chip.links.length ? ' · ' : ''}${b.chip.links.map(linkHtml).join(' · ')}</p></li>`).join('');

  /* ticks */
  flat.forEach((f, i) => { const t = document.createElement('button'); t.type = 'button'; t.setAttribute('aria-label', `Beat ${i + 1} of ${flat.length}: ${scenes[f.si].title}`); if (i > 0 && f.bi === 0) t.className = 'gap';
    t.addEventListener('click', (e) => { e.stopPropagation(); wake(); on.jump(f.si, f.bi); }); ticks.appendChild(t); });
  UI.setTick = (si, bi) => { const i = flat.findIndex(f => f.si === si && f.bi === bi); [...ticks.children].forEach((t, k) => { t.classList.toggle('now', k === i); t.classList.toggle('done', k < i); }); if (i > 0) $('#hint').style.opacity = '0'; };

  /* copy */
  let token = 0, first = true, curCenter = false;
  function countUp(node, c) {
    if (RM || headless) { node.textContent = fmtCount(c, c.to); return; }
    const t0 = performance.now(), dur = (c.dur || 1.3) * 1000; let lastTick = 0;
    const step = (now) => { const p = clamp((now - t0) / dur), e = 1 - Math.pow(1 - p, 3); node.textContent = fmtCount(c, c.to * e);
      if (now - lastTick > 90 && p < 1) { audio.sfx('tick', { gain: 0.6 }); lastTick = now; } if (p < 1 && node.isConnected) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  UI.fit = () => { copy.style.bottom = curCenter ? '' : `calc(var(--bar) + ${14 + chip.offsetHeight + (UI.portrait ? 16 : 22)}px)`; };
  UI.hideCopy = () => { token++; copy.classList.add('out'); chip.classList.add('out'); };
  UI.showBeat = (b, instant) => {
    const my = ++token; copy.classList.add('out'); chip.classList.add('out');
    const put = () => {
      if (my !== token) return;
      copy.innerHTML = (b.kicker ? `<p class="kicker">${b.kicker}</p>` : '') + (b.big ? `<p class="big${String(b.big).length > 7 ? ' sm' : ''}">${b.big}</p>` : '') + `<h1>${b.head}</h1>` + (b.body ? `<div class="body">${b.body}</div>` : '');
      copy.className = b.center ? 'center' : ''; chip.innerHTML = chipHtml(b.chip); chip.className = ''; curCenter = !!b.center; UI.fit();
      const fill = () => copy.querySelectorAll('.fill').forEach(f => { f.style.width = f.dataset.w; });
      if (headless) fill(); else requestAnimationFrame(fill);
      if (b.count) { const n = copy.querySelector('.big'); if (n) countUp(n, b.count); }
    };
    if (first || instant || headless) { first = false; put(); } else setTimeout(put, RM ? 0 : 240);
  };
  let lastHud = null;
  UI.setHud = (h) => { h = h || ''; if (h !== lastHud) { hud.innerHTML = h; lastHud = h; } };
  UI.message = (t) => { hud.textContent = t; lastHud = t; };

  /* labels pinned to 3D points. Scenes call label.at(vec3, camera) every frame they want it shown. */
  const labels = [];
  UI.label = (text, o = {}) => {
    const d = document.createElement('div'); d.className = 'lab' + (o.hot ? ' hot' : ''); d.textContent = text; labelLayer.appendChild(d);
    const L = { d, seen: false, shown: false, text(t) { d.textContent = t; return L; },
      // the position is worked out at the end of the frame, after the camera operator has moved the camera
      at(v, cam, alpha = 1) { L.v = (L.v || v.clone()).copy(v); L.cam = cam; L.alpha = alpha; L.seen = alpha > 0.02; return L; },
      place() { const p = L.v.clone().project(L.cam); const W = canvas.clientWidth, H = canvas.clientHeight, x = (p.x * 0.5 + 0.5) * W, y = (-p.y * 0.5 + 0.5) * H;
        d.style.transform = o.align === 'in' ? `translate(${(x - 7).toFixed(1)}px,${(y + 6).toFixed(1)}px) translateX(-100%)` : o.align === 'cap' ? `translate(${x.toFixed(1)}px,${(y - 24).toFixed(1)}px) translateX(-100%)` : o.align === 'center' ? `translate(${x.toFixed(1)}px,${(y - 10).toFixed(1)}px) translateX(-50%)` : `translate(${(x + 8).toFixed(1)}px,${(y - 22).toFixed(1)}px)`;
        L.seen = p.z < 1; return L; } };
    labels.push(L); return L;
  };
  UI.labelsBegin = () => { for (const L of labels) L.seen = false; };
  UI.labelsEnd = (mute) => { for (const L of labels) { if (L.seen && L.cam) { L.cam.updateMatrixWorld(); L.place(); } const a = L.seen && !mute ? String(L.alpha ?? 1) : '0'; if (L.d.style.opacity !== a) L.d.style.opacity = a; } };

  /* controls */
  let sndOn = false;
  const showSnd = () => $('#snd').setAttribute('aria-pressed', String(sndOn));
  function wake() { if (!audio.ready) { audio.init(); sndOn = audio.ready && !audio.muted; showSnd(); } else audio.init(); }
  function toggleSound() { if (!audio.ready) { audio.init(); sndOn = audio.ready; } else sndOn = !audio.toggle(); showSnd(); }
  UI.setAuto = (v) => { UI.auto = v; $('#auto').setAttribute('aria-pressed', String(v)); };
  function toggleSources(v) { const s = $('#sources'); const show = v == null ? s.hidden : v; s.hidden = !show; if (show) UI.setAuto(false); }
  function fullscreen() { try { if (document.fullscreenElement) document.exitFullscreen(); else { const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(() => {}); } } catch (e) { /* refused */ } }
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key;
    if (!$('#sources').hidden) { if (k === 'Escape' || k === 's' || k === 'S') toggleSources(false); return; }
    if (k === 'ArrowRight' || k === ' ' || k === 'PageDown' || k === 'Enter') { e.preventDefault(); wake(); on.next(); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); wake(); on.back(); }
    else if (k === 'a' || k === 'A') { wake(); UI.setAuto(!UI.auto); }
    else if (k === 'm' || k === 'M') toggleSound();
    else if (k === 's' || k === 'S') toggleSources();
    else if (k === 'f' || k === 'F') fullscreen();
  });
  let pd = null, held = false;
  const norm = (e) => [e.clientX / canvas.clientWidth, e.clientY / canvas.clientHeight];
  canvas.addEventListener('pointerdown', (e) => { pd = { x: e.clientX, y: e.clientY, t: performance.now() }; held = !!on.pointer('down', ...norm(e)); if (held) { try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } } });
  canvas.addEventListener('pointermove', (e) => { if (held) on.pointer('move', ...norm(e)); });
  canvas.addEventListener('pointerup', (e) => {
    if (!pd) return; const dx = e.clientX - pd.x, dy = e.clientY - pd.y, dt = performance.now() - pd.t; pd = null; wake();
    if (held) { held = false; on.pointer('up', ...norm(e)); return; }
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { if (dx < 0) on.next(); else on.back(); return; }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && dt < 700) { if (e.clientX < canvas.clientWidth * 0.24) on.back(); else on.next(); }
  });
  $('#next').addEventListener('click', () => { wake(); on.next(); });
  $('#prev').addEventListener('click', () => { wake(); on.back(); });
  $('#auto').addEventListener('click', () => { wake(); UI.setAuto(!UI.auto); });
  $('#snd').addEventListener('click', toggleSound);
  $('#src').addEventListener('click', () => toggleSources());
  $('#closeSrc').addEventListener('click', () => toggleSources(false));
  $('#full').addEventListener('click', fullscreen);
  const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  if (coarse) $('#hint').textContent = 'Tap to advance · Auto plays it';
  // letterbox: on wide screens the picture gets a scope-like frame; the bottom band holds the controls
  UI.letterbox = () => {
    const Wp = document.documentElement.clientWidth || innerWidth, Hp = document.documentElement.clientHeight || innerHeight, root = document.documentElement.style;
    const on = !coarse && Wp / Hp >= 1.25 && Hp >= 560;
    if (on) { const lb = Math.round(Math.max(46, Math.min(Hp * 0.14, (Hp - Wp / 2.05) / 2))) + 'px'; root.setProperty('--lbt', lb); root.setProperty('--lbb', lb); root.setProperty('--bar', lb); }
    else { root.removeProperty('--lbt'); root.removeProperty('--lbb'); root.removeProperty('--bar'); }
    document.body.classList.toggle('lb', on);
  };
  UI.setSlate = (i, title) => { $('#slateR').innerHTML = `<b>${String(i + 1).padStart(2, '0')}</b> / ${String(scenes.length).padStart(2, '0')} · ${title}`; };
  // the controls fade when the pointer rests, and come back the moment it moves
  if (!coarse && !headless) { let idleT = 0; const stir = () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => { if ($('#sources').hidden) document.body.classList.add('idle'); }, 3200); };
    ['pointermove', 'pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, stir, { passive: true })); stir(); }
  return UI;
}
