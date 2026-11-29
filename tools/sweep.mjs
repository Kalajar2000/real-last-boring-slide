// Seek every beat of the full film, screenshot, report errors per beat. usage: node tools/sweep.mjs <WxH> <px> <outdir> [onlyScene]
import { createRequire } from 'module'; import { mkdirSync, writeFileSync, readFileSync } from 'fs'; import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url'; import { dirname, resolve } from 'path'; import { existsSync } from 'fs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PW = existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/' : ROOT + '/node_modules/';
const require = createRequire(PW); const { chromium } = require('playwright');
const esbuild = createRequire(ROOT + '/node_modules/')('esbuild'); const [size = '1280x720', px = '0.5', out = '/tmp/gc-sweep', only = ''] = process.argv.slice(2); const [vw, vh] = size.split('x').map(Number);
const dev = '/tmp/gc-dev/sweep-' + size; mkdirSync(dev, { recursive: true }); mkdirSync(out, { recursive: true });
await esbuild.build({ entryPoints: [`${ROOT}/src/main.js`], bundle: true, format: 'iife', target: 'es2020', outfile: `${dev}/app.js`, logLevel: 'silent' });
const F = `${ROOT}/node_modules/@fontsource`;
const faces = [300, 400, 500, 600, 700, 800].map(w => `@font-face{font-family:'Bricolage Grotesque';font-weight:${w};src:url('file://${F}/bricolage-grotesque/files/bricolage-grotesque-latin-${w}-normal.woff2') format('woff2')}`).join('') + [400, 500, 700].map(w => `@font-face{font-family:'JetBrains Mono';font-weight:${w};src:url('file://${F}/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff2') format('woff2')}`).join('');
writeFileSync(`${dev}/index.html`, readFileSync(`${ROOT}/index.html`, 'utf8').replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis[^>]*>/, `<style>${faces}</style>`));
const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, hasTouch: vw < 600, isMobile: vw < 600 });
const page = await ctx.newPage(); let errs = [];
page.on('pageerror', e => errs.push('PAGE ERROR: ' + String(e.stack || e).slice(0, 500)));
page.on('console', m => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ERR_FAILED|Failed to load resource|Automatic fallback/.test(t)) errs.push(m.type() + ': ' + t.slice(0, 500)); });
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort('aborted'));
await page.goto(`file://${dev}/index.html?headless&quick${process.env.GC_CAM ? '&cam=1' : ''}&px=${px}`); await page.waitForFunction('window.ready === true', null, { timeout: 120000 });
const info = await page.evaluate(() => window.__gc.test.info()); const files = []; let total = 0;
for (const sc of info) { if (only && sc.id !== only) continue;
  for (let b = 0; b < sc.beats.length; b++) { const d = sc.beats[b]; const t = d.delay + d.dur + Math.min(2, d.hold); total += d.delay + d.dur + d.hold; errs = []; const t0 = Date.now();
    try { await page.evaluate(([id, b, t]) => window.__gc.test.seek(id, b, t), [sc.id, b, t]); } catch (e) { errs.push('SEEK FAILED: ' + String(e).slice(0, 400)); }
    await page.waitForTimeout(150); const f = `${out}/${sc.id}-${b}.png`; try { await page.screenshot({ path: f, timeout: 120000 }); files.push(f, `${sc.id}:${b}`); } catch (e) { errs.push('SCREENSHOT FAILED'); }
    console.log(`${sc.id}:${b} ${((Date.now() - t0) / 1000).toFixed(1)}s ${errs.length ? 'ERR ' + [...new Set(errs)].slice(0, 2).join(' | ') : 'ok'}`); } }
console.log('autoplay total seconds:', Math.round(total)); await browser.close();
for (let i = 0, n = 0; i < files.length; i += 18, n++) execFileSync('python3', ['-I', `${ROOT}/tools/sheet.py`, `${out}/sheet${n}.jpg`, ...files.slice(i, i + 18)]);
