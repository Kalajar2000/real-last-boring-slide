---
name: "interactive-presentation"
description: "Use when Santi wants any topic, text or research turned into a presentation like Going Critical: it researches, writes sourced copy, builds the 3D worlds, cuts, camera and sound, and publishes the link."
---

# Interactive presentation

This skill makes the whole presentation, start to finish, from any topic, text or research. It is not a styling pass. Every run produces a complete, new presentation: the point, the sourced copy, a set of 3D worlds built for that topic, the cuts between them, a camera that keeps moving, depth of field, sound, and a published link.

The reference for the level is "Going Critical: camera cut" (12 worlds, 29 beats), built 29 Nov 2026. Each new presentation gets its own concept and its own worlds. Only the engine is reused.

Done means: it plays end to end by tap and by Auto, every beat renders with no console errors at 1280x720 and 390x844, every number on screen has a source, and Santi has a link.

## Step 0. Ask before building (one message, three questions)

1. **Where it goes.** The presentation itself: a Claude artifact link (default) or the HTML files. The written script with sources: here in chat, Notion, or PDF. Ask every run, never assume.
2. **Size.** Offer tiers and name the cost:
   - Short: 5 to 6 worlds, 12 to 15 beats. Built in this session, no subagents.
   - Standard: 8 worlds, about 20 beats. Built in this session, one world at a time.
   - Full: 12 worlds, about 29 beats, built in parallel by subagents. Heavy: in the first build each world's subagent used roughly 470,000 to 530,000 tokens, and 13 at once ran into Santi's usage limit. Only on an explicit yes in this run, and say this number first.
3. **The material.** Which topic, text or research, who the audience is, and what he wants them to do at the end.

If he has already answered any of these, do not ask again.

## Step 1. The point and the copy

A presentation with no point gets no worlds.

