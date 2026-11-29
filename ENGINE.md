# Presentation engine: contract

A film-like interactive talk that runs in a browser: Three.js (r187, WebGL2), one HTML file plus one bundled JS file. The viewer taps to advance one beat at a time, or presses Auto. A talk is a sequence of worlds; each world is one scene module with a few beats. Read this whole file before writing a scene, then the brief for your world in PLAN.md.

## The look
Low-key, cinematic, physical. Dark worlds with real light in them: light direction, atmosphere, depth, material variation, motion on several time scales (slow camera drift, the main action, ambient particles). One hot accent colour runs through every world of a talk (`HOT` in shader code, `--hot` in index.html, `PAL.hot` in kit.js: change all three to re-brand a talk). Everything else in a world is neutral or cool. Type is Bricolage Grotesque (display) and JetBrains Mono (labels); both are loaded for you.

The bar: every frame should look like a still from a film, not a tech demo. If a screenshot looks flat, empty, noisy or like default Three.js, it is not done.

## Hard rules
- Edit only the files your brief names. Never edit `src/engine/*`, `src/content.js`, `index.html`, `tools/*` or another agent's files. If the engine blocks you, work around it inside your own file and say so in your final report.
- Facts are fixed. The copy, numbers and sources live in `src/content.js` and appear as DOM text over your world; you do not write copy. In-world text (labels, numerals) may only show values your brief lists. Never invent a number, date, name or quote. If you show an illustrative readout that is not a sourced figure, put the word "illustration" next to it.
- No people's likenesses, no logos, no real photos, no external assets, no network requests. Everything is generated in code.
- Be original. Do not imitate another deck or film. These devices belong to another work and are off limits: a slide that edits itself, a tower or stack of slides, a paper boat or open ocean, dominoes, a calendar wall, lanterns, the Earth from space, an archery target, a split view of two bays, split-flap tiles, folding or tearing paper, a water wave wipe.
- Writing rules for any text you put on screen (HUD lines, labels): plain words, short, no em dashes, no hype, sentence case.

## A scene module
File `src/scenes/<id>.js`, default export. File name = scene id. See `src/scenes/probe.js` (built-in materials, lights, instancing) and `src/scenes/title.js` (one full-screen shader) for working examples.

```js
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, lerp, clamp, ease, damp, rng, GLSL, PAL } from '../engine/kit.js';

export default {
  id: 'court', title: 'Chicago, 1942',
  enterWith: 'fade',                       // set what your brief says
  grade: { bloom: 0.6, vignette: 0.45 },   // optional finishing settings, see below
  // one entry per beat in CONTENT[id], in order. You add only timing (and optionally a static `hud` string).
  beats: CONTENT.court.map((c, i) => ({ ...c, ...[{ delay: 0.2, dur: 4, hold: 4 }, { dur: 7, hold: 3 }][i] })),
  create(ctx) {                            // may be async
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
    return {
      scene, camera,                       // the engine renders these for you, or define render(target, s) yourself
      enter(s) {},                         // called every time the scene starts or is seeked: reset ALL accumulated state here
      update(s, dt) {},                    // every frame: move things from the state `s`
      resize(w, h, aspect) {}, exit(s) {}, // optional
      pointer(type, x, y, s) {},           // optional: 'down' | 'move' | 'up', x and y in 0..1. Return true on 'down' to capture the drag.
    };
  },
};
```

### State `s` (read it, do not replace it)
- `s.beat` current beat index. `s.p[i]` progress 0..1 of beat i: it runs 0 to 1 over that beat's `dur` after its `delay`, stays 1 afterwards, and falls back to 0 if the viewer steps back. Drive each beat's animation from `s.p[i]` (apply your own easing) so stepping back just works.
- `s.bt` seconds since the current beat began. `s.t` seconds since the scene was entered. `s.enter` 0..1 while the transition into this scene runs, then 1.
- `s.w`, `s.h` render size in pixels, `s.aspect`, `s.portrait` (true on phones held upright), `s.mobile`, `s.q` (quality 1, 0.84, 0.7, 0.58: lower means the device is struggling).
- `s.hud = 'line one\n<b>bright</b> <i>hot</i>'` set this every frame in update to show the small mono readout at top left. `<b>` is bright, `<i>` is hot orange. Leave it unset for none.
- Beat timing: `delay` (default 0), `dur` (default 2.5), `hold` (default 5.5), all seconds. Autoplay waits delay + dur + hold. Aim for 7 to 12 seconds per beat in total unless your brief says otherwise.

