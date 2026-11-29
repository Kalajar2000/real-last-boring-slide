// Drive a built page like a viewer would (real loop, real transitions) and report errors. usage: node tools/live.mjs <index.html> <WxH> <outdir> [stepMs]
import { createRequire } from 'module'; import { mkdirSync } from 'fs';
import { fileURLToPath } from 'url'; import { dirname, resolve } from 'path'; import { existsSync } from 'fs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PW = existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/' : ROOT + '/node_modules/';
const require = createRequire(PW); const { chromium } = require('playwright');
const [file, size = '1280x720', out = '/tmp/gc-live', stepMs = '2500', px = '1'] = process.argv.slice(2); const [vw, vh] = size.split('x').map(Number); mkdirSync(out, { recursive: true });
const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, hasTouch: vw < 600, isMobile: vw < 600 });
const page = await ctx.newPage(); const errs = [];
page.on('pageerror', e => errs.push('PAGE ERROR: ' + String(e.stack || e).slice(0, 900)));
page.on('console', m => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ERR_FAILED|Failed to load resource|Automatic fallback/.test(t)) errs.push(m.type() + ': ' + t.slice(0, 900)); });
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort('aborted'));
await page.goto('file://' + file + '?nomsaa' + (process.env.GC_CAM ? '&cam=1' : '') + '&px=' + px); await page.waitForFunction('window.ready === true', null, { timeout: 120000 });
const total = await page.evaluate(() => window.__gc.ui.flat.length); const log = [];
for (let i = 0; i < total; i++) {
  await page.waitForTimeout(+stepMs);
  const c = await page.evaluate(() => window.__gc.cur); log.push(`${c.scene}:${c.beat}`);
  await page.screenshot({ path: `${out}/${String(i).padStart(2, '0')}-${c.scene}-${c.beat}.png` });
  await page.keyboard.press('ArrowRight');
  // let a scene change finish before the next step
  for (let k = 0; k < 40; k++) { const t = await page.evaluate(() => window.__gc.cur.transition); if (!t) break; await page.waitForTimeout(250); }
}
console.log('visited: ' + log.join(' ')); console.log(errs.length ? 'ERRORS:\n' + [...new Set(errs)].slice(0, 12).join('\n') : 'no errors'); await browser.close();
