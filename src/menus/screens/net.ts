import type { App, MatchSetup, ModeId, ScreenDef } from '@/contracts';
import { screens } from '@/engine/content';
import { SPECS } from '@/flight/specs';
import { cleanCode, inviteLink, nameFor, pingOf } from '@/net';
import { AMBER, at, button, CREAM, h, INK, MINT, MONO, PANEL, picture, RED, title } from '@/ui/kit';

/**
 * The lobby, styled like design/screens/Duel.dc.html. Open it with go('net', { mode: 'strike' }).
 * `setup` in the params overrides map, seed and the like. `join` joins that code at once. `back` names the screen to leave to.
 */
const MODES: Partial<Record<ModeId, { name: string; line: string; setup: Pick<MatchSetup, 'map' | 'seed'> }>> = {
  strike: { name: 'Carrier strike', line: 'Two jets, one dam. Send your friend the code.', setup: { map: 'snow', seed: 7 } },
  raid: { name: 'Compound raid', line: 'Two helicopters, one book. Send your friend the code.', setup: { map: 'compound', seed: 41 } },
  halla: { name: 'Light for Halla', line: 'Two jets, one ship. Send your friend the code.', setup: { map: 'strait', seed: 23 } },
  duel: { name: '1v1', line: 'Head-on start. First to 5.', setup: { map: 'islands', seed: 7 } },
  bots: { name: 'Bot fights', line: 'You two against five waves. Send your friend the code.', setup: { map: 'islands', seed: 7 } },
  free: { name: 'Free flight', line: 'No score. Just fly together.', setup: { map: 'islands', seed: 7 } },
};
const plate = (left: number, top: number, colour: string) => {
  const name = title('', 30, { color: colour }), line = h('div', { fontSize: 26, lineHeight: 1, marginTop: 4 });
  return { box: at({ left, top, padding: '8px 16px', background: INK, border: `3px solid ${colour}` }, name, line), name, line };
};

