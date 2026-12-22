// Plays every way from the ladder into the air in a real browser, with real key presses, and fails if any of them ends anywhere but in flight.
//   node src/menus/hangar/prove.mjs [name part]
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const only = process.argv[2] ?? '', exe = ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? exe, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const FREE = "{mode:'free',map:'islands',seed:7,me:'p1',players:[{id:'p1',team:'blue',loadout:app.profile.loadout,bot:false}]}";

async function open(ctx, query, errors) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.goto(`${base}?${query}`, { timeout: 60000 });
  await page.waitForFunction(() => window.app);
  // Everywhere the game goes, in order. The picture is left out: this is about the way, and two pages share one slow computer.
  await page.evaluate(() => {
    const a = window.app, log = (window.trip = []);
    a.renderer.render = () => {};
    for (const k of ['go', 'back', 'play', 'quit', 'pause']) { const f = a[k]; a[k] = (...x) => { log.push(k === 'go' ? x[0] : k === 'pause' ? `pause ${x[0]}` : k); return f.apply(a, x); }; }
  });
  return page;
}
const at = (page, id, ms = 30000) => page.waitForFunction((s) => document.querySelector('#stage .screen')?.dataset.screen === s, id, { timeout: ms });
const press = (page, text) => page.evaluate((t) => [...document.querySelectorAll('#stage button')].find((b) => b.textContent.startsWith(t)).click(), text);
/** Ladder and engines, by keyboard. */
async function climb(page) {
  await page.bringToFront(); await at(page, 'board'); await page.keyboard.down('KeyE'); await at(page, 'seat'); await page.keyboard.up('KeyE');
  await page.keyboard.down('ShiftLeft');
  await page.waitForFunction(() => window.app.game || document.querySelector('#stage .screen')?.dataset.screen === 'stuck' || /^(Waiting|Starting)/.test(document.querySelector('#stage .screen button')?.textContent ?? ''), null, { timeout: 30000 });
  await page.keyboard.up('ShiftLeft');
}
const walk = async (page) => { await at(page, 'walkout'); await press(page, 'Ready'); await climb(page); };
/** In the air, and still there a few seconds later. */
async function flying(page) {
  await page.waitForFunction(() => window.app.game, null, { timeout: 45000 });
  const t = await page.evaluate(() => { window.trip.push('FLYING'); return window.app.game.time; });
  await page.waitForTimeout(5000);
  const s = await page.evaluate(() => ({ time: window.app.game?.time, screen: document.querySelector('#stage .screen')?.dataset.screen, trip: window.trip, plays: window.trip.filter((x) => x === 'play').length, together: window.app.session.bridge?.together }));
  if (!(s.time > t) || s.screen || s.plays !== 1 || s.together === false) throw new Error(`not in flight: ${JSON.stringify(s)}`);
  return s.trip.join(' > ');
}
const solo = (query, start, way = walk) => async (ctx, errors) => { const p = await open(ctx, query, errors); await start(p); await way(p); return flying(p); };
/** A made-up controller. A DJI has few buttons and its Fire is the menus' Back. */
const plug = (page, id, mapping, n) => page.evaluate(([id, mapping, n]) => { const pad = (window.fake = { id, mapping, index: 0, connected: true, timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: n }, () => ({ pressed: false, value: 0 })) }); navigator.getGamepads = () => [pad]; }, [id, mapping, n]);
const button = (page, i, on) => page.evaluate(([i, on]) => { window.fake.buttons[i] = { pressed: on, value: on ? 1 : 0 }; }, [i, on]);
const tap = async (page, i) => { await button(page, i, true); await page.waitForTimeout(150); await button(page, i, false); await page.waitForTimeout(150); };
/** The whole way by controller, bumping the button that means Back in menus at the ladder and in the seat. */
const byPad = (id, mapping, n, use, boost) => async (page) => {
  await at(page, 'walkout'); await plug(page, id, mapping, n); await press(page, 'Ready');
  await at(page, 'board'); await page.waitForTimeout(400); await tap(page, 1); await at(page, 'board', 1000); await button(page, use, true);
  await at(page, 'seat'); await button(page, use, false); await page.waitForTimeout(400); await tap(page, 1); await at(page, 'seat', 1000);
  await button(page, boost, true); await page.waitForFunction(() => window.app.game, null, { timeout: 20000 }); await button(page, boost, false);
};
const goggles = (start) => async (p) => { await p.evaluate(() => { window.app.goggles.on = true; }); await start(p); };
/** Two tabs of one browser. `last` sits down last; `step(host, guest)` does something odd on the way. */
const pair = (last, { gog = false, step } = {}) => async (ctx, errors) => {
  const host = await open(ctx, 'screen=duel&net=tab', errors), guest = await open(ctx, 'screen=main&net=tab', errors);
  if (gog) for (const p of [host, guest]) await p.evaluate(() => { window.app.goggles.on = true; });
  await press(host, 'Mate'); await press(host, 'Get a code');
  await host.waitForFunction(() => window.app.session.code);
  await guest.evaluate((c) => window.app.go('duel', { join: c }), await host.evaluate(() => window.app.session.code));
  for (const p of [host, guest]) await p.waitForFunction(() => window.app.session.state === 'connected' && window.app.session.mate);
  await press(host, 'Fight'); await press(guest, 'Fight');
  await Promise.all([at(host, 'walkout'), at(guest, 'walkout')]);
  if (step) await step(host, guest);
  const [a, b] = last === 'host' ? [guest, host] : [host, guest];
  // Whoever stepped back counts as seated.
  if (!step) await walk(a);
  await walk(b);
  return (await Promise.all([flying(host), flying(guest)])).join('  |  ');
};
const bot = (p) => press(p, 'Fight'), strike = (p) => press(p, 'Launch');
const CASES = {
  'free flight from the hangar': solo('screen=hangar', (p) => press(p, 'Get in'), climb),
  'free flight from the weapons bay': solo('screen=loadout', (p) => press(p, 'Get in'), climb),
  'walk-out without done': solo('screen=main', (p) => p.evaluate(`app.go('walkout', { setup: ${FREE} })`)),
  '1v1 against a bot': solo('screen=duel', bot),
  '1v1 against a bot, goggles': solo('screen=duel', goggles(bot)),
  'strike': solo('screen=briefing', strike),
  'strike, goggles': solo('screen=briefing', goggles(strike)),
  '1v1 against a bot, DJI controller': solo('screen=duel', bot, byPad('DJI FPV Remote Controller', '', 4, 2, 2)),
  'strike, DJI controller and goggles': solo('screen=briefing', goggles(strike), byPad('DJI FPV Remote Controller', '', 4, 2, 2)),
  '1v1 against a bot, PS5 controller': solo('screen=duel', bot, byPad('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c)', 'standard', 17, 0, 6)),
  'backing out leaves in one step': async (ctx, errors) => {
    const p = await open(ctx, 'screen=duel', errors); await bot(p); await at(p, 'walkout'); await press(p, 'Ready'); await at(p, 'board'); await p.keyboard.press('Escape'); await at(p, 'duel', 2000);
    return p.evaluate(() => window.trip.join(' > '));
  },
  'a flight that will not load can be tried again': async (ctx, errors) => {
    const p = await open(ctx, 'screen=duel', errors);
    await p.evaluate(() => { const r = window.app.renderer, f = r.setLook; let left = 2; r.setLook = (...x) => { if (window.app.input && document.querySelectorAll('#stage .screen').length === 0 && left-- > 0) throw new Error('made to fail'); return f(...x); }; });
    await bot(p); await walk(p); await at(p, 'stuck'); await press(p, 'Try again'); await p.waitForTimeout(500); await at(p, 'stuck'); await press(p, 'Try again');
    await p.waitForFunction(() => window.app.game, null, { timeout: 20000 });
    const wrong = errors.filter((e) => !e.includes('made to fail')); errors.length = 0; errors.push(...wrong);
    return p.evaluate(() => window.trip.join(' > '));
  },
  '1v1 online, host sits last': pair('host'),
  '1v1 online, guest sits last': pair('guest'),
  '1v1 online, goggles': pair('host', { gog: true }),
  '1v1 online, host stepped back to the lobby': pair('guest', { step: async (h) => { await h.keyboard.press('Escape'); await h.waitForTimeout(600); } }),
};
const todo = Object.entries(CASES).filter(([n]) => n.includes(only));
let bad = 0;
const one = async ([name, run]) => {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } }), errors = [];
  try { const trip = await run(ctx, errors); if (errors.length) throw new Error(errors.join('; ')); console.log(`ok    ${name}: ${trip}`); }
  catch (e) {
    bad++;
    const trips = await Promise.all(ctx.pages().map((p) => p.evaluate(() => `${window.trip?.join(' > ')} [${document.querySelector('#stage .screen')?.dataset.screen ?? 'no screen'}]`).catch(() => '?')));
    console.log(`FAIL  ${name}: ${e.message.split('\n')[0]}\n      ${trips.join('\n      ')}\n      ${errors.join('; ')}`);
  }
  await ctx.close();
};
await Promise.all([0, 1, 2].map(async () => { while (todo.length) await one(todo.shift()); }));
await browser.close(); await server.close();
process.exit(bad ? 1 : 0);
