/** design/screens/Duel.dc.html: pick a rule and a map, a bot or your mate, then fight. Rematch comes back through here. */
import type { App, DuelRule, JetId, Loadout, MapId, MatchSetup, ScreenDef, Settings } from '@/contracts';
import { screens } from '@/engine/content';
import { JET_ORDER, SPECS } from '@/flight';
import { SKINS } from '@/jets/skins';
import { callsigns, link, RULES } from '@/modes/duel';
import { alreadyFlying, bothHere, inviteLink } from '@/net';
import { AMBER, at, button, CREAM, css, h, INK, LILAC, MINT, MONO, mono, PANEL, picture, RED, title, TITLE } from '@/ui/kit';

const MAPS: [MapId, string][] = [['islands', 'Islands'], ['canyon', 'Canyon'], ['snow', 'Snow']];
const SKILLS: [Settings['difficulty'], string][] = [['easy', 'Easy'], ['normal', 'Normal'], ['ace', 'Ace']];
const SEED = 7;
/** Seconds the second player gets once the first is in the seat. */
const SEAT_WAIT = 20;

/** What was picked, kept while you visit the hangar and between matches. */
const pick = { rule: 'classic' as DuelRule, map: 'islands' as MapId, against: 'bot' as 'bot' | 'mate', same: false, bot: null as JetId | null };
/** Coming back from the hangar opens this screen with its old params. Act on each only once. */
const used = new WeakSet<object>();

const nextBot = (not?: JetId | null): JetId => { const l = JET_ORDER.filter((j) => SPECS[j].stage1 && j !== not); return l[Math.floor(Math.random() * l.length)]; };
const botLoadout = (jet: JetId): Loadout => ({ jet, callsign: 'Bot', skin: { ...SKINS.midnight }, stations: ['heat', 'radar', 'heat', 'radar'] });
/** The same jet and weapons for a fair fight, each in their own colours. */
const matched = (theirs: Loadout, mine: Loadout): Loadout => (pick.same ? { ...theirs, jet: mine.jet, stations: [...mine.stations] } : theirs);
function makeSetup(me: Loadout, them: Loadout, bot: boolean): MatchSetup {
  return { mode: 'duel', rule: pick.rule, map: pick.map, seed: SEED, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: me, bot: false }, { id: 'p2', team: 'red', loadout: matched(them, me), bot }] };
}
const walks = (app: App) => screens.has('walkout') && app.profile.settings.walk !== 'skip' && !(app.profile.settings.walk === 'first' && app.profile.walked);

/**
 * The way from the lobby to the fight, the same on both machines:
 * both press Fight, the host starts, both walk to their jets, both are seated, the host starts again, both fly.
 * It outlives the screen, because the walk-out takes its place.
 */