Determinism matters: the test rig jumps to any moment by calling `enter(s)` and then stepping `update` at 1/60 s. Anything you integrate over time (positions, counters, random walks) must be reset in `enter`. Use `rng(seed)` from the kit, never `Math.random()` for anything visible.

### What `ctx` gives you
- `ctx.renderer` (THREE.WebGLRenderer, shadow maps on, PCF soft), `ctx.THREE`, `ctx.mobile`, `ctx.headless`.
- `ctx.pass(fragBody, uniforms, opts)`: a full-screen shader pass. Write classic GLSL (`gl_FragColor`, `texture2D`). `varying vec2 vUv` and everything in `GLSL.noise` and `GLSL.color` are already declared. Returns `{ u, render(target) }`; set `u.name.value`.
- `ctx.target({ w, h, depth, samples })`: a render target (half-float when the device allows) at the stage size by default.
- `ctx.text(lines, opts)`: draws text to a canvas texture for in-world type. `lines` is a string or `[{ text, size, weight, font: 'display' | 'mono', color }]`; `opts` `{ align, pad, bg }`. Returns `{ texture, aspect, redraw(lines) }`.
- `ctx.label(text, { hot, align })`: a crisp DOM label pinned to a 3D point. Call `label.at(vec3, camera, alpha)` every frame you want it visible. `align`: default (to the right and above), `'in'`, `'cap'`, `'center'`. Use sparingly.
- `ctx.flash(0..1)`: a brief warm exposure flash on the whole frame.
- `ctx.audio.set({ geiger: clicksPerSecond, hum, roar, wind, room, crackle, machine, water })`: continuous beds, 0..1, set every frame while you want them. `ctx.audio.sfx(name, { gain, rate, pan, delay })`: one-shots. Names: click, tick, type, clack, switch, thunk, boom, sub, whoosh, riser, ping, glass, paper, sizzle, creak, pop, shimmer, drop, rope. Fire a one-shot when a value crosses a threshold, not every frame. Sound is silent in the test rig; just place the cues well.
- From `kit.js`: `frame(camera, s, { fov, x, y, px, py })` sets fov and shifts the picture so your subject clears the copy (see below). `GLSL.noise` (hash11/12/13/22/33, vnoise 2D and 3D, fbm 2D and 3D, curl), `GLSL.color` (toLin, toSrgb, luma, HOT, BONE, INK), `ease.*`, `ss`, `lerp`, `clamp`, `remap`, `damp(rate, dt)`, `rng(seed)`, `PAL`, `FONT`.

### Colour and light
- You render into a linear, unclamped (HDR) buffer. Do not tone map or sRGB-encode in your shaders; the finishing pass does it. Values above about 1 bloom, so make emitters bright (3 to 12) and everything else physically dim.
- Built-in Three materials and lights work as usual. Custom shaders: use `THREE.ShaderMaterial` with classic GLSL (`varying`, `gl_FragColor`, `texture2D`); Three adds `position`, `normal`, `uv`, `instanceMatrix` (under `#ifdef USE_INSTANCING`), the matrices and `cameraPosition` for you. Convert hex colours to linear in shaders (`toLin`) or pass `new THREE.Color(hex)` uniforms.
- The stage buffer has 4x MSAA on desktop. Leave renderer state as you found it (autoClear true, no scissor).
- `grade` (all optional): `exposure` 1, `bloom` 0.5, `threshold` 0.9, `halation` 0.18 (warm wide glow), `ca` 0.0012 (lens fringe), `contrast` 1.06, `sat` 1, `vignette` 0.42, `grain` 0.04, `lift` [r,g,b], `gain` [r,g,b], `tone` 'aces' | 'agx' | 'none'.

