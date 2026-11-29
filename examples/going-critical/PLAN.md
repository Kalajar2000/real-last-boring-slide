# Going Critical: the worlds

Running order, with the transition that brings each one in. Each world is one file, `src/scenes/<id>.js`. Read ENGINE.md first. The exact copy for your beats is in `src/content.js` under your id: read it so your picture and the words say the same thing. Version one of this piece is in `v1/src/` (world.js, beats.js, main.js): you may reuse ideas and maths from it, but the new worlds must look far richer.

| # | id | title | beats | enterWith |
|---|---|---|---|---|
| 1 | court | Chicago, 1942 | 4 | fade |
| 2 | title | Going Critical | 1 | scan |
| 3 | lattice | One number | 3 | push |
| 4 | panel | Reading the counter | 3 | iris |
| 5 | wall | Fifteen doublings | 3 | dots |
| 6 | plant | Fuel | 4 | whip |
| 7 | flow | Ten thousand agents | 2 | ripple |
| 8 | threshold | 2027 | 2 | flash |
| 9 | corridor | A century in a decade | 1 | push |
| 10 | stop | Three ways to stop | 3 | ember |
| 11 | fizzle | It may also fizzle | 1 | burn |
| 12 | watch | Six needles | 2 | fade |

---

## court (4 beats)
The squash court under the west stands of a university football field, a winter afternoon in 1942. A tall, dark, cold room with a wooden floor and a spectators' balcony along one wall. In the middle stands the pile: a squat, stepped mound of about 2,500 dark graphite bricks on a timber cradle, wider in the middle than at top and bottom. Some bricks carry small uranium slugs set into their faces (dull metal dots). One control rod, a long flat strip with inch marks, sticks out of the pile's side. A small counter box with a lamp sits on a table. Cold blue daylight leaks from a high slit window and cuts shafts through dust; one or two warm work lamps. No people.
- b0 The court. Slow push in from wide. The counter clicks about once a second (`geiger: 1.3`).
- b1 The rod is pulled out in five steps of six inches. After each pull the click rate jumps, then levels off (geiger roughly 3, 6, 10, 17, 28). Each pull: `thunk` and a small rod movement. Camera close on the rod and its inch marks.
- b2 3:25 pm. The rate stops levelling off and keeps climbing. Draw the neutron intensity as light: the slugs glow hot orange from inside the pile, brighter and brighter, light spilling between bricks, dust lit orange. It is a drawing of what the counter hears, not literal light, so the HUD says so. `ctx.flash`, `boom`, clicks blur into `roar`.
- b3 28 minutes later the rod is pushed back in. The glow dies over a few seconds, the room returns to cold blue, the clicks slow to almost nothing.
HUD: b0 `counter\n<b>about one click a second</b>`; b1 `counter\n<b>faster after each pull, then level</b>`; b2 `3:25 pm\n<i>what the counter hears, drawn as light</i>`; b3 `3:53 pm\n<b>rod in</b>`. In-world text allowed: inch marks on the rod. Nothing else.
Grade: cold, low, with the orange as the only warm thing in b2.

## lattice (3 beats)
Inside the pile. An endless regular lattice of dark graphite blocks with a metal lump at each lattice point, fading into deep fog in every direction; the camera drifts slowly through it. Neutrons are small, fast streaks of light that hop from lump to lump; each hop can set off more hops. This is the picture of k.
- b0 (a 1965 quote about an "intelligence explosion") Almost dark. One spark arrives and sets off a short run of hops that dies out. Quiet, slow.
- b1 (k below 1) Sparks keep being added from outside, and each makes a chain that branches a little and dies within a few hops: every generation is half the last. The lattice stays mostly dark. HUD `k = 0.5\n<b>each step sets off half a step</b>`. A soft `click` per hop.
- b2 (k = 1, then above 1) First half of the beat: one chain that neither grows nor dies, a single steady thread of hops wandering through the lattice. HUD `k = 1.0\n<b>each step sets off one more</b>`. At about `s.p[2] = 0.45`: k becomes 1.5. Every hop sets off more than one, and the light spreads through the whole lattice in a few seconds until every lump is lit. HUD `k = 1.5\n<i>each step sets off more than one</i>`. `ctx.flash`, `boom`, `riser` before it.
In-world text: none. Make the chains readable as chains: trails that persist a moment so the eye sees the branching.

