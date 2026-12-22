// Plays every way from the menus into the air in a real browser, and fails if any of them ends anywhere but in flight.
//   node src/menus/hangar/prove.mjs [name part] [0/2 for the first of two halves]
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const only = process.argv[2] ?? '', part = process.argv[3]?.split('/').map(Number), exe = ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? exe, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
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
/** In the air, and still there a few seconds later. */
async function flying(page) {
  await page.waitForFunction(() => window.app.game, null, { timeout: 45000 });
  const t = await page.evaluate(() => { window.trip.push('FLYING'); return window.app.game.time; });
  await page.waitForTimeout(5000);
  const s = await page.evaluate(() => ({ time: window.app.game?.time, screen: document.querySelector('#stage .screen')?.dataset.screen, trip: window.trip, plays: window.trip.filter((x) => x === 'play').length, together: window.app.session.bridge?.together }));
  if (!(s.time > t) || s.screen || s.plays !== 1 || s.together === false) throw new Error(`not in flight: ${JSON.stringify(s)}`);
  return s.trip.join(' > ');
}
const solo = (query, start) => async (ctx, errors) => { const p = await open(ctx, query, errors); await start(p); return flying(p); };
/** A made-up controller. A DJI has few buttons and its Fire is the menus' Back. */
const plug = (page, id, mapping, n) => page.evaluate(([id, mapping, n]) => { const pad = (window.fake = { id, mapping, index: 0, connected: true, timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: n }, () => ({ pressed: false, value: 0 })) }); navigator.getGamepads = () => [pad]; }, [id, mapping, n]);
const button = (page, i, on) => page.evaluate(([i, on]) => { window.fake.buttons[i] = { pressed: on, value: on ? 1 : 0 }; }, [i, on]);
/** Down for at least three pictures: the menus look at the controller once a picture, and this computer can take longer than a real thumb over the first ones. */
const frames = (page) => page.evaluate(() => new Promise((r) => { let n = 3; const f = () => (n-- ? requestAnimationFrame(f) : r()); f(); }));
const tap = async (page, i) => { await button(page, i, true); await page.waitForTimeout(120); await frames(page); await button(page, i, false); await page.waitForTimeout(120); await frames(page); };
/** By controller alone. The way on is highlighted on each screen, so flying with the last loadout is one press on the loadout screen. */
const byPad = (id, mapping, n, go, screen = true) => async (page) => { await plug(page, id, mapping, n); await page.waitForTimeout(400); if (screen) { await tap(page, go); await at(page, 'hangar'); await page.waitForTimeout(300); } await tap(page, go); };
const DJI = ['DJI FPV Remote Controller', '', 4, 0], PS5 = ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c)', 'standard', 17, 0];
const worn = (page) => page.evaluate(() => { const p = window.app.profile, l = p.loadout; return { at: p.saved.at, name: p.saved.list[p.saved.at].name, jet: l.jet, gun: l.gun, stations: l.stations.join(), kept: JSON.stringify(p.saved.list[p.saved.at].loadout) === JSON.stringify(l), disk: JSON.parse(localStorage.getItem('low-level/1'))?.loadout.gun }; });
const want = (got, o) => { for (const [k, v] of Object.entries(o)) if (got[k] !== v) throw new Error(`${k} is ${got[k]}, wanted ${v}`); };
const card = (t) => `button:has-text("${t}") >> visible=true`;
const slot = (s) => `[data-slot="${s}"]`;
/** Picks a gun, a weapon and another saved loadout, then flies. Every device has its own hands. */
const builds = (hands) => async (ctx, errors) => {
  const p = await open(ctx, 'screen=duel', errors); await press(p, 'Fight'); await at(p, 'hangar'); await p.waitForTimeout(300);
  await hands(p);
  want(await worn(p), { gun: 'heavy', kept: true, disk: 'heavy' });
  const l = await worn(p);
  await p.waitForFunction(() => window.app.game, null, { timeout: 30000 });
  const flown = await p.evaluate(() => { const g = window.app.game, l = g.jets.get(g.setup.me).loadout; return { gun: l.gun, jet: l.jet, stations: l.stations.join() }; });
  want(flown, { gun: l.gun, jet: l.jet, stations: l.stations });
  return `${await flying(p)}, ${JSON.stringify(flown)}`;
};
const padHands = async (p) => {
  await plug(p, ...PS5.slice(0, 3)); await p.waitForTimeout(300);
  await tap(p, 5); want(await worn(p), { at: 1 }); await tap(p, 4); await tap(p, 4); want(await worn(p), { at: 4 }); await tap(p, 5); want(await worn(p), { at: 0 });
  // Up from Fly to the paint, the four weapons, the gun.
  for (let i = 0; i < 6; i++) await tap(p, 12);
  if ((await p.evaluate(() => document.activeElement.dataset.slot)) !== 'gun') throw new Error('up does not reach the gun');
  await tap(p, 0); await tap(p, 13); await tap(p, 1); want(await worn(p), { gun: 'vulcan' });
  await tap(p, 0); await tap(p, 13); await tap(p, 0); want(await worn(p), { gun: 'heavy' });
  await tap(p, 13); await tap(p, 0); await tap(p, 15); await tap(p, 0);
  for (let i = 0; i < 6; i++) await tap(p, 13);
  await tap(p, 0);
};
const keyHands = async (p) => {
  await p.keyboard.press('KeyE'); want(await worn(p), { at: 1 }); await p.keyboard.press('KeyQ');
  for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowUp');
  await p.keyboard.press('Enter'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Escape'); await at(p, 'hangar', 1000); want(await worn(p), { gun: 'vulcan' });
  await p.keyboard.press('Enter'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); want(await worn(p), { gun: 'heavy' });
  for (let i = 0; i < 7; i++) await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
};
const mouseHands = async (p) => {
  await p.click('text=Dogfight'); want(await worn(p), { at: 1, name: 'Dogfight' });
  await p.click('text=Rename'); await p.fill('input', 'Night owl'); await p.click('text=Save'); want(await worn(p), { name: 'Night owl', kept: true });
  await p.click(slot('gun')); await p.hover(card('Rotary')); await p.click(card('Heavy')); want(await worn(p), { gun: 'heavy' });
  await p.click(slot(3)); await p.click(card('Bunker')); if (!(await worn(p)).stations.endsWith('bunker')) throw new Error('no bunker buster');
  await p.click(slot(0)); await p.click(card('Laser bomb'), { force: true }); if (!/^(heat|radar)/.test((await worn(p)).stations)) throw new Error('a bomb on the wingtip');
  await p.click('text=Back >> visible=true'); await p.click('text=/^Fly$/');
};
const touchHands = async (p) => {
  await p.tap(slot('gun')); await p.tap(card('Heavy')); want(await worn(p), { gun: 'vulcan' });
  await p.tap(card('Heavy')); want(await worn(p), { gun: 'heavy' });
  await p.tap(slot('jet')); await p.tap(card('F-16')); await p.tap(card('F-16')); want(await worn(p), { jet: 'f16' });
  await p.tap('text=/^Fly$/');
};
const goggles = (start) => async (p) => { await p.evaluate(() => { window.app.goggles.on = true; }); await start(p); };
/** Two tabs of one browser. `last` is ready last, a second after the other. */
const pair = (last, gog = false, pick = false) => async (ctx, errors) => {
  const host = await open(ctx, 'screen=duel&net=tab', errors), guest = await open(ctx, 'screen=main&net=tab', errors);
  if (gog) for (const p of [host, guest]) await p.evaluate(() => { window.app.goggles.on = true; });
  await press(host, 'Mate'); await press(host, 'Get a code');
  await host.waitForFunction(() => window.app.session.code);
  await guest.evaluate((c) => window.app.go('duel', { join: c }), await host.evaluate(() => window.app.session.code));
  for (const p of [host, guest]) await p.waitForFunction(() => window.app.session.state === 'connected' && window.app.session.mate);
  // Both change their gun first, and come back to a lobby that still knows the other.
  if (pick) for (const [p, gun] of [[host, 'Heavy'], [guest, 'Twin']]) { await p.bringToFront(); await press(p, 'Loadout'); await at(p, 'hangar'); await p.click(slot('gun')); await p.click(card(gun)); await press(p, 'Done'); await at(p, 'duel'); }
  const [a, b] = last === 'host' ? [guest, host] : [host, guest];
  await press(a, 'Fight'); await b.waitForFunction(() => window.app.session.mate.ready); await b.waitForTimeout(1000); await press(b, 'Fight');
  const trips = (await Promise.all([flying(host), flying(guest)])).join('  |  ');
  if (pick) for (const p of [host, guest]) want(await p.evaluate(() => ({ p1: window.app.game.jets.get('p1').loadout.gun, p2: window.app.game.jets.get('p2').loadout.gun })), { p1: 'heavy', p2: 'twin' });
  return trips;
};
const bot = async (p) => { await press(p, 'Fight'); await at(p, 'hangar'); await press(p, 'Fly'); }, strike = async (p) => { await press(p, 'Launch'); await at(p, 'hangar'); await press(p, 'Fly'); }, test = (p) => press(p, 'Test flight');
const CASES = {
  'test flight': solo('screen=hangar', test),
  '1v1 against a bot': solo('screen=duel', bot),
  '1v1 against a bot, goggles': solo('screen=duel', goggles(bot)),
  'bot fights': solo('screen=bots', bot),
  'strike': solo('screen=briefing', strike),
  'strike, goggles': solo('screen=briefing', goggles(strike)),
  'test flight, PS5 controller': solo('screen=hangar', byPad(...PS5, false)),
  '1v1 against a bot, PS5 controller': solo('screen=duel', byPad(...PS5)),
  'strike, PS5 controller': solo('screen=briefing', byPad(...PS5)),
  'strike, DJI controller and goggles': solo('screen=briefing', goggles(byPad(...DJI))),
  'a loadout by PS5 controller': builds(padHands),
  'a loadout by keys': builds(keyHands),
  'a loadout by mouse': builds(mouseHands),
  'a loadout by touch': builds(touchHands),
  'back from the loadout': async (ctx, errors) => { const p = await open(ctx, 'screen=duel', errors); await press(p, 'Fight'); await at(p, 'hangar'); await p.keyboard.press('Escape'); await at(p, 'duel', 2000); return p.evaluate(() => window.trip.join(' > ')); },
  'fly again wears the new loadout': async (ctx, errors) => {
    const p = await open(ctx, 'screen=briefing', errors); await strike(p); await p.waitForFunction(() => window.app.game);
    await p.evaluate(() => window.app.game.finish('results', { title: 'Done', heads: ['You'], rows: [] })); await at(p, 'results');
    await press(p, 'Loadout'); await at(p, 'hangar'); await p.click(slot('gun')); await p.click(card('Heavy')); await press(p, 'Done'); await at(p, 'results'); await press(p, 'Fly again');
    await p.waitForFunction(() => window.app.game); want(await p.evaluate(() => window.app.game.jets.get('p1').loadout), { gun: 'heavy' });
    return p.evaluate(() => window.trip.join(' > '));
  },
  'a flight that will not load can be tried again': async (ctx, errors) => {
    const p = await open(ctx, 'screen=duel', errors);
    await p.evaluate(() => { const r = window.app.renderer, f = r.setLook; let left = 2; r.setLook = (...x) => { if (window.app.input && document.querySelectorAll('#stage .screen').length === 0 && left-- > 0) throw new Error('made to fail'); return f(...x); }; });
    await bot(p); await at(p, 'stuck'); await press(p, 'Try again'); await p.waitForTimeout(500); await at(p, 'stuck'); await press(p, 'Try again');
    await p.waitForFunction(() => window.app.game, null, { timeout: 20000 });
    const wrong = errors.filter((e) => !e.includes('made to fail')); errors.length = 0; errors.push(...wrong);
    return p.evaluate(() => window.trip.join(' > '));
  },
  '1v1 online, host ready last': pair('host'),
  '1v1 online, guest ready last': pair('guest'),
  '1v1 online, goggles': pair('host', true),
  '1v1 online, both pick a gun first, host ready last': pair('host', false, true),
  '1v1 online, both pick a gun first, guest ready last': pair('guest', false, true),
};
const todo = Object.entries(CASES).filter(([n], i) => n.includes(only) && (!part || i % part[1] === part[0]));
let bad = 0;
const one = async ([name, run]) => {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, hasTouch: name.includes('touch') }), errors = [];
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
