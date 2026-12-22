// Renders the sound to WAV files to listen to and measure: node src/audio/render.mjs <out folder> [scene|moments|raid|music|sounds|all] [sample rate]
import { mkdirSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const [out = '/tmp/sound', what = 'all', hz = '44100'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const box = '/opt/pw-browsers', found = existsSync(box) ? readdirSync(box).filter((d) => /^chromium-/.test(d)).map((d) => `${box}/${d}/chrome-linux/chrome`).find(existsSync) : undefined;
const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? found ?? '/usr/bin/google-chrome' });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.stack ?? e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log(m.text()); });
await page.goto(`${server.resolvedUrls.local[0]}src/audio/lab.html`);
await page.waitForFunction(() => window.labScene);
await page.evaluate((r) => window.labRate?.(r), +hz);
const save = async (name, f, ...a) => {
  const t = Date.now(), pcm = Buffer.from(await page.evaluate(([f, a]) => window[f](...a), [f, a]), 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(+hz, 24); h.writeUInt32LE(hz * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(`${out}/${name}.wav`, Buffer.concat([h, pcm]));
  console.log(name, `${((Date.now() - t) / 1000).toFixed(1)} s`);
};
if (what === 'all' || what === 'scene') { await save('dogfight', 'labScene'); await save('canyon', 'labScene', { map: 'canyon', jet: 'f16' }); }
if (what === 'all' || what === 'moments') await save('moments', 'labMoments');
if (what === 'all' || what === 'raid') await save('raid', 'labRaid');
if (what === 'all' || what === 'music') for (const [m, sec, lift] of [['menu', 72], ['cruise', 72], ['race', 72], ['fight', 72, 40], ['hold', 20], ['home', 36]]) await save(`music-${m}`, 'labMusic', m, sec, lift);
if (what === 'all' || what === 'sounds') { const ids = await page.evaluate(() => window.labIds); await save('sounds', 'labSounds', ids, 4); writeFileSync(`${out}/sounds.json`, JSON.stringify(ids)); await save('kills', 'labSounds', Array(20).fill('KILL'), 3); }
await browser.close(); await server.close();
