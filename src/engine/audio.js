// Every sound is synthesised in the browser with the Web Audio API. Nothing plays until the first tap or key. No audio files.
// Scenes use two calls:  audio.sfx('thunk', { gain, rate, pan, delay })  for one-shots
//                        audio.set({ geiger: 12, hum: .4 })              every frame, for continuous beds
// Bed levels are 0..1. `geiger` is clicks per second. Anything a scene stops setting fades out by itself.
//
// Signal path
//   one-shot voices ─┬──────────────────────────────────────────► dry ─┐
//                    └─► send ─► convolver (a generated room impulse) ─┤
//   beds ─► bed bus ─┴─► dry, and a little into the same send          └─► master (mute) ─► compressor ─► limiter ─► trim ─► soft clip ─► out
// Beds are built the first time a scene asks for them and torn down again once they have faded, so only what is heard costs CPU.

export const SFX = {
  // name: layers, all started together.
  // k: 'c' the counter click (pre-rendered, a few variants) · 'n' filtered noise · 't' tone · 'i' a struck resonance: an impulse rings a narrow filter at f for d seconds
  //    'x' crackle texture (a dense field of counter clicks) through a filter
  // f: start Hz · f1: Hz it glides to (reached after `ft` s, otherwise at the end) · f2: Hz at the end · q · ty: filter type for n and x, wave for t · src 'p': pink noise
  // a: attack s · h: hold s · d: decay s, down to -60 dB · ac 'exp': a swelling attack · g: peak level · at: start offset s · w: wide stereo
  // am: [Hz, depth, end Hz, wave] tremolo · p: [from, to] pan sweep · bp: [Hz, q] or lp: Hz, a filter after a tone · r, r1: playback speed of the crackle texture
  click:   [{ k: 'c', g: 1 }],
  tick:    [{ k: 't', ty: 'triangle', f: 2700, f1: 2050, a: .0004, d: .022, g: .5 },                        // the pawl
            { k: 'i', f: 6200, d: .006, g: .4 },                                                             // its edge
            { k: 'i', f: 1180, d: .03, g: .14 }],                                                            // the small case it sits in
  type:    [{ k: 'i', f: 2300, d: .03, g: .6 },                                                              // slug on the platen
            { k: 'n', ty: 'highpass', f: 3200, q: .7, a: .0004, d: .014, g: .45 },                           // paper
            { k: 't', f: 210, f1: 130, a: .001, d: .06, g: .42 },                                            // the machine's weight
            { k: 'i', f: 3350, d: .07, g: .1 },                                                              // type bar ringing
            { k: 'i', f: 1500, d: .022, g: .3, at: .062 }],                                                  // key coming back up
  clack:   [{ k: 'i', f: 1450, d: .05, g: .8 },                                                              // hard contact, two modes
            { k: 'i', f: 2380, d: .03, g: .35 },
            { k: 't', ty: 'triangle', f: 320, f1: 200, a: .001, d: .09, g: .4 },                             // body
            { k: 'n', ty: 'highpass', f: 4200, q: .7, a: .0003, d: .01, g: .38 },                            // snap
            { k: 'i', f: 1700, d: .025, g: .22, at: .074 }],                                                 // one small bounce
  switch:  [{ k: 'i', f: 2700, d: .02, g: .6 },                                                              // lever
            { k: 'i', f: 780, d: .055, g: .8, at: .042 },                                                    // contacts close
            { k: 'n', f: 1400, q: .8, a: .0005, d: .03, g: .35, at: .042 },                                  // and slap
            { k: 't', f: 165, f1: 92, a: .001, d: .1, g: .36, at: .042 },                                    // the box
            { k: 'i', f: 1840, f1: 1790, d: .16, g: .07, at: .044 }],                                        // spring
  thunk:   [{ k: 't', f: 124, f1: 58, a: .002, d: .3, g: .75 },                                              // weight
            { k: 'i', f: 170, d: .07, g: .45 },                                                              // thud
            { k: 'n', f: 600, q: .7, a: .001, d: .05, g: .3 },                                               // surfaces meeting
            { k: 'i', f: 1050, d: .05, g: .5 },                                                              // knock, so a phone speaker has something to say
            { k: 't', ty: 'sawtooth', f: 248, f1: 212, lp: 1100, a: .001, d: .14, g: .4 }],                  // timber
  boom:    [{ k: 't', f: 94, f1: 29, a: .004, d: 2.0, g: .85 },                                              // sub
            { k: 't', ty: 'sawtooth', f: 176, f1: 52, lp: 900, a: .004, d: 1.1, g: .65 },                    // its audible body
            { k: 'n', src: 'p', ty: 'lowpass', f: 2400, f1: 140, q: .7, a: .005, d: 1.6, g: .8, w: 1 },      // pressure
            { k: 'n', f: 2600, f1: 700, q: .7, a: .001, d: .55, g: .8, w: 1 },                               // crack
            { k: 'x', ty: 'highpass', f: 1800, q: .7, r: 1.15, r1: .6, a: .08, d: 2.2, g: .16, w: 1 }],      // the counter, swamped, raining back down
  sub:     [{ k: 't', f: 62, f1: 36, a: .02, d: 1.4, g: 1 },
            { k: 't', ty: 'triangle', f: 124, f1: 74, a: .02, d: .9, g: .4 },                                // an octave up, for small speakers
            { k: 'n', src: 'p', ty: 'lowpass', f: 300, q: .7, a: .03, d: .7, g: .33 }],                      // air moving
  whoosh:  [{ k: 'n', f: 320, f1: 2600, ft: .22, f2: 1500, q: 1.1, a: .22, ac: 'exp', d: .5, g: .5, w: 1, p: [-.55, .55] },
            { k: 'n', src: 'p', ty: 'lowpass', f: 420, f1: 1300, ft: .22, f2: 500, q: .7, a: .2, ac: 'exp', d: .45, g: .36, w: 1 },
            { k: 'n', ty: 'highpass', f: 5200, q: .7, a: .2, ac: 'exp', d: .3, g: .12, w: 1, p: [-.7, .7] }],
  riser:   [{ k: 'n', f: 240, f1: 5200, q: 1.7, a: 1.6, ac: 'exp', d: .25, g: .55, w: 1 },                   // air
            { k: 't', ty: 'sawtooth', f: 110, f1: 440, lp: 2400, a: 1.6, ac: 'exp', d: .2, g: .36, am: [5, .5, 17] },   // strain, shaking faster
            { k: 'x', f: 2600, q: .8, r: .45, r1: 1.7, a: 1.6, ac: 'exp', d: .2, g: .9, w: 1 },              // the counter racing
            { k: 't', f: 55, f1: 110, a: 1.6, ac: 'exp', d: .25, g: .4 }],                                   // swell underneath
  ping:    [{ k: 't', f: 1320, f1: 1318, a: .002, d: 1.0, g: .6 },
            { k: 't', f: 1324.5, a: .002, d: .8, g: .2 },                                                    // slow beat against the first
            { k: 't', f: 2646, f1: 2640, a: .002, d: .5, g: .18 },
            { k: 'i', f: 3900, d: .012, g: .25 }],                                                           // strike
  glass:   [{ k: 't', f: 2100, f1: 2092, a: .001, d: .5, g: .5 },
            { k: 't', f: 3371, f1: 3355, a: .001, d: .32, g: .28 },
            { k: 't', f: 5290, a: .001, d: .18, g: .15 },
            { k: 'i', f: 5400, d: .03, g: .4 }],                                                             // fingernail
  paper:   [{ k: 'n', f: 3600, f1: 1500, q: .8, a: .012, d: .16, g: .6, w: 1, am: [34, .45, 22, 'sawtooth'] },   // sheet through air
            { k: 'n', ty: 'highpass', f: 6200, q: .7, a: .004, d: .06, g: .2 },                              // edge
            { k: 'n', src: 'p', f: 330, q: 1.1, a: .004, d: .06, g: .3, at: .11 }],                          // it lands
  sizzle:  [{ k: 'x', ty: 'highpass', f: 3200, q: .7, r: 1.3, a: .03, d: .7, g: .7, w: 1 },                  // spit
            { k: 'n', f: 6600, q: 1.3, a: .03, d: .7, g: .4, w: 1, am: [23, .35, 31] },                      // fry
            { k: 'n', f: 9800, q: 2.5, a: .06, d: .5, g: .15, w: 1 }],                                       // steam
  creak:   [{ k: 't', ty: 'sawtooth', f: 47, f1: 74, ft: .22, f2: 39, bp: [520, 6], a: .05, d: .5, g: 1.75 },   // stick and slip, heard through the timber
            { k: 't', ty: 'sawtooth', f: 47, f1: 74, ft: .22, f2: 39, bp: [1320, 8], a: .05, d: .42, g: 1 },
            { k: 'n', f: 760, q: 6, a: .05, d: .4, g: .15, am: [41, .7, 33, 'sawtooth'] }],                  // fibres rubbing
  pop:     [{ k: 't', f: 540, f1: 190, a: .001, d: .07, g: .8 },
            { k: 'i', f: 1900, d: .012, g: .4 },
            { k: 'n', src: 'p', ty: 'lowpass', f: 320, q: .7, a: .001, d: .04, g: .5 }],
  shimmer: [{ k: 'n', f: 7200, q: 2.6, a: .25, d: 1.3, g: .6, w: 1, am: [8.5, .5, 11], p: [-.4, .4] },
            { k: 't', f: 1760, f1: 1766, a: .3, d: 1.2, g: .27 },
            { k: 't', f: 2637, f1: 2630, a: .3, d: 1.1, g: .19 },
            { k: 'x', ty: 'highpass', f: 6000, q: .7, r: 1.6, a: .2, d: 1.1, g: .22, w: 1 }],                // glitter
  drop:    [{ k: 't', f: 300, f1: 52, a: .003, d: .55, g: 1 },
            { k: 't', ty: 'triangle', f: 600, f1: 104, a: .003, d: .4, g: .3 },
            { k: 'n', src: 'p', ty: 'lowpass', f: 1400, f1: 160, q: .8, a: .004, d: .4, g: .3 }],
  rope:    [{ k: 'n', f: 540, f1: 270, q: 1.6, a: .03, d: .3, g: .6, am: [29, .7, 18, 'sawtooth'] },         // fibres taking the load
            { k: 't', ty: 'sawtooth', f: 31, f1: 21, bp: [980, 4], a: .03, d: .3, g: 1 },                    // the twist ticking round
            { k: 't', ty: 'triangle', f: 98, f1: 84, a: .04, d: .28, g: .2 }],                               // tension
};
// per sound: lv output level · send: how much room · pv: random pitch spread per trigger, cents · tv: random length spread (0 keeps timing exact) · cap: how many may start within 120 ms
const MIX = {
  click:   { lv: 1, send: .07, pv: 0, tv: 0, cap: 5 },         tick:    { lv: .21, send: .05, pv: 40, tv: .05, cap: 4 },
  type:    { lv: .2, send: .08, pv: 60, tv: .08, cap: 4 },     clack:   { lv: .23, send: .14, pv: 70, tv: .1, cap: 3 },
  switch:  { lv: .247, send: .2, pv: 50, tv: .08, cap: 3 },    thunk:   { lv: .237, send: .28, pv: 80, tv: .1, cap: 3 },
  boom:    { lv: .47, send: .35, pv: 60, tv: .06, cap: 2 },    sub:     { lv: .32, send: .1, pv: 40, tv: .06, cap: 2 },
  whoosh:  { lv: .12, send: .22, pv: 150, tv: .1, cap: 3 },    riser:   { lv: .104, send: .28, pv: 60, tv: 0, cap: 2 },
  ping:    { lv: .155, send: .3, pv: 25, tv: .05, cap: 3 },    glass:   { lv: .14, send: .3, pv: 120, tv: .1, cap: 3 },
  paper:   { lv: .15, send: .15, pv: 250, tv: .25, cap: 4 },   sizzle:  { lv: .115, send: .12, pv: 120, tv: .15, cap: 3 },
  creak:   { lv: .31, send: .25, pv: 200, tv: .3, cap: 2 },    pop:     { lv: .215, send: .12, pv: 150, tv: .15, cap: 4 },
  shimmer: { lv: .073, send: .4, pv: 30, tv: .1, cap: 2 },     drop:    { lv: .23, send: .25, pv: 60, tv: .06, cap: 3 },
  rope:    { lv: .18, send: .2, pv: 220, tv: .3, cap: 3 },
};
// level of each bed at 1.0, before the master chain. `_dense` is the counter's own crackle, driven by the click rate, not by scenes.
const LEVEL = { hum: .07, roar: .3, wind: .21, room: .085, crackle: .09, machine: .107, water: .243, _dense: .3 };
const BEDS = Object.keys(LEVEL);
const CLICK = 0.2, EMBER = 0.13, PLIP = 0.05;   // peak levels of the small pre-rendered or scheduled sounds
const VOICES = 24;                             // light sounds (clicks, pops, drips) are dropped past this many sounding voices; anything else past twice that
const LOOK = 0.1;                              // clicks are placed on the audio clock this far ahead, so their timing does not depend on the frame rate
const WARM = 0.18;                             // a browser's compressor ducks everything for its first 150 ms of life, so nothing is scheduled before this
const TAU = Math.PI * 2;
const rnd = (a, b) => a + (b - a) * Math.random();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const cents = (c) => Math.pow(2, c / 1200);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const num = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);   // a scene may hand over NaN; it must not reach an AudioParam