## panel (3 beats)
A macro shot of a 1940s instrument panel: black crackle-paint metal, a large analog meter with a curved cream scale behind glass, a thin needle, a brass bezel, a warm pilot bulb, screws, engraved labels, shallow depth of field. Beside the meter, a vertical slide indicator (a slot with a pointer) for rod position.
- b0 The needle swings up and settles at 2x. Top scale marks: `1x`, `1.3x`, `2x`, `3x`, `4x`, and the end stop marked with an infinity sign. Positions come from k = 1 - 1/x mapped evenly along the arc: 1x at k 0, 1.3x at 0.23, 2x at 0.5, 3x at 0.67, 4x at 0.75, infinity at 1. A shaded band from 1.3x to 3x (the auditor's own range). The end zone at k = 1 is painted hot orange.
- b1 A second scale lights up under the first, same arc, marked `k` with `0`, `.25`, `.5`, `.75`, `1`. The needle sits at .5: halfway to the orange zone. HUD `speed-up = 1 / (1 - k)\n<b>2x gives k = 0.5</b>`.
- b2 Camera slides to the rod-position indicator. Its pointer climbs from the bottom (under 1%) to 26% of the slot. Engraved marks `0`, `25`, `50`, `75`, `100` and the caption `rod withdrawn, %`. HUD `rod withdrawn\n<b>N%</b>` counting to 26. A `clack` at each of four steps.
In-world text allowed: exactly the scale marks above, `k`, and `rod withdrawn, %`. Write the multiplication sign as `x` with the proper character ×.

## wall (3 beats)
A vast dark hall. One wall is a field of tiny light cells: one cell is one 2-second task. A polished floor reflects it. As the count doubles the camera pulls back, so the lit block always fills a similar part of the frame while the cells shrink toward grain.
Data (year, seconds, model): `[[2019.12,2,'GPT-2'],[2020.37,9,'GPT-3'],[2022.2,36,'GPT-3.5'],[2023.2,240,'GPT-4'],[2024.45,660,'Claude 3.5 Sonnet'],[2024.95,2280,'o1'],[2025.15,3600,'Claude 3.7 Sonnet'],[2025.29,7260,'o3'],[2025.6,12840,'GPT-5'],[2025.9,19200,'Claude Opus 4.5'],[2025.95,23640,'GPT-5.2'],[2026.1,43140,'Claude Opus 4.6'],[2026.29,57600,'Claude Mythos Preview']]`. Lit cells = seconds / 2. Fill in Morton (Z) order so each doubling squares or doubles the block (v1/src/world.js has this).
- b0 One lit cell in the dark. HUD `<b>1 dot</b>  =  2 seconds of work`.
- b1 The count runs through the table over about 9.5 seconds of `s.p[1]`, interpolating in log space between rows, to 28,800 cells. HUD `YEAR · <b>MODEL</b>\n<i>TIME</i>  ·  N dots` (TIME as seconds, minutes or hours; at the end `16 h or more`). `tick` each time the model name changes.
- b2 Pull back further. Thin outlines show the next doublings, exact areas: 256 x 225 cells = 32 h, 512 x 225 = 64 h, 512 x 450 = 128 h, and in hot orange 696 x 450 = 174 h. Labels (ctx.label): `32 h`, `64 h`, `128 h`, `174 h · May 2027 on trend`. HUD `the bright block is today, 16 h\n<b>each outline is one more doubling</b>`.
In-world text: only those labels. Keep the lit block bright and crisp at every zoom (v1 had it wash out or go dim when cells got smaller than a pixel: fix that properly).

## plant (4 beats)
Night, seen from the air: a vast AI data-centre campus on a dark plain. Long rows of low halls (instanced), a substation, transmission towers with lines running to the horizon, cooling plumes catching light, service roads with moving lights, construction cranes at the edge where new halls are going up. A faint horizon glow, stars, haze. Each beat brings one system to life while the camera moves on:
- b0 money: cranes swing, new halls rise out of the ground at the edge of the campus, floodlit.
- b1 revenue: the halls' lights come on in waves from the centre outward.
- b2 power: pulses of light travel in along the transmission lines from the horizon into the substation; the whole grid brightens.
- b3 price: the same work for less. One hall is lit hot orange; its light then spreads to 13 halls (12 more) around it. Exactly 13.
In-world text: none (the big numbers are DOM). Audio: `machine`, `hum`, `wind`.

## flow (2 beats)
A dark fluid. Exactly 10,000 small lights (5,000 on mobile is not allowed here: the count is the fact, keep 10,000, make each one cheap) are carried by a turbulent 3D flow (curl noise), and over the beat they organise into a tight spinning vortex tube: thousands of agents on one problem. Depth, soft glow, a few brighter leaders with trails.
- b0 The swarm gathers and spins up. HUD `agents at work\n<b>10,000</b>`.
- b1 Paper comes out of it: 166 thin white sheets (instanced) peel off the vortex one after another and settle into a neat stack in the foreground, lit from above. The swarm dims behind. HUD `status\n<b>neither confirmed nor refuted</b>`. A `paper` sound for some of the sheets.
In-world text allowed: `166 pages` on a small tag by the stack.

## threshold (2 beats)
A dry lakebed just before dawn. A dead-straight row of slim marker posts runs from the camera to the horizon, one post per month. Far off, a thin bright line lies across the ground: the crossing, k = 1. The sky lightens behind it; long shadows, cracked ground, cold air haze. The foreground stays dark enough for the copy.
- b0 Two posts near the line carry small lit flags: `May 2027` and `Aug 2027`. The camera travels low along the row toward them. HUD `days until May 2027, the earliest median\n<i>N</i>` with N = whole days from today (`Date.now()`) to 1 May 2027 UTC, never below 0.
- b1 The camera rises and looks along the whole row. Two columns of light stand at the post for the end of 2027: their heights are 36% and 12% of a faint full-height reference column. Labels `36%` and `12%`, and `end of 2027` at the base.
In-world text allowed: `May 2027`, `Aug 2027`, `k = 1`, `36%`, `12%`, `end of 2027`.

## corridor (1 beat, long: about 15 seconds)
A straight dark hall with a wet floor and 132 thin rectangular gates of light standing across it, one per year of progress at the old pace; every tenth gate is hot orange and carries its number. The camera flies down the hall. Phase one (first 5.4 s of the beat): gates are 12 units apart and the camera passes 10 of them. Then a flash, a `whoosh`, and phase two: the gates stand 1.2 units apart and the camera covers the same distance in the same time, passing 100. End with gates still ahead, never an empty frame.
HUD: phase one `years of progress crossed\n<b>N</b>`; between `same ten years, after the crossing`; phase two `years of progress crossed\n<i>N</i>` up to 100. Drive it from `s.bt` so it plays through once; give the beat `dur: 13`. `tick` every tenth gate. In-world text: gate numbers 10, 20 ... 100. (v1/src/beats.js has the timing.)

## stop (3 beats)
Back in the dark court, close. Three objects stand in three pools of light on the wooden floor, like exhibits: (1) a control rod on a simple automatic drive; (2) an axe leaning by a taut rope that runs up into the dark to a second rod hung above the pile; (3) buckets of cadmium solution. Dust in the light, the pile a dark mass behind.
- b0 The three pools come up one after another, left to right, each with a `switch` sound.
- b1 (the labs say they cannot yet run it safely) The camera pulls back and up; the three lights shrink to small islands in a big dark room and the pile behind them looks larger.
- b2 (97 of 1,596) The floor beyond becomes a grid of exactly 1,596 small tiles (38 x 42). 97 of them are lit bone white (fixed); the other 1,499 glow dim hot orange (open). The white ones light up one by one. HUD `fixed\n<b>N of 1,596</b>` counting to 97.
In-world text allowed: small plinth numbers `01`, `02`, `03`.

## fizzle (1 beat)
Close on a bed of embers that is going out: dark lumps with glowing cracks, the glow breathing and slowly cooling from orange to dull red to grey ash over the beat; a few sparks rise and die; thin smoke. `crackle` bed that thins out. Nothing else. The four reasons it may fizzle are DOM text; the picture just has to cool convincingly. Leave it faintly alive at the end, not black.

## watch (2 beats)
The far wall of the control room: six round instruments in a grid (3 x 2 in landscape, 2 x 3 in portrait), each with a needle, a short scale, and three lines of type under it: the value, the label, the source. Use `GAUGES` from `src/content.js` for the three lines of each. Needles and scales, in order:
1. `2×`: scale 1x to 4x on the same k mapping as the panel (2x in the middle).
2. `26%`: scale 0 to 100.
3. `16 h+`: scale 0 to 16 h, needle hard against the end stop.
4. `$828B`: scale 0 to 1,000.
5. `$105B`: scale 0 to 150.
6. `2027`: a date scale 2026 to 2030, needle at 2027.
- b0 The instruments light one by one; each needle swings up and settles with a `clack`.
- b1 (the ask) The room lights go down, the six stay softly lit, a single counter lamp blinks, slow clicks continue (`geiger: 1.3`). The frame must stay calm behind the closing text.
This scene is the one place where the grid sits where the copy normally goes: in landscape keep the six in the upper 55% of the frame; in portrait in the top 50%.

---

## transitions (one agent, file `src/transitions.js`)
Nine shader transitions plus the built-in fade. Each gets the outgoing frame A and incoming frame B as linear HDR textures and draws the mix for progress p. Keep HDR values (no clamping) so bloom still works mid-transition. Test with `tools/shot probe,title --trans title:0.15,0.35,0.5,0.65,0.85:<name>`.
- `scan` (1.6 s): an oscilloscope beam. A collapses toward a bright horizontal line with phosphor afterglow, the beam sweeps, B is drawn in line by line behind it.
- `push` (2.0 s): a dolly through. A rushes toward the viewer with radial blur and darkens into its centre; B arrives out of the same point, settling with a slight overshoot.
- `iris` (1.8 s): a round aperture opens from a point right of centre, with a bright thin rim and a little lens bending at the edge; B is inside it.
- `dots` (2.2 s): A breaks into a grid of round dots that shrink to points; the grid then grows back as B. Dot pitch is coarse in the middle of the move and fine at the ends.
- `whip` (1.0 s): a hard horizontal whip pan. Both frames smear sideways with strong directional motion blur; A leaves left, B lands from the right.
- `ripple` (2.0 s): a shock ring expands from the centre, bending A as it passes; inside the ring is B. A soft second ring follows.
- `flash` (1.6 s): the frame burns out to white-hot orange from one point, holds for an instant, and B resolves out of the glare.
- `ember` (2.4 s): A cools to grey ash and breaks into small flakes that fall away; B is behind.
- `burn` (2.2 s): a noisy burn front with a thin hot orange edge and a dark char band eats A and leaves B.

## sound (one agent, file `src/engine/audio.js`)
Keep the exported API exactly (`makeAudio`, `SFX`, `sfx`, `set`, `frame`, `init`, `toggle`, `ready`, `muted`, `weight`, `quiet`). Make every named one-shot and bed sound designed rather than a test tone: layered filtered noise, short envelopes, a little pitch movement, light stereo spread, a soft room reverb send built from a generated impulse. The Geiger click is the signature of the piece: dry, sharp, slightly different every time. Keep CPU light and nothing clipping. Verify in headless Chromium with an OfflineAudioContext render per sound (no NaN, peak under 0.9, not silent).
