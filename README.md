# Interactive presentation

A Claude skill and a small 3D engine that turn any topic into a presentation you move through one beat at a time. Each chapter is a 3D world. Shader cuts join the worlds, the camera keeps moving, the sound is made in code, and every claim on screen carries its source.

![Eight stills from Going Critical, the example in this repo](docs/going-critical-stills.jpg)

These stills are from Going Critical, the example in this repo. Claude built it and I directed it. This README says what that took, including the parts that went badly.

## The presentation that started this

[The Last Boring Slide](https://claude.ai/artifact/Cy2d8Vn63CnzCtonA1LSah) is a presentation published as a Claude artifact and shared in [this LinkedIn post](https://lnkd.in/p/gcx_cx8F). Watch it before you read on. It is what I was aiming at.

I asked Claude for something like it and got something much smaller. So I downloaded the file and had Claude read it as text, without running it, to see what was inside. These numbers are measured from that one HTML file:

| What | Measured |
|---|---|
| File size | 5.04 MB |
| Scenes | 13 |
| Beats | 43 |
| Shader transitions | 10 |
| Its own code | about 708 KB minified, about 320 KB of that is shader code |
| Shader entry points | 312 |
| Images | 14 JPEGs, about 2.3 MB |
| Sound | 19 effects made from filtered noise, no audio files |

The file also carries a test rig: URL flags and functions that jump to any scene, beat and second. My read is that a rig like this lets an agent screenshot any moment and fix it, and that this is where the polish comes from. The file shows the rig but not how it was used.

This repo takes the method from it: separate worlds, shader transitions between them, sound made in code, and a seek rig for screenshots. The code here is written from scratch and the worlds are different. The skill lists that presentation's signature devices as off limits.

## What happened when I tried

All of this happened on 28 and 29 November 2026, with Claude Fable 5.2 in the Claude app.

1. I asked for a presentation on the intelligence explosion. Claude made a 22-slide deck.
2. I pointed it at The Last Boring Slide. Claude rebuilt mine as hand-written Three.js: one 3D world reused for 29 beats, about 71 KB of source. My reaction was that it was not even 1% of the original.
3. After the teardown above I asked for a rebuild at the original's scale. Claude wrote a new engine and ran 13 subagents in parallel: 11 worlds, the transitions and the sound. Under two hours after I asked, I was watching 12 worlds and 29 beats.
4. Two more passes followed. The first added letterbox, lens streaks, a film-style grade and finer grain. The second added a camera operator that moves a little in every beat, and depth of field in two worlds.

From the first message to the camera cut I sent fewer than ten messages. The first went out late on a Saturday night and the camera cut was done by Sunday evening.

| | The Last Boring Slide | My first 3D version | The rebuild |
|---|---|---|---|
| Worlds | 13 | 1 | 12 |
| Beats | 43 | 29 | 29 |
| Transitions between worlds | 10 | none | 9 plus a fade |
| Shader entry points | 312 | 18 | 127 |
| Own code | about 708 KB minified | about 71 KB source | about 600 KB source |

The code sizes compare minified code with source, so read them as a rough guide.

## What the skill does

You give it a topic, a text or your own research. It asks three things first: where the output should go, how big it should be, and what the material is. Then it works in this order:

1. It finds the one point and writes the copy. Each beat makes one claim, with a source link, a short quote and a confidence label: Confirmed, Supported or My read. The strongest case against the point gets its own beat.
2. It shows you the list of beats and waits for your yes.
3. It picks one physical frame for the whole presentation and plans a world for each chapter. Going Critical reads the intelligence explosion through the first nuclear reactor, in Chicago in 1942.
4. It builds each world in rounds, from screenshots taken with the test rig.
5. It sets the cut into each world, the camera move for each beat, and the sound.
6. It renders every beat at laptop and phone size, plays the whole thing through, and publishes two files: `index.html` and `app.js`.

It comes in three sizes:

| Size | Worlds | Beats | How it is built |
|---|---|---|---|
| Short | 5 to 6 | 12 to 15 | one session, no subagents |
| Standard | 8 | about 20 | one session, one world at a time |
| Full | 12 | about 29 | subagents in parallel, heavy on usage |

The full instructions are in [`skill/SKILL.md`](skill/SKILL.md).

## The example: Going Critical

Going Critical is a presentation about the intelligence explosion: 12 worlds, 29 beats and 29 linked sources. The reactor is an analogy, and the presentation says so on screen.

- Play it: open `examples/going-critical/dist/index.html` in a browser with WebGL2.
- Controls: click, tap, space or the right arrow for the next beat. The left arrow goes back. A is autoplay, M is sound, S is sources, F is full screen.
- Read it: the worlds are in `examples/going-critical/scenes/`, the copy and sources are in `content.js`, and the briefs Claude gave each subagent are in `PLAN.md`.

![All 29 beats of Going Critical](docs/going-critical-all-beats.jpg)

## What is real and what is not

What was checked:

- Every beat renders with no console errors at 1280x720 and at 390x844.
- A full play-through of all 29 beats, with every transition, ran with no errors.
- Both checks ran in a headless browser with software rendering.
- The copy and its sources live in one file, `content.js`. The scene code never edits it.
- The build loads no images, no audio files and no 3D models. The worlds are code and shaders, and the sound is synthesised. Two web fonts are the only thing it fetches.

What was not checked, and what went wrong:

- Nobody has tested it across phones and graphics cards.
- The sound was rendered offline to check for errors and clipping. Nobody tuned the mix by ear.
- The full build hit my plan's usage limit. Each world's subagent used roughly 470,000 to 530,000 tokens, and 13 subagents ran at once. Seven of them were cut off before their last polish rounds: court, lattice, plant, threshold, corridor, watch and the sound engine. What they had saved is what you see.
- The skill has made one presentation. It has not run on a second topic yet.
- It took a reference to aim at and several rounds of me saying what was wrong before it looked like this.
- Going Critical includes forecasts. Each beat's chip says how solid its claim is, and one world makes the case that it all fizzles.

## Use it with your own Claude

1. Add [`skill/SKILL.md`](skill/SKILL.md) to Claude as a skill. It is my own copy, so it uses my name, my writing rules and my notes vault. Change those lines to yours.
2. Give Claude this repo. Attach it to the session or upload it as a zip.
3. Say "Run interactive-presentation on" followed by your topic.

The session has to be able to run code: Node, and a headless Chromium for the screenshots. I have only run it in the Claude app's cloud workspace.

## Run the engine by hand

```
npm install
tools/shot probe 0:2 1:3
tools/build.sh
```

- `npm install` brings Three.js, esbuild and two font packages.
- `tools/shot` renders any moment of a scene, written as `beat:seconds`, and saves a contact sheet. It needs Playwright with Chromium: `npm i playwright && npx playwright install chromium`.
- `tools/build.sh` writes `dist/` (the plain cut) and `dist-cam/` (camera moves and depth of field).

The starter in `src/` holds two small test scenes. To build the example from source, copy `examples/going-critical/scenes/` and `content.js` into `src/`, copy `main.js` over `src/main.js`, and set the page title in `index.html`.

[`ENGINE.md`](ENGINE.md) is the contract every world follows. Read it before writing a scene.

## What is in the repo

| Path | What it is |
|---|---|
| `skill/SKILL.md` | the skill |
| `ENGINE.md` | the contract for scene authors |
| `src/engine/` | player and test rig, finishing pass, shared helpers, interface, sound, camera operator |
| `src/transitions.js` | nine shader transitions: scan, push, iris, dots, whip, ripple, flash, ember, burn |
| `src/scenes/` | two test scenes that a new presentation replaces |
| `tools/` | `shot` (one scene, any moment), `sweep.mjs` (every beat), `live.mjs` (a full play-through), `build.sh` |
| `examples/going-critical/` | the example: scenes, copy, briefs and built files |

## Credits

- [Three.js](https://threejs.org) r187, MIT licence. It is bundled into the example's `app.js`.
- Bricolage Grotesque and JetBrains Mono, loaded from Google Fonts.
- The Last Boring Slide, the reference I aimed at.
- Built with Claude Fable 5.2.