export function makeAudio({ headless = false } = {}) {
  let ctx = null, sr = 48000, muted = false, panOK = false;
  let master = null, dry = null, verbIn = null, bedBus = null, armed = -9, blend = 0, lastT = -1, stuck = 0, errors = 0;
  const bufs = {}, filled = {}, sends = {}, bed = {}, want = {}, have = {}, live = [], recent = {}; let denseLeft = 690;
  const geiger = { at: 0, need: 1 }, pops = { at: 0, need: 1 }, drips = { at: 0, need: 1 };
  const A = { ready: false, muted: false, weight: 1, quiet: headless };
  for (const n of BEDS) have[n] = 0;

  /* ---------- generated material ---------- */
  // stereo noise, loopable. Both kinds sit at the same RMS (0.25) so layer levels mean the same thing for either.
  // `some` fills only that many channels per call (an idle job); without it the buffer is finished on the spot.
  function noise(kind, some) {
    const pink = kind === 'pink', n = Math.floor(sr * 3), fade = Math.floor(sr * 0.05), b = bufs[kind] || (bufs[kind] = ctx.createBuffer(2, n, sr));
    for (let c = filled[kind] || 0, todo = some || 2; c < 2 && todo > 0; c++, todo--, filled[kind] = c) {
      const d = b.getChannelData(c);
      if (!pink) { for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * 0.433; continue; }
      const tmp = new Float32Array(n + fade); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, sum = 0;
      for (let i = -2000; i < n + fade; i++) {   // Paul Kellet's filter; the first 2000 samples only settle it
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        const y = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926; if (i >= 0) { tmp[i] = y; sum += y * y; }
      }
      const k = 0.25 / Math.sqrt(sum / (n + fade));
      for (let i = 0; i < n; i++) d[i] = tmp[i] * k;
      for (let i = 0; i < fade; i++) { const x = i / fade * Math.PI / 2; d[i] = (tmp[i] * Math.sin(x) + tmp[n + i] * Math.cos(x)) * k; }   // the end runs into the start: no seam at the loop
    }
    return b;
  }
  // one short dry hit: a snap, a few damped resonances [Hz, decay s, level, start s] and a breath of noise, high-passed so there is no thump, peak 1
  function hit(ms, o) {
    const n = Math.floor(sr * ms / 1000), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0), k = 1 - Math.exp(-TAU * o.hp / sr), out = sr * 0.004, snap = o.snap * sr, nk = Math.exp(-1 / (sr * o.nt));
    const R = o.res.map((p) => ({ w: TAU * p[0] / sr, k: Math.exp(-1 / (sr * p[1])), e: p[2], at: Math.round((p[3] || 0) * sr) })); let lo = 0, pk = 0, ne = o.na;
    for (let i = 0; i < n; i++) {
      let x = i < snap ? Math.sin(Math.PI * i / snap) * o.sa : 0;
      for (let j = 0; j < R.length; j++) { const p = R[j]; if (i >= p.at) { x += p.e * Math.sin(p.w * (i - p.at)); p.e *= p.k; } }
      x += ne * (Math.random() * 2 - 1); ne *= nk;
      lo += k * (x - lo); x = (x - lo) * Math.min(1, i / 3) * Math.min(1, (n - 1 - i) / out);
      d[i] = x; if (x > pk) pk = x; else if (-x > pk) pk = -x;
    }
    for (let i = 0; i < n; i++) d[i] /= pk;
    return b;
  }
  // the Geiger click: what a pulse does to a small loudspeaker. Eight takes, so no two in a row are the same.
  function clicks() {
    if (bufs.clicks) return bufs.clicks;
    const out = [];
    for (let i = 0; i < 8; i++) { const f = rnd(2500, 3500);
      out.push(hit(22, { snap: rnd(.00018, .0003), sa: rnd(.7, 1), hp: 500, na: .3, nt: .0006, res: [[f, rnd(.0009, .0015), 1], [f * rnd(1.8, 2.2), rnd(.0004, .0007), rnd(.4, .65)], [rnd(850, 1250), rnd(.0022, .0036), rnd(.16, .28)]] })); }
    return (bufs.clicks = out);
  }
  // ember pops: a bright snap, a duller pock, and a double crack
  function embers() {
    if (bufs.embers) return bufs.embers;
    const out = [];
    for (let i = 0; i < 6; i++) { const f = rnd(1700, 4200), g = rnd(420, 900), gap = rnd(.007, .016);
      out.push(hit(55, i % 3 === 0 ? { snap: .0003, sa: .8, hp: 300, na: .8, nt: .002, res: [[f, rnd(.0012, .0025), 1], [f * 1.9, .0006, .4]] }
        : i % 3 === 1 ? { snap: .0005, sa: .5, hp: 150, na: .4, nt: .004, res: [[g, rnd(.006, .012), 1], [g * 2.3, .002, .4]] }
        : { snap: .0003, sa: .8, hp: 300, na: .6, nt: .0015, res: [[f, .0016, 1], [f * .8, .002, .7, gap], [f * 2.1, .0006, .4, gap]] })); }
    return (bufs.embers = out);
  }
  // three seconds of counter clicks too dense to count: what the Geiger turns into when it saturates. Stereo, seamless, RMS 0.1.
  // `some` lays down only that many clicks per call (an idle job); without it the buffer is finished on the spot.
  function dense(some) {
    const n = Math.floor(sr * 3), b = bufs.dense || (bufs.dense = ctx.createBuffer(2, n, sr)); if (!denseLeft) return b;
    const C = clicks(), L = b.getChannelData(0), Rt = b.getChannelData(1), span = Math.floor(sr * 0.008), tail = Math.floor(sr * 0.002);
    for (let c = Math.min(some || denseLeft, denseLeft); c > 0; c--, denseLeft--) {
      const d = C[(Math.random() * C.length) | 0].getChannelData(0), st = rnd(.8, 1.3), am = Math.pow(rnd(.3, 1), 2), pn = Math.random() * Math.PI / 2, gl = am * Math.cos(pn), gr = am * Math.sin(pn), len = Math.min(span, Math.floor((d.length - 2) / st));
      for (let i = 0, o = (Math.random() * n) | 0; i < len; i++, o++) { const x = i * st, j = x | 0; let v = d[j] + (d[j + 1] - d[j]) * (x - j); if (i > len - tail) v *= (len - i) / tail; if (o >= n) o -= n; L[o] += gl * v; Rt[o] += gr * v; }
    }
    if (!denseLeft) { let sum = 0; for (let i = 0; i < n; i++) sum += L[i] * L[i] + Rt[i] * Rt[i]; const k = 0.1 / Math.sqrt(sum / (2 * n)); for (let i = 0; i < n; i++) { L[i] *= k; Rt[i] *= k; } }
    return b;
  }
  // what strikes the 'i' resonances: a pulse six samples wide with an area of one (a single sample would lose level whenever a hit starts between two samples),
  // then half a second of nothing so the source outlives the ring
  function tap() {
    if (bufs.tap) return bufs.tap;
    const b = ctx.createBuffer(1, Math.floor(sr * 0.5), sr), d = b.getChannelData(0); for (let i = 0; i < 6; i++) d[i] = (1 - Math.cos(TAU * (i + .5) / 6)) / 6;
    return (bufs.tap = b);
  }
  // a slow random curve, used as an LFO that never quite repeats: nine sines with whole numbers of cycles, so it loops cleanly
  function curve() {
    if (bufs.curve) return bufs.curve;
    const n = 1024, b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0); let pk = 0;
    for (let k = 1; k <= 9; k++) { const ph = rnd(0, TAU), am = Math.pow(k, -.7) * rnd(.6, 1); for (let i = 0; i < n; i++) d[i] += am * Math.sin(TAU * k * i / n + ph); }
    for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] /= pk;
    return (bufs.curve = b);
  }
  // the room: a hard-walled court. A few early reflections, then a noise tail of a little over a second that gets darker as it dies.
  function impulse() {
    const n = Math.floor(sr * 1.25), pre = Math.floor(sr * 0.012), end = Math.floor(sr * 0.05), b = ctx.createBuffer(2, n, sr), kd = Math.exp(-1 / (sr * 0.2)), kc = Math.exp(-1 / (sr * 0.45)), ka = Math.exp(-1 / (sr * 0.012)), kh = 1 - Math.exp(-TAU * 150 / sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0, hp = 0, env = 1, cut = 0.55, att = 1;
      for (let i = pre; i < n; i++) { lp += (cut + 0.06) * (Math.random() * 2 - 1 - lp); hp += kh * (lp - hp); d[i] = (lp - hp) * env * (1 - att); env *= kd; cut *= kc; att *= ka; }
      for (let i = n - end; i < n; i++) d[i] *= (n - i) / end;
      for (let k = 0; k < 6; k++) d[pre + Math.floor(sr * (0.004 + 0.011 * k + Math.random() * 0.006))] += (k % 2 ? -0.5 : 0.5) * Math.pow(0.72, k);
    }
    return b;
  }
  // gentle limiter of last resort: straight up to 0.55, then bends, and can never pass 0.84
  function clipCurve() {
    const n = 4097, c = new Float32Array(n), k = 0.55, top = 0.88;
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a <= k ? a : k + (top - k) * Math.tanh((a - k) / (top - k))); }
    return c;
  }
  function wave(amps) {   // a periodic wave from harmonic levels, with random phases so it is not a spike
    const n = amps.length + 1, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) { const ph = rnd(0, TAU); re[k] = amps[k - 1] * Math.cos(ph); im[k] = amps[k - 1] * Math.sin(ph); }
    return ctx.createPeriodicWave(re, im);
  }

  /* ---------- small node helpers ---------- */
  const G = (v) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const F = (ty, f, q) => { const n = ctx.createBiquadFilter(); n.type = ty; n.frequency.value = f; n.Q.value = q; return n; };
  const M = (ty, f, q) => { const n = F(ty, f, q); n.channelCount = 1; n.channelCountMode = 'explicit'; return n; };   // the same filter, folding stereo noise to one point
  const P = (v) => { if (!panOK) return G(1); const n = ctx.createStereoPanner(); n.pan.value = clamp(v, -1, 1); return n; };
  const O = (ty, f) => { const o = ctx.createOscillator(); if (typeof ty === 'string') o.type = ty; else o.setPeriodicWave(ty); o.frequency.value = f; o.start(); return o; };
  const N = (kind) => { const s = ctx.createBufferSource(); s.buffer = noise(kind); s.loop = true; s.start(0, Math.random() * 2.5); return s; };
  const X = () => { const s = ctx.createBufferSource(); s.buffer = dense(); s.loop = true; s.start(0, Math.random() * 2.5); return s; };
  const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };
  const compressor = (thr, knee, ratio, att, rel) => { const n = ctx.createDynamicsCompressor(); n.threshold.value = thr; n.knee.value = knee; n.ratio.value = ratio; n.attack.value = att; n.release.value = rel; return n; };
  // drift(seconds, depth, param, depth, param ...): one slow random curve, `seconds` long, added to each param at its depth
  function drift(seconds, ...pairs) {
    const s = ctx.createBufferSource(); s.buffer = curve(); s.loop = true; s.playbackRate.value = s.buffer.duration / seconds;
    for (let i = 0; i < pairs.length; i += 2) chain(s, G(pairs[i]), pairs[i + 1]);
    s.start(0, Math.random() * s.buffer.duration); return s;
  }
  const resume = () => { try { const p = ctx.resume && ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not allowed yet */ } };
  // sound must never take the film down with it: a failed cue is reported once and skipped; if it keeps failing, or a frame fails, sound switches itself off
  const fail = (e) => { try { console.warn('audio off:', e); } catch (x) { /* no console */ } try { ctx.close(); } catch (x) { /* already closed */ } ctx = null; };
  const oops = (e) => { if (++errors > 3) fail(e); else if (errors === 1) { try { console.warn('audio cue failed:', e); } catch (x) { /* no console */ } } };
  // how many one-shot voices are sounding (or already scheduled) right now
  function voices(t) { for (let i = live.length - 1; i >= 0; i--) if (live[i] <= t) { live[i] = live[live.length - 1]; live.pop(); } return live.length; }

  /* ---------- start ---------- */
  A.init = () => {
    if (headless) return;
    if (ctx) { if (ctx.state !== 'running' && ctx.state !== 'closed') resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { ctx = new AC(); } catch (e) { ctx = null; return; }
    try {
      sr = ctx.sampleRate; panOK = !!ctx.createStereoPanner;
      const shaper = ctx.createWaveShaper(); shaper.curve = clipCurve();
      master = G(muted ? 0 : 1);
      // the two compressors add about 7.5 dB of make-up between them, which is what lifts the quiet beds; levels above are set with that in mind
      chain(master, compressor(-18, 10, 3, 0.006, 0.2), compressor(-4, 0, 20, 0.001, 0.08), G(0.94), shaper, ctx.destination);
      dry = G(1); dry.connect(master);
      const room = ctx.createConvolver(); verbIn = G(1); verbIn.channelCount = 1; verbIn.channelCountMode = 'explicit';   // the room hears one source and answers in stereo
      chain(verbIn, room, G(4), master);
      bedBus = G(1); bedBus.connect(dry); chain(bedBus, G(0.12), verbIn);
      // The first tap should not wait for sound. Everything generated is made in idle moments just after it, one piece per turn, in the order
      // the opening needs it. A cue that arrives sooner makes what it needs on the spot; the room simply joins a fraction of a second late.
      let ir; const jobs = [clicks, curve, () => noise('white'), () => noise('pink', 1), () => noise('pink', 1), () => { ir = impulse(); }, () => { room.buffer = ir; }, tap, () => dense(230), () => dense(230), () => dense(230), embers];
      const next = () => { if (!ctx || !jobs.length) return; try { jobs.shift()(); } catch (e) { return; } setTimeout(next, 16); };
      setTimeout(next, 0);
    } catch (e) { fail(e); return; }
    if (ctx.state !== 'running') resume();
    A.ready = true;
  };

  /* ---------- one-shots ---------- */
  const sendTo = (lv) => sends[lv] || (sends[lv] = (() => { const g = G(lv); g.connect(verbIn); return g; })());
  // a pre-rendered hit: one source, one gain, one panner
  function shot(buffers, at, gain, rate, pan, sendLv) {
    if (voices(ctx.currentTime) >= VOICES) return;
    const s = ctx.createBufferSource(); s.buffer = buffers[(Math.random() * buffers.length) | 0]; s.playbackRate.value = rate;
    const out = chain(s, G(gain), P(pan)); out.connect(dry); out.connect(sendTo(sendLv));
    s.onended = () => { try { out.disconnect(); } catch (e) { /* gone */ } };
    s.start(at); live.push(at + s.buffer.duration / rate + 0.01);
  }
  // rough make-up for a noise layer, so `g` stays close to the peak it produces whatever the filter lets through
  function makeup(l) {
    const f = Math.sqrt(l.f * (l.f2 || l.f1 || l.f)), ty = l.ty || 'bandpass', q = l.q ?? 1, e = Math.sqrt(1 + 1 / (4 * q * q));
    const lo = ty === 'lowpass' ? 20 : ty === 'highpass' ? f : f * (e - 0.5 / q), hi = ty === 'lowpass' ? f : ty === 'highpass' ? 20000 : f * (e + 0.5 / q);
    const part = l.src === 'p' ? Math.log(Math.max(1.05, hi / Math.max(20, lo))) / Math.log(1000) : Math.max(50, hi - lo) / 20000;
    return (l.w ? 1 : 1.41) * 1.33 / Math.sqrt(clamp(part, 0.003, 1));
  }
  function glide(param, l, det, t, te, tv) {
    const hz = (f) => clamp(f * det, 16, sr * 0.45);
    param.setValueAtTime(hz(l.f), t);
    if (l.f1) { param.exponentialRampToValueAtTime(hz(l.f1), l.ft ? Math.min(te, t + l.ft * tv) : te); if (l.f2) param.exponentialRampToValueAtTime(hz(l.f2), te); }
  }
  function layer(l, v) {
    const tv = v.tv, hit = l.k === 'i', t = v.t0 + (l.at || 0) * tv, a = hit ? 0 : Math.max(0.0002, l.a * tv), h = (l.h || 0) * tv, te = t + a + h + (hit ? Math.min(.45, l.d) : l.d) * tv;
    const det = v.det * cents(rnd(-.15, .15) * v.pv); let pk = l.g * rnd(.88, 1.06), src, node;
    if (hit) {   // the ring and its length come from the filter itself: Q = d * f / 2.2 dies by 60 dB in d seconds
      const f = clamp(l.f * det, 16, sr * 0.45), q = clamp((te - t) * f / 2.2, 1, 150);
      src = ctx.createBufferSource(); src.buffer = tap(); node = F('bandpass', f, q); glide(node.frequency, l, det, t, te, tv); src.connect(node); src.start(t);
      pk *= q * sr / (TAU * f);   // a narrow filter passes little of an impulse: bring the ring back up to g
    } else if (l.k === 't') {
      src = ctx.createOscillator(); src.type = l.ty || 'sine'; glide(src.frequency, l, det, t, te, tv); node = src;
      if (l.bp) node = chain(node, F('bandpass', clamp(l.bp[0] * v.det, 30, sr * 0.45), l.bp[1]));
      if (l.lp) node = chain(node, F('lowpass', clamp(l.lp * v.det, 30, sr * 0.45), 0.7));
      src.start(t);
    } else {
      src = ctx.createBufferSource(); src.loop = true;
      if (l.k === 'x') { src.buffer = dense(); src.playbackRate.setValueAtTime((l.r || 1) * v.rate, t); if (l.r1) src.playbackRate.exponentialRampToValueAtTime(l.r1 * v.rate, te); }
      else { src.buffer = noise(l.src === 'p' ? 'pink' : 'white'); pk *= makeup(l); }
      node = F(l.ty || 'bandpass', 1000, l.q ?? 1); glide(node.frequency, l, det, t, te, tv);
      if (!l.w) { node.channelCount = 1; node.channelCountMode = 'explicit'; }   // a point in space, not a cloud
      src.connect(node); src.start(t, Math.random() * (src.buffer.duration - 0.1));
    }
    src.stop(te + 0.04);
    if (l.am) {   // tremolo
      const m = G(1 - l.am[1] / 2), o = ctx.createOscillator(); o.type = l.am[3] || 'sine';
      o.frequency.setValueAtTime(l.am[0] * rnd(.9, 1.1), t); if (l.am[2]) o.frequency.exponentialRampToValueAtTime(l.am[2], te);
      chain(o, G(l.am[1] / 2), m.gain); node.connect(m); node = m; o.start(t); o.stop(te + 0.04);
    }
    const g = G(0), e = g.gain;
    if (hit) { e.setValueAtTime(pk, t); e.setValueAtTime(pk, te); }
    else { if (l.ac === 'exp') { e.setValueAtTime(pk * 0.012, t); e.exponentialRampToValueAtTime(pk, t + a); } else { e.setValueAtTime(0, t); e.linearRampToValueAtTime(pk, t + a); }
      if (h) e.setValueAtTime(pk, t + a + h);
      e.exponentialRampToValueAtTime(pk * 0.001, te); }
    e.linearRampToValueAtTime(0, te + 0.012);
    node.connect(g);
    if (l.p && panOK) {   // this layer travels across the picture by itself
      const p = ctx.createStereoPanner(); p.pan.setValueAtTime(clamp(v.pan + l.p[0] * v.dir, -1, 1), t); p.pan.linearRampToValueAtTime(clamp(v.pan + l.p[1] * v.dir, -1, 1), te);
      if (!v.wide) { v.wide = G(v.gain); v.wide.connect(dry); v.wide.connect(v.send); }
      chain(g, p, v.wide);
    } else g.connect(v.bus);
    if (te >= v.end) { v.end = te + 0.06; v.last = src; }
  }
  A.sfx = (name, o) => {
    if (!ctx || muted || A.quiet || A.weight < 0.25 || stuck > 0.3 || !own(SFX, name)) return;
    try {
      o = o || {}; const rec = SFX[name], mix = MIX[name] || { lv: 1, send: .15, pv: 60, tv: .1, cap: 3 }, now = Math.max(ctx.currentTime, WARM);
      const light = rec[0].k === 'c' || name === 'tick' || name === 'pop'; if (voices(now) >= (light ? VOICES : VOICES * 2)) return;
      // the same sound many times in one instant would add up to one loud one: let a few through, a few ms apart, and drop the rest
      let t0 = now + clamp(num(o.delay, 0), 0, 60), near = 0, same = false; const seen = recent[name] || (recent[name] = []);
      let k = 0; for (const x of seen) if (x > now - 0.1) seen[k++] = x; seen.length = k;
      for (const x of seen) { const dx = Math.abs(x - t0); if (dx < 0.06) near++; if (dx < 0.004) same = true; }
      if (near >= mix.cap) return; if (same) t0 += rnd(0.004, 0.028); seen.push(t0);
      const gain = clamp(num(o.gain, 1), 0, 3) * clamp(num(A.weight, 1), 0, 1) * mix.lv * rnd(.86, 1), rate = clamp(num(o.rate, 1) || 1, 0.1, 8), pan = clamp(num(o.pan, 0) + rnd(-.07, .07), -1, 1);
      if (rec[0].k === 'c') { shot(clicks(), t0, CLICK * rec[0].g * gain, rate * rnd(.92, 1.1), pan, mix.send); return; }
      const v = { t0, rate, gain, pan, det: rate * cents(rnd(-1, 1) * mix.pv), pv: mix.pv, tv: Math.pow(2, rnd(-1, 1) * mix.tv), dir: Math.random() < .5 ? -1 : 1, end: t0, last: null, wide: null, bus: G(gain), send: sendTo(mix.send) };
      const out = chain(v.bus, P(pan)); out.connect(dry); out.connect(v.send);
      for (const l of rec) layer(l, v);
      if (v.last) v.last.onended = () => { try { out.disconnect(); if (v.wide) v.wide.disconnect(); } catch (e) { /* gone */ } };
      live.push(v.end);
    } catch (e) { oops(e); }
  };

  /* ---------- beds ---------- */
  // each builder wires its sources into `m` and lists everything that must be stopped later in `S`
  const BED = {
    // mains and transformer hum of 1940s equipment: 60 Hz with a strong second harmonic, two units a hair apart so every harmonic beats at its own slow rate, rectifier buzz, valve hiss
    hum(m, S) {
      const w = wave([.3, 1, .5, .65, .34, .46, .26, .34, .2, .24, .13, .18, .09, .12, .06, .09]), a = O(w, 60), b = O(w, 60.13), z = O('sawtooth', 119.9), zg = G(.5), h = N('white');
      chain(a, G(.66), P(-.4), m); chain(b, G(.3), P(.4), m); chain(z, F('bandpass', 880, 1.1), zg, m); chain(h, F('bandpass', 3600, .5), G(.012), m);
      S.push(a, b, z, h, drift(17, .2, zg.gain), drift(29, .12, m.gain));
    },
    // the counter saturated: its own clicks, far too many to count, inside a rush of air with weight underneath
    roar(m, S) {
      const p = N('pink'), x = X(), w = N('white'), rush = F('bandpass', 900, .5);
      chain(p, rush, G(1), m); chain(p, M('lowpass', 320, .7), G(.6), m); chain(x, F('highpass', 800, .7), G(.8), m); chain(w, F('highpass', 4500, .7), G(.1), m);
      S.push(p, x, w, drift(7, 500, rush.detune), drift(1.9, .14, m.gain));
    },
    // cold air in a large hall: a low band that gusts, pitch and level rising together, a thin whistle from the window slit, a draught along the floor
    wind(m, S) {
      const p = N('pink'), w = N('white'), b1 = F('bandpass', 420, 1.2), g1 = G(.9), b2 = M('bandpass', 1280, 3.5), g2 = G(.28), g3 = G(.07);
      chain(p, b1, g1, m); chain(p, b2, g2, P(.3), m); chain(p, M('lowpass', 120, .7), G(.17), m); chain(w, F('highpass', 5500, .7), g3, m);
      S.push(p, w, drift(21, 650, b1.detune, .42, g1.gain, .04, g3.gain), drift(13, 800, b2.detune, .16, g2.gain), drift(37, .14, m.gain));
    },
    // the tone of a big empty room: low air, two narrow room modes that swell and fade by themselves, and a trace of presence higher up
    room(m, S) {
      const p = N('pink');
      chain(p, M('lowpass', 240, .5), G(.7), m); chain(p, M('bandpass', 63, 14), G(1), m); chain(p, F('bandpass', 108, 16), G(.7), m); chain(p, F('bandpass', 187, 12), G(.7), m);
      chain(p, F('bandpass', 520, .6), G(.4), m); chain(p, F('bandpass', 2300, .4), G(.4), m);
      S.push(p, drift(27, .18, m.gain));
    },
    // embers: a soft hiss and a low breath. The pops are placed one by one in frame().
    crackle(m, S) {
      const w = N('white'), p = N('pink');
      chain(w, F('bandpass', 4200, .5), G(.3), m); chain(p, M('lowpass', 200, .7), G(.14), m);
      S.push(w, p, drift(6, .35, m.gain));
    },
    // a data hall: a wall of fan air, two fan rows whose blade tones beat against each other, and a compressor throbbing underneath
    machine(m, S) {
      const p = N('pink'), w = N('white'), air = F('lowpass', 2400, .6), fw = wave([1, .5, .22, .3, .08, .06, .12]), f1 = O(fw, 147), f2 = O(fw, 147.6), c = O('sawtooth', 50), cg = G(.16), lfo = O('sine', 1.3), tone = G(.09);
      chain(p, F('highpass', 170, .7), air, G(1), m); chain(w, F('bandpass', 5200, .7), G(.08), m);
      chain(f1, P(-.5), tone, m); chain(f2, G(.6), P(.5), tone); chain(c, F('lowpass', 180, .8), cg, m); chain(lfo, G(.06), cg.gain);
      S.push(p, w, f1, f2, c, lfo, drift(15, 350, air.detune), drift(23, .16, m.gain, .03, tone.gain));
    },
    // water moving: a wash, three narrow bands that wander quickly (the trickle), a little spray. Single drips are placed in frame().
    water(m, S) {
      const p = N('pink'), w = N('white'), body = F('bandpass', 650, .8), t1 = F('bandpass', 1350, 9), t2 = F('bandpass', 2250, 11), t3 = F('bandpass', 860, 7), sp = G(.06);
      chain(p, body, G(.8), m); chain(w, t1, G(.5), m); chain(w, t2, G(.4), m); chain(w, t3, G(.5), m); chain(w, F('highpass', 5200, .7), sp, m);
      S.push(p, w, drift(5, 450, body.detune, .03, sp.gain), drift(1.3, 1000, t1.detune), drift(1.9, 800, t2.detune), drift(2.6, 900, t3.detune), drift(11, .25, m.gain));
    },
    // the Geiger counter past the point where single clicks can be told apart
    _dense(m, S, b) { const x = X(); chain(x, F('highpass', 1100, .7), m); S.push(x); b.speed = x.playbackRate; },
  };
  function bedOn(name) {
    const b = bed[name] = { out: G(0), S: [], idle: 0, speed: null }, m = G(1);
    m.connect(b.out); b.out.connect(bedBus); BED[name](m, b.S, b);
  }
  function bedOff(name) {
    const b = bed[name]; delete bed[name];
    for (const s of b.S) { try { s.stop(); } catch (e) { /* never started */ } } try { b.out.disconnect(); } catch (e) { /* gone */ }
  }
  // Poisson arrivals on the audio clock. `st.need` is how much of the next wait is left, in events, so a change of rate takes hold at once.
  function poisson(st, rate, now, gap, fire) {
    const end = now + LOOK; let at = Math.max(st.at, now, WARM), n = 0;
    while (at < end && n < 10) { const wait = st.need / rate; if (at + wait >= end) { st.need -= (end - at) * rate; break; } at += Math.max(wait, gap); st.need = -Math.log(1 - Math.random()); fire(at); n++; }
    st.at = Math.max(at, end);
  }

  A.set = (m) => {
    if (!ctx || A.quiet || !m) return;
    for (const k in m) want[k] = Math.max(want[k] || 0, num(m[k], 0) * (k === 'geiger' ? 1 : A.weight));
    if (m.geiger != null) want.geigerW = Math.max(want.geigerW || 0, A.weight);
  };
  A.frame = (dt) => {
    if (ctx) {
      try {
        dt = dt > 0 ? Math.min(dt, 0.1) : 0;
        const t = ctx.currentTime, on = !muted && !A.quiet, k = 1 - Math.exp(-3 * dt);
        if (t === lastT) stuck += dt; else { stuck = 0; lastT = t; }   // a suspended context: its clock stands still, and one-shots are dropped rather than queued up for later
        // if frames stop coming (a hidden tab), the beds fade by themselves after a couple of seconds
        if (t - armed > 0.25 || t < armed) { armed = t; const g = bedBus.gain; g.cancelScheduledValues(t); g.setTargetAtTime(1, t, 0.12); g.setTargetAtTime(0, t + 2.5, 0.4); }
        // Geiger counter. Up to about 40 a second every click is placed by itself; from there to about 140 the single clicks thin out
        // and give way to the dense texture, and past that the roar comes up under it. No step anywhere, and no machine gun.
        const rate = on ? clamp((want.geiger || 0) * (want.geigerW || 0), 0, 5000) : 0;
        blend += (ss(42, 140, rate) - blend) * (1 - Math.exp(-9 * dt));
        if (rate > 0.05 && blend < 0.995) {
          const amp = CLICK * Math.pow(Math.min(1, 9 / rate), .18) * Math.cos(blend * Math.PI / 2), C = clicks();
          poisson(geiger, rate * (1 - .6 * blend), t, .0025, (at) => shot(C, at, amp * rnd(.55, .9), rnd(.88, 1.16), rnd(-.2, .2), .06));
        }
        have._dense = blend < 0.002 ? 0 : Math.sin(blend * Math.PI / 2) * (.45 + .55 * clamp(Math.log(rate / 140) / Math.log(3.5), 0, 1));
        if (bed._dense) bed._dense.speed.setTargetAtTime(.85 + .45 * ss(60, 500, rate), t, 0.2);
        const auto = .8 * ss(90, 420, rate);
        for (const name of BEDS) {
          if (name !== '_dense') { const goal = on ? clamp(Math.max(want[name] || 0, name === 'roar' ? auto : 0), 0, 1) : 0; have[name] += (goal - have[name]) * k; if (goal === 0 && have[name] < 0.002) have[name] = 0; }
          const b = bed[name];
          if (have[name] > 0) { if (!b) bedOn(name); bed[name].idle = 0; bed[name].out.gain.setTargetAtTime(have[name] * LEVEL[name], t, 0.06); }
          else if (b) { b.out.gain.setTargetAtTime(0, t, 0.03); if ((b.idle += dt) > 0.5) bedOff(name); }
        }
        // embers: sparse pops, most of them small, now and then a quick run of two or three
        const cr = on ? have.crackle : 0;
        if (cr > 0.02) { const E = embers(); poisson(pops, .8 + 6 * cr, t, .004, (at) => {
          const g = EMBER * (.12 + .88 * Math.pow(Math.random(), 2.5)) * (.45 + .55 * cr);
          shot(E, at, g, rnd(.6, 1.9), rnd(-.7, .7), .12);
          if (Math.random() < .14) for (let i = 1 + ((Math.random() * 3) | 0), d = 0; i > 0; i--) shot(E, at + (d += rnd(.02, .07)), g * rnd(.3, .7), rnd(.9, 2.2), rnd(-.7, .7), .12);
        }); }
        // water: single drips over the wash
        const wa = on ? have.water : 0;
        if (wa > 0.02) poisson(drips, .7 + 2.6 * wa, t, .03, (at) => {
          if (voices(t) >= VOICES) return;
          const f = rnd(480, 1500), o = ctx.createOscillator(), g = G(0), out = chain(o, g, P(rnd(-.6, .6))), len = rnd(.05, .09);
          o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(f * rnd(1.35, 1.9), at + rnd(.03, .05));
          g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(PLIP * rnd(.3, 1) * wa, at + .003); g.gain.exponentialRampToValueAtTime(.00002, at + len);
          out.connect(dry); out.connect(sendTo(.3)); o.onended = () => { try { out.disconnect(); } catch (e) { /* gone */ } };
          o.start(at); o.stop(at + len + .01); live.push(at + len);
        });
      } catch (e) { fail(e); }
    }
    for (const k in want) want[k] = 0;
  };
  A.toggle = () => { muted = !muted; A.muted = muted; if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.03); return muted; };
  return A;
}