export function createLobby(app: App, onChange: () => void) {
  const s = app.session;
  link.together = (g) => bothHere(g, s);
  let phase: 'lobby' | 'walk' = 'lobby', over = false, ready = false, quick = false, setup: MatchSetup | null = null;
  /** The mate's last "ready" was for the round before, so wait to see it drop first. */
  let fresh = true, seated: Loadout | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  const mine = () => ({ ...app.profile.loadout, callsign: app.profile.callsign });
  const begin = (own: Loadout) => {
    if (!s.mate || s.role !== 'host') return;
    s.start(phase === 'lobby' ? makeSetup(own, s.mate.loadout, false) : { ...setup!, players: [{ ...setup!.players[0], loadout: own }, { ...setup!.players[1], loadout: matched(s.mate.loadout, own) }] });
  };
  /** Tell the mate who we are and what we fly, as soon as there is someone to tell. */
  let told = false;
  const tell = () => { if (!told && s.state === 'connected') { told = true; s.setReady(mine(), false); } };
  const check = () => {
    if (over) return;
    if (s.state !== 'connected') {
      if (phase === 'lobby') ready = told = false;
      // A lost line gets its 10 seconds. After that, or after a goodbye, it is over.
      else if (s.state !== 'lost') { stop(); app.go('duel', { message: 'Your mate left. Get a new code, or fight a bot.' }); return; }
    } else if (!told && phase === 'lobby') { tell(); return; } else if (s.mate) {
      if (!s.mate.ready) fresh = true;
      const both = fresh && s.mate.ready;
      if (s.role === 'host' && phase === 'lobby' && ready && both) { begin(mine()); return; }
      if (s.role === 'host' && phase === 'walk') {
        if (seated && both) { begin(seated); return; }
        // Nobody waits for ever: whoever is still walking flies with what they had.
        if ((seated || both) && !timer) timer = setTimeout(() => begin(seated ?? setup!.players[0].loadout), SEAT_WAIT * 1000);
      }
    }
    onChange();
  };
  const sit = (l: Loadout) => { if (over || phase !== 'walk' || seated) return; seated = l; s.setReady(l, true); check(); };
  tell();
  const offStart = s.onStart((given) => {
    const all: MatchSetup = { ...given, me: s.me }, own = all.players.find((p) => p.id === s.me)!.loadout;
    clearTimeout(timer); timer = undefined;
    if (all.mode !== 'duel') return;
    if (phase === 'walk' || alreadyFlying(s)) { stop(); s.setReady(own, false); void app.play(all); return; }
    phase = 'walk'; setup = all; fresh = !s.mate?.ready; ready = false;
    s.setReady(own, false);
    if (!quick && walks(app)) app.go('walkout', { setup: all, done: sit });
    else sit(own);
  });
  const offChange = s.onChange(check);
  // Starting the match stops the lobby, even in the middle of its own check: a second start would cut the link between the two games.
  function stop() { over = true; offStart(); offChange(); clearTimeout(timer); }
  return {
    /** Another duel screen took over the drawing. */
    watch(f: () => void) { onChange = f; },
    /** Back from the walk-out: that counts as seated, with what is on the jet now. */
    resume() { if (phase === 'walk') sit(mine()); },
    get over() { return over; }, get ready() { return ready; }, get phase() { return phase; }, stop,
    press(rematch = false) { if (phase === 'walk') return; ready = rematch || !ready; quick = rematch; s.setReady(mine(), ready); check(); },
    /** The screen closed. Off to the walk-out is fine; anywhere else means not ready. */
    left() { if (phase === 'walk') return; stop(); if (ready) s.setReady(mine(), false); },
  };
}

let walking: ReturnType<typeof createLobby> | null = null;