function mount(root: HTMLElement, app: App, params: Record<string, unknown>) {
  const s = app.session, id = (MODES[params.mode as ModeId] ? params.mode : 'strike') as ModeId, mode = MODES[id]!;
  let ready = false, said = String(params.message ?? ''), busy = false, copied = false, drawn = '';
  const me = plate(250, 170, MINT), mate = plate(1080, 90, RED);
  const line = h('div', { fontSize: 32, lineHeight: 1 }), row = h('div', { display: 'flex', alignItems: 'center', gap: 10, height: 62 }), foot = h('div', { display: 'flex', gap: 8 });
  line.setAttribute('role', 'status');
  const heading = title(s.role === 'guest' || params.join ? 'Play together' : mode.name, 96, { position: 'absolute', left: 48, top: 30, whiteSpace: 'nowrap', textShadow: `6px 6px 0 ${INK}` });
  const input = h('input', { width: 190, height: 62, boxSizing: 'border-box', background: INK, color: CREAM, border: `3px solid ${CREAM}`, borderRadius: 0, fontFamily: MONO, fontSize: 44, textAlign: 'center', letterSpacing: '6px', textTransform: 'uppercase', userSelect: 'text', webkitUserSelect: 'text' }) as HTMLInputElement;
  Object.assign(input, { maxLength: 4, autocomplete: 'off', spellcheck: false, placeholder: 'CODE' });
  input.setAttribute('aria-label', 'Code from your friend');
  input.dataset.id = 'code';
  input.oninput = () => { input.value = cleanCode(input.value); };
  input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') join(input.value); };

  // The host's jet tells the guest, who only has a code, that this is the raid. The raid picks its own weapons.
  const loadout = () => ({ ...app.profile.loadout, ...(id === 'raid' && s.role !== 'guest' ? { jet: 'uh60' as const } : {}), callsign: app.profile.callsign || app.profile.loadout.callsign });
  const raid = () => id === 'raid' || (s.role === 'guest' && s.mate?.loadout.jet === 'uh60');
  const run = async (what: () => Promise<unknown>) => {
    busy = true; said = '';
    try { await what(); } catch (e) { const m = (e as Error).message; if (m !== 'Cancelled') said = m; }
    busy = false; draw();
  };
  const host = () => { s.setReady(loadout(), false); void run(() => s.host()); };
  const join = (code: string) => {
    if (cleanCode(code).length < 4) { said = 'A code is four letters.'; return draw(); }
    s.setReady(loadout(), false); void run(() => s.join(cleanCode(code)));
  };
  const start = () => {
    const friend = s.mate!, more = (params.setup ?? {}) as Partial<MatchSetup>;
    s.start({
      ...mode.setup, ...more, mode: id, me: s.me,
      players: [
        { id: s.me, team: 'blue', loadout: loadout(), bot: false },
        { id: friend.id, team: id === 'duel' ? 'red' : 'blue', loadout: friend.loadout, bot: false },
      ],
    });
  };
  const copy = async () => {
    const url = inviteLink(s.code!, 'net');
    try { await navigator.clipboard.writeText(url); copied = true; setTimeout(() => { copied = false; draw(); }, 2000); } catch { said = url; }
    draw();
  };
  const leave = () => { s.leave(); app.go(params.back ? String(params.back) : 'main'); };

  const draw = () => {
    const linked = s.state === 'connected' && !!s.mate, first = s.me === 'p1', both = linked && ready && s.mate!.ready;
    if (!linked) ready = false;
    const status = s.state === 'lost' ? 'Connection lost. Trying to get it back.'
      : said || (busy ? (first ? 'Making a code.' : `Joining ${s.code ?? ''}.`)
      : both ? (first ? 'Both ready.' : `Waiting for ${s.mate!.callsign} to start.`)
      : linked ? (ready ? `Waiting for ${s.mate!.callsign}.` : 'Connected. Press Ready when you are.')
      : s.code ? 'Give your friend the code, or send the link.' : mode.line);
    const key = JSON.stringify([status, s.state, s.code, s.mate, ready, busy, copied]);
    if (key === drawn) return;
    drawn = key;
    if (s.role === 'guest') heading.textContent = raid() ? MODES.raid!.name : 'Play together';
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.id;
    line.textContent = status;
    const mine = first ? me : mate, theirs = first ? mate : me, ping = pingOf(s);
    mine.name.textContent = nameFor(loadout().callsign, s.me);
    mine.line.textContent = `${raid() ? 'Black Hawk' : SPECS[app.profile.loadout.jet].name}, ${ready ? 'ready' : 'not ready'}`;
    theirs.name.textContent = s.mate?.callsign ?? (first ? 'Player 2' : 'Player 1');
    theirs.line.textContent = s.mate ? `${raid() ? 'Black Hawk' : SPECS[s.mate.loadout.jet]?.name ?? 'Jet'}, ${s.mate.ready ? 'ready' : 'not ready'}` : 'Not here yet';
    theirs.box.title = ping === null ? '' : `${ping} ms`;
    const b = (name: string, label: string, f: () => void, st: Parameters<typeof button>[2] = {}, on = false) => { const x = button(label, f, { height: 62, ...st }, on); x.dataset.id = name; return x; };
    if (s.state === 'idle') {
      row.replaceChildren(b('host', 'Make a code', host, { width: 220 }, true), h('div', { fontSize: 32, lineHeight: 1, padding: '0 10px' }, 'or enter the one your friend made'), input, b('join', 'Join', () => join(input.value), { width: 130 }));
    } else if (s.code) {
      const code = title(s.code, 76, { color: AMBER, letterSpacing: '8px', padding: '0 18px 0 4px' });
      code.dataset.code = s.code;
      row.replaceChildren(h('div', { fontSize: 32, lineHeight: 1 }, 'Code'), code, ...(first && !linked ? [b('copy', copied ? 'Copied' : 'Copy link', () => void copy(), { width: 170 }, true)] : []));
    } else row.replaceChildren();
    const small = { height: 56, fontSize: 28 }, big = { width: 170, height: 56, fontSize: 34, marginLeft: 12 };
    foot.replaceChildren(
      ...(screens.has('hangar') && s.state !== 'lost' ? [b('hangar', 'Loadout', () => app.go('hangar', { pick: true }), { width: 170, ...small })] : []),
      b('leave', s.state === 'idle' ? 'Back' : 'Leave', leave, { width: 116, ...small }),
      ...(both && first ? [b('ready', 'Start', start, big, true)] : linked ? [b('ready', ready ? 'Not ready' : 'Ready', () => { ready = !ready; s.setReady(loadout(), ready); draw(); }, big, !ready)] : []),
    );
    const next = root.querySelector<HTMLElement>(`[data-id="${focus ?? 'host'}"]`) ?? (focus ? root.querySelector<HTMLElement>('[data-id="copy"],[data-id="ready"]') : null);
    next?.focus({ preventScroll: true });
  };

  root.append(
    picture('duel'), heading, me.box, mate.box,
    at({ left: 32, right: 32, bottom: 28, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14, background: PANEL, border: `3px solid ${CREAM}` },
      row, h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }, line, foot)),
  );
  const offs = [s.onChange(draw), s.onStart((setup) => void app.play(setup))];
  // Coming back from the hangar or a match: the friend sees the new jet, and nobody is ready yet.
  if (s.state !== 'idle') s.setReady(loadout(), false);
  draw();
  root.querySelector<HTMLElement>('[data-id="host"],[data-id="ready"]')?.focus({ preventScroll: true });
  if (params.join && s.state === 'idle') join(String(params.join));
  return () => { for (const f of offs) f(); };
}
const def: ScreenDef = { id: 'net', mount };
export default def;
