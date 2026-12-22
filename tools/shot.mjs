// Look at the running game: node tools/shot.mjs "<query>" <out.png> [seconds] [keys] [script]
//   node tools/shot.mjs "fly=islands" /tmp/a.png 3 "KeyW+ShiftLeft"
// Starts its own server, steps the clock by hand (slow machines still get exact seconds) and prints page errors.
// `script` runs in the page before the final frames (split steps with %%), e.g. "app.game.me.pos.y = 90".
import { existsSync, readdirSync, statSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const [query = '', out = '/tmp/shot.png', secs = '2', keys = '', script = ''] = process.argv.slice(2);
const box = '/opt/pw-browsers';
const found = existsSync(box) ? readdirSync(box).filter((d) => /^chromium-/.test(d)).flatMap((d) => ['chrome-linux64', 'chrome-linux'].map((k) => `${box}/${d}/${k}/chrome`)).concat(`${box}/chromium`).find((p) => existsSync(p) && statSync(p).isFile()) : undefined;
const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? found ?? '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
let bad = 0;
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text())) { bad++; console.log(m.type(), m.text().slice(0, 1500)); } });
page.on('pageerror', (e) => { bad++; console.log('pageerror', e.stack ?? e.message); });
await page.goto(`${server.resolvedUrls.local[0]}?${query}&step`, { timeout: 120000 });
try { await page.waitForFunction(() => window.app && window.__step, null, { timeout: 15000 }); } catch { console.log('the game did not start'); await browser.close(); await server.close(); process.exit(1); }
await page.evaluate(() => { globalThis.keepQuality = true; return document.fonts.ready; });
for (const k of keys.split('+').filter(Boolean)) await page.keyboard.down(k);
const t = Date.now(), n = Math.round(Number(secs) * 20);
for (let i = 0; i < n; i++) await page.evaluate(() => window.__step(50));
for (const src of script.split("%%").filter(Boolean)) { console.log("script:", JSON.stringify(await page.evaluate(src))); for (let i = 0; i < 6; i++) await page.evaluate(() => window.__step(33)); }
await page.screenshot({ path: out });
const s = await page.evaluate(() => { const g = window.app.game, r = window.app.renderer.stats(); return { ...r, pos: g?.me.pos.toArray().map(Math.round), speed: g && Math.round(g.me.speed), hull: g && Math.round(g.me.hull), alive: g?.me.alive, boost: g && Math.round(g.me.boost) }; });
console.log(JSON.stringify(s), `${((Date.now() - t) / Math.max(1, n)).toFixed(0)} ms a frame here`, bad ? `${bad} problems` : 'no page errors');
await browser.close(); await server.close();
process.exit(bad ? 1 : 0);