const def: ScreenDef = {
  id: 'duel',
  mount(root, app, given) {
    const params = used.has(given) ? {} : given;
    used.add(given);
    const s = app.session, setup = params.setup as MatchSetup | undefined;
    // A rematch with a bot is the same fight again, at once.
    if (params.rematch && setup?.players.some((p) => p.bot)) { let on = true; queueMicrotask(() => { if (on) void app.play(setup); }); return () => { on = false; }; }

    let note = String(params.message ?? ''), busy = false, gone = false;
    if (s.role !== 'solo') pick.against = 'mate';
    pick.bot ??= nextBot();
    // One lobby at a time: an old one still walking would answer the host's start as well as the new one, and open the walk-out again.
    const kept = walking && !walking.over && walking.phase === 'walk' && s.role !== 'solo' ? walking : null;
    if (!kept) walking?.stop();
    const lobby = (walking = kept ?? createLobby(app, () => { if (!gone) draw(); }));
    kept?.watch(() => { if (!gone) draw(); });

    const plate = (x: number, y: number, colour: string) => at({ left: x, top: y, padding: '8px 16px', background: INK, border: `3px solid ${colour}`, whiteSpace: 'nowrap' });
    const mePlate = plate(250, 170, MINT), youPlate = plate(1080, 90, RED);
    const side = at({ right: 32, bottom: 216, width: 560, boxSizing: 'border-box', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 9, background: PANEL, border: `3px solid ${CREAM}` });
    const bottom = at({ left: 32, right: 32, bottom: 28, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14, background: PANEL, border: `3px solid ${CREAM}` });
    const code = css(document.createElement('input'), { width: 150, height: 48, boxSizing: 'border-box', padding: '0 10px', fontFamily: MONO, fontSize: 38, textAlign: 'center', textTransform: 'uppercase', background: INK, color: CREAM, border: `3px solid ${CREAM}`, borderRadius: 0 });
    code.maxLength = 4; code.placeholder = 'CODE'; code.autocomplete = 'off'; code.spellcheck = false; code.dataset.k = 'code';
    code.setAttribute('aria-label', "Your mate's 4-letter code");
    code.oninput = () => { code.value = code.value.replace(/[^a-z0-9]/gi, '').toUpperCase(); };
    code.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') void join(code.value); if (e.key === 'Escape') code.blur(); };

    const say = (t: string) => { note = t; draw(); };
    const plain = (e: unknown) => (e instanceof Error && e.message ? e.message : 'That did not work. Try again.');
    async function host() {
      busy = true; say('Getting a code...');
      try { await s.host(); note = ''; } catch (e) { note = plain(e); }
      busy = false; if (!gone) draw();
    }
    async function join(c: string) {
      if (busy) return;
      if (c.length !== 4) { say('A code has 4 letters.'); return; }
      busy = true; say(`Looking for ${c}...`);
      try { await s.join(c); note = ''; } catch (e) { note = plain(e); }
      busy = false; if (!gone) draw();
    }
    function leave() { if (lobby.phase === 'walk') { lobby.stop(); s.leave(); app.go('duel'); return; } s.leave(); note = ''; draw(); }
    async function copy() {
      const url = inviteLink(s.code!, 'duel');
      try { await navigator.clipboard.writeText(url); say('Link copied. Send it to your mate.'); } catch { say(url); }
    }
    function fight() {
      if (pick.against === 'mate') {
        if (s.state !== 'connected') { say("Get a code, or type your mate's code first."); return; }
        note = ''; lobby.press(); return;
      }
      const own = { ...app.profile.loadout, callsign: app.profile.callsign }, all = makeSetup(own, botLoadout(pick.bot!), true);
      pick.bot = nextBot(pick.bot);
      if (!walks(app)) { void app.play(all); return; }
      app.go('walkout', { setup: all, done: (l: Loadout) => void app.play({ ...all, players: [{ ...all.players[0], loadout: l }, { ...all.players[1], loadout: matched(all.players[1].loadout, l) }] }) });
    }

    const key = <T extends HTMLElement>(k: string, el: T) => { el.dataset.k = k; return el; };
    const small = (k: string, label: string, f: () => void, on = false, o: Record<string, string | number> = {}) => key(k, button(label, f, { fontSize: 28, height: 48, ...o }, on));
    const row = (...kids: (Node | false)[]) => h('div', { display: 'flex', alignItems: 'center', gap: 8 }, ...kids);
    const fill = (el: HTMLElement, name: string, line: string, colour: string) => el.replaceChildren(title(name, 30, { color: colour }), mono(line, 26, { marginTop: 4 }));

    function draw() {
      const focus = (document.activeElement as HTMLElement | null)?.dataset?.k;
      const mate = pick.against === 'mate', linked = mate && s.state === 'connected' && !!s.mate, guest = s.role === 'guest', wait = lobby.ready || lobby.phase === 'walk';
      const own = app.profile.loadout, them = linked ? s.mate!.loadout : botLoadout(pick.bot!);
      const pair = callsigns({ players: guest
        ? [{ id: 'you', team: 'blue', loadout: them, bot: false }, { id: 'me', team: 'red', loadout: { ...own, callsign: app.profile.callsign }, bot: false }]
        : [{ id: 'me', team: 'blue', loadout: { ...own, callsign: app.profile.callsign }, bot: false }, { id: 'you', team: 'red', loadout: them, bot: false }] });
      fill(mePlate, pair.me, `${SPECS[own.jet].name}, ${mate && !wait ? 'not ready' : 'ready'}`, MINT);
      if (mate && !linked) fill(youPlate, 'Your mate', s.state === 'lost' ? 'Lost, waiting' : s.state === 'waiting' ? 'On the way' : 'Not here yet', RED);
      else fill(youPlate, pair.you, `${SPECS[pick.same && !guest ? own.jet : them.jet].name}, ${!mate || s.mate!.ready ? 'ready' : 'not ready'}`, RED);

      // Who you fly against.
      const choose = (v: 'bot' | 'mate') => () => { if (v === 'bot' && s.role !== 'solo') s.leave(); pick.against = v; note = ''; draw(); };
      const second = !mate
        ? row(...SKILLS.map(([id, n]) => small(id, n, () => { app.profile.settings.difficulty = id; app.save(); draw(); }, app.profile.settings.difficulty === id, { flex: '1' })))
        : linked
          ? row(mono(s.mate!.ready ? `${pair.you} is ready.` : `${pair.you} is here.`, 30, { flex: '1' }), small('leave', 'Leave', leave))
          : s.code && s.role === 'host'
            ? row(mono('Code', 30), title(s.code, 54, { color: AMBER, flex: '1', letterSpacing: '4px' }), small('copy', 'Copy link', () => void copy()), small('leave', 'Cancel', leave))
            : row(small('host', 'Get a code', () => { if (!busy) void host(); }, false, { flex: '1' }), mono('or', 28), code, small('join', 'Join', () => void join(code.value)));
      const line = note || (!mate ? 'How good the bot is.' : lobby.phase === 'walk' ? `Waiting for ${pair.you} to get in.` : lobby.ready ? `Waiting for ${pair.you}.` : linked ? 'Both press Fight to start.' : s.code ? 'Send it to your mate. The fight waits for them.' : 'Play from anywhere, over the internet.');
      side.replaceChildren(
        row(small('bot', 'Bot', choose('bot'), !mate, { width: 116 }), small('mate', 'Mate', choose('mate'), mate, { width: 116 }), h('div', { flex: '1' }),
          !guest && small('same', 'Same jet', () => { pick.same = !pick.same; draw(); }, pick.same, pick.same ? { background: MINT } : {})),
        second, status);
      if (status.textContent !== line) status.textContent = line;

      // The design's bottom panel.
      const rules = h('div', { display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 10 }, ...RULES.map((x) => {
        const b = small(x.id, x.name, () => {
          if (guest) { say('Your mate picks the rule.'); return; }
          if (!x.stage1) { rule.textContent = `${x.blurb} Coming later.`; return; }
          // The chase was made for the canyon. Any other map still works.
          if (x.id === 'catmouse' && pick.rule !== 'catmouse') pick.map = 'canyon';
          pick.rule = x.id; draw();
        }, pick.rule === x.id && !guest, { height: 62, padding: '0 6px', fontSize: 30 });
        if (!x.stage1) { b.style.color = LILAC; b.style.borderColor = '#5a5288'; b.setAttribute('aria-disabled', 'true'); }
        return b;
      }));
      const line2 = guest ? 'Your mate picks the rule and the map.' : RULES.find((x) => x.id === pick.rule)!.blurb;
      if (rule.textContent !== line2) rule.textContent = line2;
      const maps = MAPS.map(([id, n]) => {
        const on = pick.map === id && !guest;
        const b = small(id, n, () => { if (guest) say('Your mate picks the map.'); else { pick.map = id; draw(); } }, on, { height: 56, width: 116, padding: 0, ...(on ? { background: MINT } : {}) });
        return b;
      });
      const go = key('fight', button(wait ? 'Waiting' : 'Fight', fight, { width: 150, height: 56, fontSize: 34, marginLeft: 12, border: 'none', background: wait ? MINT : AMBER, color: INK }));
      bottom.replaceChildren(rules, h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }, rule, h('div', { display: 'flex', gap: 8 }, ...maps, go)));
      if (focus) root.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus({ preventScroll: true });
    }
    const status = mono('', 26, { minHeight: 26, color: CREAM }), rule = mono('', 32);
    for (const el of [status, rule]) el.setAttribute('aria-live', 'polite');

    const menu = () => { lobby.stop(); s.leave(); app.go('main'); };
    root.append(
      picture('duel'), h('h1', { position: 'absolute', left: 48, top: 30, margin: 0, fontFamily: TITLE, fontWeight: 400, fontSize: 96, lineHeight: 1, color: CREAM, textShadow: `6px 6px 0 ${INK}` }, '1v1'),
      mePlate, youPlate, side, bottom, key('menu', button('Menu', menu, { position: 'absolute', right: 40, top: 28, width: 120 })),
    );
    if (screens.has('hangar')) root.append(key('jet', button('Change jet', () => app.go('hangar', { pick: true }), { position: 'absolute', left: 250, top: 264, height: 46, fontSize: 26 })));
    draw();
    root.querySelector<HTMLElement>('[data-k="fight"]')?.focus({ preventScroll: true });
    const keys = (e: KeyboardEvent) => { if (e.code === 'Escape' && !e.defaultPrevented) { e.preventDefault(); menu(); } };
    addEventListener('keydown', keys);

    const invite = typeof params.join === 'string' ? params.join.toUpperCase() : '';
    if (invite && s.role === 'solo') { pick.against = 'mate'; code.value = invite; void join(invite); }
    else if (params.rematch) {
      if (s.state === 'connected') lobby.press(true); else say('Your mate left. Get a new code, or fight a bot.');
    }
    kept?.resume();
    return () => { gone = true; removeEventListener('keydown', keys); lobby.left(); };
  },
};
export default def;
