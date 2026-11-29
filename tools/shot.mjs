// Render any moment of one or more scenes headlessly and save PNGs plus one contact sheet.
// usage: tools/shot <sceneId[,sceneId...]> [--size 640x360] [--out DIR] [--trans <id>:<p,p,p>[:<via>]] [--full] <beat>:<seconds> ...
import { createRequire } from 'module';
import { mkdirSync, writeFileSync, readFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url'; import { dirname, resolve } from 'path'; import { existsSync } from 'fs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PW = existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/' : ROOT + '/node_modules/';
const require = createRequire(PW);
const { chromium } = require('playwright');
const esbuild = createRequire(ROOT + '/node_modules/')('esbuild');
const args = process.argv.slice(2);
if (!args.length) { console.log(readFileSync(new URL(import.meta.url)).toString().split('\n').slice(0, 2).join('\n')); process.exit(1); }
const opt = { size: '640x360', out: null, trans: null, full: false, px: '1' }; const specs = []; let ids = null;
for (let i = 0; i < args.length; i++) { const a = args[i];
  if (a === '--size') opt.size = args[++i]; else if (a === '--out') opt.out = args[++i]; else if (a === '--trans') opt.trans = args[++i]; else if (a === '--full') opt.full = true; else if (a === '--px') opt.px = args[++i];
  else if (!ids) ids = a.split(','); else specs.push(a); }
let [vw, vh] = opt.size.split('x').map(Number);
// Small landscape sizes are rendered as a 1280-wide page at reduced pixel ratio, so the DOM copy has its true proportions
// (CSS clamps make text far too large in a real 640px viewport) while the GL buffer stays small and fast.
if (vw > vh && vw < 1000) { const k = 1280 / vw; vw = 1280; vh = Math.round(vh * k); if (opt.px === '1') opt.px = String(1 / k); }
const key = (opt.full ? 'full' : ids.join('_')) + '-' + opt.size;
const dev = `/tmp/gc-dev/${key}`; const out = opt.out || `/tmp/gc-shots/${ids.join('_')}`;
mkdirSync(dev, { recursive: true }); mkdirSync(out, { recursive: true });
const useTr = opt.full || (opt.trans && opt.trans.split(':')[2]);
const entry = opt.full ? `import '${ROOT}/src/main.js';` :
  `import { boot } from '${ROOT}/src/engine/engine.js';\n${useTr ? `import { TRANSITIONS } from '${ROOT}/src/transitions.js';` : 'const TRANSITIONS = {};'}\n` +
  ids.map((id, i) => `import s${i} from '${ROOT}/src/scenes/${id}.js';`).join('\n') + `\nboot({ scenes: [${ids.map((_, i) => 's' + i).join(',')}], transitions: TRANSITIONS });\n`;
writeFileSync(`${dev}/entry.js`, entry);
try { await esbuild.build({ entryPoints: [`${dev}/entry.js`], bundle: true, format: 'iife', target: 'es2020', outfile: `${dev}/app.js`, logLevel: 'silent', nodePaths: [`${ROOT}/node_modules`] }); }
catch (e) { console.log('BUILD FAILED\n' + (e.errors || []).map(x => `${x.location ? x.location.file + ':' + x.location.line + ':' + x.location.column + ' ' : ''}${x.text}`).join('\n')); process.exit(2); }
const F = `${ROOT}/node_modules/@fontsource`;
const faces = [300, 400, 500, 600, 700, 800].map(w => `@font-face{font-family:'Bricolage Grotesque';font-weight:${w};src:url('file://${F}/bricolage-grotesque/files/bricolage-grotesque-latin-${w}-normal.woff2') format('woff2')}`).join('') +
  [400, 500, 700].map(w => `@font-face{font-family:'JetBrains Mono';font-weight:${w};src:url('file://${F}/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff2') format('woff2')}`).join('');
let html = readFileSync(`${ROOT}/index.html`, 'utf8').replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis[^>]*>/, `<style>${faces}</style>`);
writeFileSync(`${dev}/index.html`, html);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, hasTouch: vw < 600, isMobile: vw < 600 });
const page = await ctx.newPage(); const errs = [];
page.on('pageerror', e => errs.push('PAGE ERROR: ' + String(e.stack || e).slice(0, 1200)));
page.on('console', m => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ERR_FAILED|Failed to load resource|Automatic fallback to software/.test(t)) errs.push(m.type().toUpperCase() + ': ' + t.slice(0, 1800)); });
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort('aborted'));
await page.goto(`file://${dev}/index.html?headless&quick${process.env.GC_CAM ? '&cam=1' : ''}&px=${opt.px}`);
try { await page.waitForFunction('window.ready === true', null, { timeout: 90000 }); } catch (e) { console.log('NEVER BECAME READY'); console.log(errs.join('\n')); await browser.close(); process.exit(3); }
const files = [];
const snap = async (name) => { await page.waitForTimeout(120); const f = `${out}/${name}-${opt.size}.png`; await page.screenshot({ path: f }); files.push([f, name]); };
for (const sp of specs) { const [b, t] = sp.split(':'); const id = ids[0];
  try { await page.evaluate(([id, b, t]) => window.__gc.test.seek(id, b, t), [id, +b, +(t || 0)]); await snap(`${id}-b${b}-t${t || 0}`); } catch (e) { errs.push('SEEK FAILED ' + sp + ': ' + String(e).slice(0, 800)); } }
if (opt.trans) { const [id, ps, via] = opt.trans.split(':');
  for (const p of ps.split(',')) { try { await page.evaluate(([id, p, via]) => window.__gc.test.trans(id, p, via), [id, +p, via || null]); await snap(`trans-${id}-${via || 'default'}-p${p}`); } catch (e) { errs.push('TRANS FAILED ' + p + ': ' + String(e).slice(0, 800)); } } }
await browser.close();
if (files.length > 1) { try { execFileSync('python3', ['-I', `${ROOT}/tools/sheet.py`, `${out}/sheet-${opt.size}.jpg`, ...files.flat()]); console.log('sheet: ' + `${out}/sheet-${opt.size}.jpg`); } catch (e) { console.log('sheet failed'); } }
console.log('shots:\n' + files.map(f => '  ' + f[0]).join('\n'));
console.log(errs.length ? 'CONSOLE:\n' + [...new Set(errs)].slice(0, 10).join('\n') : 'no console errors');