### Where the copy sits (keep your subject out of it)
DOM text is drawn over your world in bone white, with a soft dark gradient behind it.
- Landscape: kicker, headline and body fill the bottom-left: roughly the left 55% of the width, lower 60% of the height. A small readout sits top-left. Put your subject in the right half or the upper band. Keep the bottom-left dark to mid-dark.
- Portrait (390x844 phone): copy fills the bottom half. Your subject lives in the top 45%.
- `frame(camera, s)` does the shift for a camera looking at its subject: by default it pushes the subject 13% right and 3% up in landscape, and 19% up in portrait, and widens the fov in portrait so the same width stays in view. Tune with `{ x, y, px, py, fov }`.
- One beat in the film is centred (`center: true`, the title). Yours are not unless content.js says so.

### Performance budget
Must hold 60 fps on a laptop and 30 fps on a recent phone (about 1.7 megapixels).
- Do motion in the vertex shader from uniforms where you can. No per-frame JS loops over more than about 20,000 items.
- Up to about 60,000 instances or 150,000 points on screen; halve on `ctx.mobile`.
- Full-screen ray marching: at most 48 steps on desktop and 24 on mobile, and prefer analytic tricks. At most two shadow maps, 2048 or smaller.
- Dispose nothing by hand; the engine keeps scenes alive.

## Dev loop: look at your work
The rig renders any moment of your scene headlessly (software GL, so it is slow: stay at 640x360 while iterating).

```
tools/shot <id> 0:0.5 0:4 1:3 2:6            # <beat>:<seconds into that beat>, earlier beats are played to their end first
tools/shot <id> --size 390x844 0:4 1:3        # phone
tools/shot <id> --size 1280x720 1:3           # final check at full size
tools/shot <prevId>,<id> --trans <id>:0.3,0.6 # the transition into your scene (fade unless a name is given as a third part)
```
It prints console and shader errors and writes PNGs plus one contact sheet to `/tmp/gc-shots/<id>/` (`sheet-640x360.jpg`). Read the sheet with the Read tool. Run it with a Bash timeout of 300000 ms: shots queue behind other agents.

Work in rounds. After each sheet, name the three weakest things you see and fix them. Do at least four rounds, and check every beat at its start, middle and end, in landscape and portrait. Also check that stepping forward leaves each beat in a good resting state (shoot at a large time such as `1:20`).

## When you finish
If you are a subagent, reply with a report of at most 120 words: files written, what each beat shows, every in-world text or number you put on screen, any engine problem you hit. No code in the report.

## The camera operator and focus (engine/camera.js)
With the camera cut switched on (`window.GC_CAMERA = 1` in index.html, or `?cam=1`), the engine operates every scene that exposes a perspective `camera`: after your `update` it adds a slow push, arc or crane that runs through the whole beat (a different move each beat), a little handheld drift, and it restores your own camera before the next `update`, so your code never sees its changes. Tune it per world in the `CAMS` table: `arc` and `crane` in degrees, `push` as a fraction of the distance to the subject, `hand`, `pivot` (distance to the subject when the automatic guess is wrong), and `dof` 0 to 1 for depth of field with `focus: [x, y]` (where the subject sits on screen, y up; `focusP` for portrait) and per-beat overrides in `beats: { 1: { dof, focus } }`. Depth of field only works for scenes that render their geometry into the engine's target; keep it off for wide landscapes, flat graphics, anything whose count or text must stay crisp, and scenes that already do their own focus work.

## The frame around the picture (engine/ui.js, index.html)
The DOM layer shows, per beat: kicker, optional big number, headline, body, a confidence chip (Confirmed, Supported, My read) with the reason and source links, a small readout top left, progress ticks, and a Sources panel listing every beat's sources. On wide screens the picture is letterboxed with a chapter line in the top band; controls fade when the pointer rests. Scenes do not touch any of this.

## Whole-film tools
```
tools/build.sh                                          # dist/ (plain) and dist-cam/ (camera cut)
node tools/sweep.mjs 1280x720 0.5 /tmp/sweep            # every beat of the film, errors per beat, contact sheets (GC_CAM=1 for the camera cut)
node tools/sweep.mjs 390x844 1 /tmp/sweep-phone
node tools/live.mjs <built index.html> 1000x600 /tmp/live 600 0.6   # plays it like a viewer, real loop and transitions, reports errors
```
A film ships as two files, `index.html` and `app.js`. Hosting rules that matter: fonts come from the Google Fonts stylesheet link, no other network requests, no remote images, sound only after a tap or key, size the page with `html,body{height:100%}`.