- If he gave only a topic, research it first: search, open the sources, collect the facts and figures with their links.
- Find the one point and the ask at the end (who should do what by when). If the point is unclear, run the point-core questions first.
- Break it into chapters (one per world) and beats (one claim each). Every beat has: a short kicker, an optional big number, a headline that is a full-sentence claim, one or two plain sentences of body, and a chip with a confidence label, one line on why, and source links.
- Confidence labels: Confirmed (a source states it and others back it), Supported (evidence points this way, single or weak source, or a forecast), My read (own reasoning, including the presentation's central metaphor).
- Sources: every claim that does not come from Santi's own material gets a link and a short exact quote. One quote per source, under 15 words. Open the source before citing it. If sources disagree, show both. Never invent a number, date, name or quote. If a figure cannot be sourced, cut it and tell him.
- Include the strongest case against the point as its own beat.
- Write all copy to his rules: plain words, short sentences, no em dashes, no hype, no stock AI phrases. Run the humanizer on it.
- Put the copy in `src/content.js`, keyed by world id, one entry per beat. From here on the copy is fixed: scene code never edits it.
- Show him the beat list (headline per beat) and get his yes before building worlds. Highlight anything from his material that you plan to leave out and let him decide.

## Step 2. One frame, then the worlds

- Pick one physical frame for the whole presentation: a real place, event or machine that the argument can be read through, the way a 1942 reactor going critical framed the AI talk. It should give the story a measurable quantity (a needle, a counter, a level) that moves. State plainly, as My read, that the frame is an analogy.
- Each world is a different place with its own palette and light, tied to its chapter. One hot accent colour runs through all of them and means the same thing everywhere.
- For each beat decide what visibly changes: something that grows, moves, lights, counts or breaks, in step with the claim. A beat where nothing changes is not a beat.
- Honest pictures: any count, label or scale drawn in a world must be exact (if the copy says 1,596, draw 1,596). Illustrative readouts carry the word "illustration". No people's likenesses, no logos, no photos, no external assets.
- Be original. Do not reuse the worlds of Going Critical for a new topic, and never use another work's devices (a slide that edits itself, a tower of slides, a paper boat on an ocean, dominoes, a calendar wall, lanterns, the Earth from space, an archery target, a split view of two bays, split-flap tiles, folding or tearing paper, a water wave wipe).
- Write the plan as `PLAN.md`: a table (id, title, beats, entering transition) and one brief per world: the place, what each beat shows, the exact in-world text allowed, the readout lines, sound cues, grade. The kit's `examples/going-critical/PLAN.md` shows the level of detail.

## Step 3. Get the engine

The engine is a kit: engine, nine transitions, sound, camera operator, test tools, and the full first presentation as an example. It lives in the GitHub repository `Kalajar2000/interactive-presentation`, with the kit at the repo root. Look for it in this order:

1. That repository: attach it to the session and clone it. Copy the clone to a new working folder and build there, so the repository stays clean. Never push a new presentation into it unless he asks.
2. A zip attached in this conversation (`presentation-kit.zip`, or the older `cinematic-kit.zip`, which is the same thing): unzip it into its own folder and work there.
3. Neither: ask him once to attach `presentation-kit.zip`. If he cannot, rebuild the engine from the appendix below and tell him this adds time.

Then `npm install`, read the kit's `ENGINE.md` fully, and prove the rig works with `tools/shot probe 0:2 1:3` before writing any world.

## Step 4. Build the worlds

One file per world, `src/scenes/<id>.js`, following the contract in `ENGINE.md`. Order: the opening world first (it sets the bar), then the rest in running order, the title card last.

For every world, work in rounds from screenshots, never blind:

- `tools/shot <id> 0:1 0:5 1:2 ...` renders any moment (beat:seconds) and writes a contact sheet. Look at it.
- After each sheet name the three weakest things and fix them. At least four rounds per world.
- Check each beat at its start, middle and end, a late resting frame (for example `1:20`), and phone portrait (`--size 390x844`).
- The subject stays out of the copy area: bottom-left in landscape, bottom half in portrait.
- Drive every animation from the beat progress `s.p[i]` so stepping back works, reset all accumulated state in `enter`, and use the seeded `rng`, never `Math.random`, for anything visible.
- Bar for every frame: it should look like a still from a film. Light with direction, atmosphere and depth, materials with variation, motion on several time scales, emitters bright enough to bloom, everything else dim.
- Budget: 60 fps on a laptop, 30 on a recent phone. Motion in shaders, not in per-frame JavaScript loops over thousands of items.

If Full was chosen: write `ENGINE.md` and `PLAN.md` first, then give each subagent one world and tell it to read both, edit only its own file, iterate from screenshots, and report in under 120 words. Run screenshots through the kit's two-slot lock. Do not start the fan-out without his yes.

## Step 5. Cuts, camera, sound

- **Cuts.** In `src/scenes/index.js` give each world the transition that suits how the story moves into it: scan, push, iris, dots, whip, ripple, flash, ember, burn, or fade. Vary them. Check each with `tools/shot <prev>,<id> --trans <id>:0.3,0.5,0.7:<name>`.
- **Camera.** The camera cut is the default deliverable. In `src/engine/camera.js` add one line per world to `CAMS`: arc and crane in degrees, push as a fraction of subject distance, handheld amount. Small and slow: arcs of 1 to 3 degrees. Turn depth of field on only where there is a clear subject close to the camera, set the focus point on that subject for each beat, and keep it off for wide landscapes, flat graphics and anything whose count or text must stay crisp. Check with `GC_CAM=1 tools/shot ...` that the subject is sharp.
- **Sound.** Every world sets its beds each frame and fires one-shots when something happens (a value crossing a threshold, never every frame). Give the presentation one signature sound that follows its measurable quantity. Sound cannot be checked by ear here: render the sound engine offline, confirm no errors and no clipping, and tell him the mix is untested by ear.
- Set the title in `src/main.js` and the accent colour if it changes.

## Step 6. Check everything, then publish

1. `node tools/sweep.mjs 1280x720 0.5 <dir>` and `node tools/sweep.mjs 390x844 1 <dir>`, with `GC_CAM=1`: every beat, zero errors. Read every contact sheet.
2. `node tools/live.mjs <built index.html> 1000x600 <dir> 600 0.6`: a real play-through with transitions, zero errors, all beats visited in order.
3. Compare every number and name on screen with `src/content.js` and its sources.
4. Open the Sources panel in a screenshot: every beat with a claim is listed.
5. `tools/build.sh`, then publish `dist-cam/` (two files, `index.html` and `app.js`) as a new artifact with the presentation's title. If he asked for both versions, also publish `dist/` as the plain cut.
6. Deliver the script with sources in the place he chose in step 0.

## Step 7. Report

Short, in his style. Lead with the link. Then: what it is (worlds, beats), what was checked, what was not (it has not run on a real phone or been heard), anything left out for him to decide, and how many worlds were cut off or unfinished if usage ran short. Then write the Master Brain session log.

## Appendix. Rebuilding the engine without the kit

Only if the kit cannot be found. Build these modules, bundle with esbuild into one `app.js`, and keep scenes as separate modules.

- **engine.js**: owns the Three.js WebGLRenderer (WebGL2, no tone mapping, shadow maps on), two half-float scene buffers A and B with depth (4x MSAA on desktop) and one composite buffer. A scene module is `{ id, title, enterWith, grade, beats: [{ ...copy, delay, dur, hold }], create(ctx) -> { scene, camera } or { render(target, s) }, plus optional enter, update, resize, exit, pointer }`. Scene state `s`: `beat`, `p[i]` (0 to 1 per beat over its `dur` after `delay`, falls back when stepping back, earlier beats catch up at 3x), `bt`, `t`, `enter`, `w`, `h`, `aspect`, `portrait`, `mobile`, `q`, `hud`. Navigation: next beat, or the next world through its transition (render outgoing to A at half rate, incoming to B, a transition shader mixes them); back uses a short fade; a tap during a transition only speeds it up. Autoplay waits delay + dur + hold. Smooth the frame clock, cap the pixel budget (about 3 megapixels desktop, 1.4 mobile), drop resolution in tiers when frames run slow, pre-compile the next world and all transitions in idle time, fade in from black at start. Deep links `#id-beat`. Wrap scene and transition failures so one bad module cannot stop the presentation.
- **Test rig** (`?headless`): `test.seek(id, beat, seconds)` resets a scene and steps `update` at 1/60 s, playing earlier beats to their end, then draws once; `test.trans(id, p, name)` freezes a transition; `window.ready` when started. Tools: a per-scene screenshot script that bundles only the named scenes, loads fonts locally, prints console and shader errors and builds a contact sheet (render small landscape sizes as a 1280-wide page at reduced pixel ratio so DOM copy keeps true proportions); a sweep over every beat; a live play-through that presses the right arrow.
- **post.js**: bloom (threshold, 5-level down and up chain), halation, anamorphic horizontal streaks from the bright pass, lens fringe, exposure, ACES tone map, sRGB, contrast, saturation, cool-shadow and warm-highlight split tone, lift and gain, vignette, grain sized to resolution, flash, fade, dither. Per-world `grade` values are blended across transitions. Depth of field: a 1x1 buffer holds the smoothed focus distance (median of five depth readings around the subject point), a half-size prefilter stores colour plus circle of confusion (far side blurs less, sharp zone around focus), a 16-tap disc blur weighted by each tap's own blur, mixed into the final pass.
- **kit.js**: easing, `damp`, seeded `rng`, shared GLSL (hashes, value noise, fbm, curl, colour helpers, the accent constant), `pass(frag, uniforms)` for full-screen shaders, `target()`, `textTexture()` for in-world type, `frame(camera, s)` to shift the subject clear of the copy and widen the view in portrait.
- **ui.js and index.html**: DOM copy block with staggered title-card animation, confidence chip with links, readout top left, progress ticks grouped by world, Auto, Sound, Sources and Full buttons, keyboard and swipe, a Sources panel listing every beat, pinned 3D labels placed after the camera operator has moved, letterbox with a chapter line on wide screens, controls that fade when the pointer rests, a dark scrim behind the copy, a two-row control bar in portrait, reduced-motion support, a text-only fallback when WebGL2 is missing.
- **camera.js**: after each scene update, save the scene's camera, then rotate it a few degrees about a pivot in front of it (arc, crane), dolly a few percent, add small handheld rotation, a different move each beat that eases in over about a second; restore the saved camera before the next update.
- **audio.js**: one AudioContext started on the first tap or key, named one-shots and continuous beds built from filtered noise and short tones, a Poisson-timed signature click that blurs into a roar at high rates, a generated reverb, a compressor, per-scene weighting during transitions, silent in headless mode.
- **transitions.js**: each `{ dur, create(ctx) -> { render({ A, B, p, out, time, aspect, w, h }) } }`, equal to A at p = 0 and B at p = 1, HDR preserved.
- Hosting rules: two files, fonts from the Google Fonts stylesheet link, no other network requests, no remote images, sound only after a gesture, `html,body{height:100%}`.