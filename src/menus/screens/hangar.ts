import { Vector3 } from 'three';
import type { GunId, JetId, Loadout, ScreenDef, Skin, WeaponId } from '@/contracts';
import { GUN_ORDER, GUNS, STATION_NAMES, WEAPON_ORDER, WEAPONS } from '@/combat/weapons';
import { damp } from '@/core/math';
import { JET_ORDER, SPECS } from '@/flight/specs';
import { allPads, readPad } from '@/input';
import { SKINS } from '@/jets/skins';
import { AMBER, at, CREAM, css, h, INK, LILAC, MINT, mono, SHADOW, title } from '@/ui/kit';
import { fly, onEscape, type Outfit } from '../hangar/flow';
import { cleanName, NAME_MAX, NAMES, refusal, rounds, SAVED, savedOf, tidy, useSaved } from '../hangar/sets';
import { hangar, POSE } from '../hangar/stage';
import { compare, FRAME, GLASSY, gunIcon, icon, mark, pick, swatch } from '../hangar/widgets';

type Slot = 'jet' | 'gun' | 0 | 1 | 2 | 3 | 'paint' | 'name';
const PATTERNS: Record<Skin['pattern'], string> = { plain: 'Plain', splinter: 'Splinter', stripes: 'Stripes', digital: 'Digital' };
const LOCKED = 'Locked for now. It arrives in a later update.';
const HITS = { air: 'Hits jets', ground: 'Hits ground targets', both: 'Hits jets and ground targets' };
/** Something that can go in a slot. */
interface Option { id: string; name: string; blurb: string; facts?: string; labels?: string[]; bars?: readonly number[]; no?: string | null; art?: HTMLElement }

/**
 * The loadout screen: a jet, a gun, four weapons and paint, each a slot that opens a list. Five of them can be kept, and every change is kept at once.
 * Modes open it with outfit() from '../hangar/flow'. `pick: true` makes the main button go back to whoever opened it. With neither it is a test flight.
 */
const def: ScreenDef = {
  id: 'hangar',
  mount(root, app, params) {
    const ask = params as Partial<Outfit> & { pick?: boolean }, p = app.profile, stage = hangar(app), sound = app.sound;
    savedOf(p);
    let open: Slot | null = null, turn = 0, touched = false, trying: string | null = null, tapped: string | null = null, wait = 0;
    root.dataset.sounds = '';
    const play = (id: string, o?: Parameters<typeof sound.play>[1]) => sound.play(id, o);

    /* ---- what is in a slot, and what could be */
    const has = (s: Slot): string => (s === 'jet' ? p.loadout.jet : s === 'gun' ? p.loadout.gun! : s === 'paint' ? skinName(p.loadout.skin) : s === 'name' ? saved().name : p.loadout.stations[s]);
    const saved = () => p.saved!.list[p.saved!.at];
    const same = (a: Skin, b: Skin) => a.pattern === b.pattern && a.main === b.main && a.second === b.second && a.tips === b.tips;
    const skinName = (s: Skin) => (Object.keys(SKINS) as (keyof typeof SKINS)[]).find((k) => same(SKINS[k] as Skin, s)) ?? 'own';
    const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
    /** The loadout with something else in one slot. */
    const withIt = (s: Slot, id: string): Loadout => {
      const l = structuredClone(p.loadout);
      if (s === 'jet') l.jet = id as JetId; else if (s === 'gun') l.gun = id as GunId; else if (s === 'paint') l.skin = { ...(SKINS[id as keyof typeof SKINS] ?? l.skin) }; else if (s !== 'name') l.stations[s] = id as WeaponId;
      return tidy(l);
    };
    const options = (s: Slot): Option[] => {
      if (s === 'jet') return JET_ORDER.map((id) => ({ id, name: SPECS[id].name, blurb: SPECS[id].knownFor, facts: `${SPECS[id].rounds} of each missile`, labels: ['Speed', 'Turn', 'Armour', 'Weapons'], bars: SPECS[id].bars, no: SPECS[id].stage1 ? null : LOCKED }));
      if (s === 'gun') return GUN_ORDER.map((id) => ({ id, name: GUNS[id].name, blurb: GUNS[id].blurb, labels: ['Fire rate', 'Range', 'Damage'], bars: GUNS[id].bars, art: gunIcon(id, 150, 66) }));
      if (s === 'paint') return Object.keys(SKINS).map((id) => ({ id, name: cap(id), blurb: '', art: swatch(SKINS[id as keyof typeof SKINS] as Skin) }));
      if (s === 'name') return NAMES.map((id) => ({ id, name: id, blurb: '' }));
      return WEAPON_ORDER.map((id) => {
        const w = WEAPONS[id];
        return { id, name: w.name, blurb: w.blurb, facts: `${rounds(p.loadout.jet, id)} aboard. ${HITS[w.targets]}.`, labels: ['Range', 'Turning', 'Damage'], bars: w.bars, no: refusal(id, s), art: icon(id, 116, 51) };
      });
    };
    const slotName = (s: Slot) => (typeof s === 'number' ? STATION_NAMES[s] : { jet: 'Jet', gun: 'Gun', paint: 'Paint', name: 'Name' }[s]);

    /* ---- the room */
    const wear = (l: Loadout, drop: boolean, slot?: Slot) => {
      if (l.jet !== shown.jet || drop) stage.show(l.jet, l.skin, l.stations, drop);
      else { stage.jet.model.setSkin(l.skin); stage.arm(l.jet, l.stations, typeof slot === 'number' ? slot : undefined); }
      shown = l;
    };
    let shown: Loadout = structuredClone(p.loadout);
    /** Every change is kept straight away, in the loadout in use. */
    const keep = () => { saved().loadout = structuredClone(p.loadout); app.save(); };

    /* ---- left: the saved loadouts */
    const heading = title('Loadout', 60, { position: 'absolute', left: 32, top: 24, textShadow: SHADOW });
    const mine = Array.from({ length: SAVED }, (_, i) => {
      const name = h('span', { display: 'block', fontSize: 29, lineHeight: 1 }), line = h('span', { display: 'block', marginTop: 3, fontFamily: "VT323,'Courier New',monospace", fontSize: 23, lineHeight: 1 });
      const b = pick(() => swap(i), { width: '100%', height: 66, padding: '0 14px', textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden' }, name, line);
      return { b, name, line };
    });
    const rename = pick(() => show('name'), { height: 48, fontSize: 26, width: '100%' }, 'Rename');
    const step = mono('', 24, { textShadow: SHADOW });
    const left = at({ left: 32, top: 100, width: 252, display: 'flex', flexDirection: 'column', gap: 8 }, ...mine.map((x) => x.b), rename, step);
    // Level with the main button, so that holding down never ends up on Back.
    const back = pick(() => leave(), { position: 'absolute', left: 32, bottom: 44, width: 120, height: 54, fontSize: 28 }, 'Back');
    const swap = (i: number) => { if (open !== null) return; const jet = p.loadout.jet; play('ui-tab'); useSaved(p, i); app.save(); wear(structuredClone(p.loadout), p.loadout.jet !== jet); draw(); };

    /* ---- right: the slots */
    const rows = (['jet', 'gun', 0, 1, 2, 3, 'paint'] as Slot[]).map((s) => {
      const pic = h('span', { flex: 'none', width: 110, height: 49, display: 'flex', alignItems: 'center', justifyContent: 'center' }), what = h('span', { display: 'block', fontSize: 30, lineHeight: 1, whiteSpace: 'nowrap' }), count = h('span', { marginLeft: 'auto', fontSize: 28 });
      const b = pick(() => show(s), { height: 70, padding: '0 14px 0 10px', display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left' },
        pic, h('span', {}, h('span', { display: 'block', fontFamily: "VT323,'Courier New',monospace", fontSize: 23, lineHeight: 1, marginBottom: 2 }, typeof s === 'number' ? `${s + 1}  ${slotName(s)}` : slotName(s)), what), count);
      b.dataset.slot = String(s);
      return { s, b, pic, what, count };
    });
    const note = mono('', 25, { color: AMBER, background: INK, padding: '7px 12px', lineHeight: 1.05 });
    note.setAttribute('role', 'status');
    const go = pick(() => { play('ready'); if (ask.setup) fly(app, ask.setup(structuredClone(p.loadout))); else if (ask.pick) app.back(); else fly(app); }, { position: 'absolute', right: 32, bottom: 28, width: 400, height: 86, fontSize: 46, background: AMBER, color: INK }, ask.setup ? 'Fly' : ask.pick ? 'Done' : 'Test flight');
    go.classList.add('on');
    const right = at({ right: 32, top: 28, width: 400, display: 'flex', flexDirection: 'column', gap: 8 }, ...rows.map((r) => r.b), note);

    /* ---- the list for one slot, and what the highlighted thing does */
    const list = at({ right: 32, top: 28, bottom: 28, width: 560, boxSizing: 'border-box', padding: '18px 20px', display: 'none', flexDirection: 'column', gap: 14, background: GLASSY, border: FRAME });
    const info = at({ left: 32, bottom: 28, width: 784, minHeight: 176, boxSizing: 'border-box', padding: '16px 22px', display: 'none', flexDirection: 'column', gap: 10, background: GLASSY, border: FRAME });
    info.setAttribute('aria-live', 'polite');
    const describe = (s: Slot, o: Option) => {
      const now = options(s).find((x) => x.id === has(s)), on = o.id === now?.id;
      info.style.display = o.bars || o.blurb ? 'flex' : 'none';
      info.replaceChildren(
        h('div', { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 20 }, title(o.name, 38), mono(o.no ? '' : on ? 'On your jet' : touched ? 'Tap again to fit it' : '', 27, { color: on ? MINT : AMBER, whiteSpace: 'nowrap' })),
        mono(o.no ?? [o.blurb, o.facts].filter(Boolean).map((t) => (/[.!]$/.test(t!) ? t : `${t}.`)).join(' '), 28, { color: o.no ? AMBER : CREAM, lineHeight: 1.05 }),
        o.bars ? h('div', { display: 'flex', gap: 26, marginTop: 'auto' }, ...o.labels!.map((n, i) => compare(n, o.bars![i], now?.bars?.[i] ?? o.bars![i], o.labels!.length > 3 ? 160 : 200))) : null!);
    };
    const show = (s: Slot) => {
      open = s; turn = 0; trying = tapped = has(s); play('ui-pick');
      const all = options(s), weapon = typeof s === 'number', two = s !== 'gun';
      const cards = all.map((o) => {
        const b = pick(() => choose(o), { height: weapon ? 92 : s === 'gun' ? 112 : s === 'jet' ? 74 : 66, padding: '0 10px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', fontSize: weapon ? 27 : s === 'gun' ? 36 : 28, minWidth: 0, lineHeight: 1 },
          o.art && css(o.art, { opacity: o.no ? '.4' : '1' }), h('span', {}, o.name, o.no && h('span', { display: 'block', fontFamily: "VT323,'Courier New',monospace", fontSize: 22, lineHeight: 1, marginTop: 2 }, /^Locked/.test(o.no) ? 'Locked' : "Won't fit")));
        if (s === 'paint') b.style.justifyContent = 'space-between';
        if (o.no) { b.setAttribute('aria-disabled', 'true'); css(b, { color: LILAC, borderColor: '#7b729e' }); }
        if (o.id === has(s)) mark(b, true);
        b.onfocus = () => preview(o); b.onpointerenter = (e) => { if (e.pointerType === 'mouse') preview(o); };
        return b;
      });
      /** The first tap on a touch screen shows it, the second fits it. A mouse or a controller has already been over it. */
      const choose = (o: Option) => {
        if (o.no) { play('ui-no'); preview(o); return; }
        if (touched && tapped !== o.id && s !== 'paint' && s !== 'name') { play('ui-move'); preview(o); return; }
        if (s === 'name') saved().name = o.id; else p.loadout = withIt(s, o.id);
        keep(); play(weapon ? 'weapon-hang' : s === 'gun' ? 'gun' : s === 'paint' ? 'skin' : 'ui-pick'); close(true);
      };
      const preview = (o: Option) => {
        trying = o.id; describe(s, o);
        clearTimeout(wait);
        if (s === 'name') return;
        const l = o.no ? structuredClone(p.loadout) : withIt(s, o.id);
        // Running down the list should not drop fourteen jets on the floor.
        wait = window.setTimeout(() => { if (open === s && JSON.stringify(l) !== JSON.stringify(shown)) { wear(l, l.jet !== shown.jet, s); aim = framing(); } }, s === 'jet' ? 160 : 40);
      };
      list.replaceChildren(
        h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, title(s === 'name' ? 'Name this loadout' : s === 'paint' ? 'Paint' : `Pick a ${weapon ? 'weapon' : s}`, 42), pick(() => close(false), { height: 50, width: 110, fontSize: 27 }, 'Back')),
        ...(weapon ? [mono(`${s + 1}  ${slotName(s)}, both sides`, 27, { color: LILAC, marginTop: -8 })] : []),
        h('div', { display: 'grid', gridTemplateColumns: two ? 'repeat(2, minmax(0, 1fr))' : '1fr', gap: 10 }, ...cards),
        ...(s === 'paint' ? ownPaint() : s === 'name' ? [typed()] : []));
      describe(s, all.find((o) => o.id === has(s)) ?? all[0]);
      draw();
      (cards[all.findIndex((o) => o.id === has(s))] ?? cards[0]).focus({ preventScroll: true });
    };
    const close = (fitted: boolean) => {
      const s = open;
      if (s === null) return;
      open = null; turn = 0; clearTimeout(wait);
      if (!fitted) play('ui-back');
      if (JSON.stringify(shown) !== JSON.stringify(p.loadout)) wear(structuredClone(p.loadout), false, fitted ? s : undefined);
      draw();
      (s === 'name' ? rename : rows.find((r) => r.s === s)!.b).focus({ preventScroll: true });
    };
    /** Own colours: a pattern and three colours, seen on the jet at once. */
    const ownPaint = () => {
      const set = (skin: Skin, done = true) => { p.loadout.skin = skin; stage.jet.model.setSkin(skin); shown = structuredClone(p.loadout); if (done) { keep(); play('skin'); } };
      const pats = (Object.keys(PATTERNS) as Skin['pattern'][]).map((k) => { const b = pick(() => { set({ ...p.loadout.skin, pattern: k }); pats.forEach((x) => mark(x.b, x.k === k)); }, { height: 56, fontSize: 26, padding: 0 }, PATTERNS[k]); mark(b, p.loadout.skin.pattern === k); return { k, b }; });
      const wells = ([['main', 'Main'], ['second', 'Second'], ['tips', 'Tips']] as const).map(([k, label]) => {
        const i = h('input', { width: 76, height: 48, padding: 0, border: FRAME, background: INK, boxSizing: 'border-box', cursor: 'pointer' }) as HTMLInputElement;
        i.type = 'color'; i.value = p.loadout.skin[k]; i.setAttribute('aria-label', `${label} colour`);
        i.oninput = () => set({ ...p.loadout.skin, [k]: i.value }, false); i.onchange = () => set({ ...p.loadout.skin, [k]: i.value });
        return h('label', { display: 'flex', alignItems: 'center', gap: 10, fontSize: 27 }, label, i);
      });
      return [title('Your own', 34, { marginTop: 14 }), h('div', { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }, ...pats.map((x) => x.b)), h('div', { display: 'flex', justifyContent: 'space-between' }, ...wells)];
    };
    const typed = () => {
      const i = h('input', { flex: '1', minWidth: 0, height: 60, boxSizing: 'border-box', padding: '0 14px', background: INK, color: CREAM, border: FRAME, borderRadius: 0, fontFamily: "VT323,'Courier New',monospace", fontSize: 34, userSelect: 'text', webkitUserSelect: 'text' }) as HTMLInputElement;
      Object.assign(i, { maxLength: NAME_MAX, value: saved().name, autocomplete: 'off', spellcheck: false }); i.setAttribute('aria-label', 'Name of this loadout');
      const done = () => { const n = cleanName(i.value); if (!n) { play('ui-no'); return; } saved().name = n; keep(); play('ui-pick'); close(true); };
      i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } if (e.key !== 'Escape' && !e.key.startsWith('Arrow')) e.stopPropagation(); };
      return h('div', { display: 'flex', gap: 10, marginTop: 14 }, i, pick(done, { width: 130, height: 60, fontSize: 30 }, 'Save'));
    };

    /* ---- numbers on the jet that match the rows */
    const tags = STATION_NAMES.map((_n, i) => at({ left: 0, top: 0, width: 30, height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, lineHeight: 1, border: `2px solid ${CREAM}`, pointerEvents: 'none' }, String(i + 1)));

    const draw = () => {
      const l = p.loadout, picking = open !== null;
      left.style.display = right.style.display = picking ? 'none' : 'flex'; go.style.display = back.style.display = heading.style.display = picking ? 'none' : 'block';
      list.style.display = picking ? 'flex' : 'none'; if (!picking) info.style.display = 'none';
      mine.forEach((m, i) => { const x = p.saved!.list[i]; m.name.textContent = x.name; m.line.textContent = `${SPECS[x.loadout.jet].name}`; mark(m.b, i === p.saved!.at); });
      for (const r of rows) {
        const o = options(r.s).find((x) => x.id === has(r.s));
        r.what.textContent = o?.name ?? 'Your own';
        r.count.textContent = typeof r.s === 'number' ? `x${rounds(l.jet, l.stations[r.s])}` : '';
        r.pic.replaceChildren(typeof r.s === 'number' ? icon(l.stations[r.s], 110, 49) : r.s === 'gun' ? gunIcon(l.gun!, 110, 49) : r.s === 'paint' ? swatch(l.skin) : jetBars(l.jet));
      }
      note.textContent = ask.note?.(structuredClone(l)) ?? ''; note.style.display = note.textContent ? 'block' : 'none';
      aim = framing();
    };
    /** The jet's four bars, small. */
    const jetBars = (id: JetId) => h('span', { display: 'flex', flexDirection: 'column', gap: 4 }, ...SPECS[id].bars.map((v) => h('span', { display: 'block', width: 84, height: 7, border: `1px solid ${CREAM}` }, h('span', { display: 'block', width: `${(v / 6) * 100}%`, height: '100%', background: MINT }))));

    /* ---- the camera: the whole jet between the panels, or close on the slot */
    interface View { yaw: number; x: number; y: number; z: number; high: number; away: number; centre: number; zoom: number }
    const near = new Vector3();
    /** 1200 stage pixels cover one metre from one metre away, at this field of view. */
    const PX = 1200, WALL = 38, LENS = Math.tan((37.3 * Math.PI) / 360);
    const framing = (): View => {
      const spec = SPECS[shown.jet], s = open, picking = s !== null, wide = picking ? 740 : 660, centre = picking ? 424 : 646;
      const whole = Math.max(spec.length, spec.halfSpan * 1.7) * 1.06 * PX / wide;
      if (typeof s === 'number') {
        const yaw = POSE + (s === 0 ? 0.1 : 0.45), t = stage.jet.model.hardpoints[s * 2]; near.copy(t).applyAxisAngle(UP, yaw);
        return { yaw, x: near.x, y: Math.max(1.1, t.y + stage.jet.model.root.position.y), z: near.z, high: 0.5, away: 13 + near.z, centre, zoom: 1 };
      }
      if (s === 'gun') { const yaw = POSE + 0.35; near.set(0, 0, -spec.length * 0.3).applyAxisAngle(UP, yaw); return { yaw, x: near.x, y: 2, z: near.z, high: 0.8, away: 15 + near.z, centre, zoom: 1 }; }
      // The room ends behind the camera, so for the longest jets the lens widens instead of stepping back through the wall.
      return { yaw: POSE, x: 0, y: picking ? 2.6 : 3, z: 0, high: 2.2 + Math.min(whole, WALL) * 0.07, away: Math.min(whole, WALL), centre, zoom: Math.min(1, WALL / whole) };
    };
    const UP = new Vector3(0, 1, 0), eye = new Vector3(), to = new Vector3();
    let grab: number | null = null, spin = 0;
    const pad = at({ inset: 0, cursor: 'grab', touchAction: 'none' });
    pad.onpointerdown = (e) => { grab = e.clientX; pad.setPointerCapture(e.pointerId); pad.style.cursor = 'grabbing'; };
    pad.onpointermove = (e) => { if (grab === null) return; spin = ((e.clientX - grab) / Math.max(320, innerWidth)) * 5; turn += spin; grab = e.clientX; };
    pad.onpointerup = pad.onpointercancel = () => { grab = null; pad.style.cursor = 'grab'; };

    root.append(pad, ...tags, heading, left, back, right, go, info, list);
    wear(shown, true);
    let aim: View = framing(); draw();
    const cam = { ...aim };
    stage.yaw = aim.yaw;
    // L1 and R1, or Q and E, step through the saved ones. Whatever is already down when the screen opens does not count.
    let was: Set<string> | null = null;
    const pads = () => { const s = new Set<string>(); for (const g of allPads()) { const x = readPad(g); if (x.kind !== 'dji') for (const c of ['Pad4', 'Pad5']) if (x.down.has(c)) s.add(c); } return s; };
    const stop = stage.run(app, (dt) => {
      const now = pads();
      if (was && open === null) { if (now.has('Pad4') && !was.has('Pad4')) swap(p.saved!.at - 1); if (now.has('Pad5') && !was.has('Pad5')) swap(p.saved!.at + 1); }
      was = now;
      const hint = app.input.active === 'touch' || app.input.active === 'dji' ? '' : app.input.active === 'mouse' ? 'Q and E switch loadout' : 'L1 and R1 switch loadout';
      if (step.textContent !== hint) step.textContent = hint;
      if (grab === null && Math.abs(spin) > 1e-4) { turn += spin; spin *= Math.exp(-dt * 4); }
      for (const k of ['x', 'y', 'z', 'high', 'away', 'centre', 'zoom'] as const) cam[k] = damp(cam[k], aim[k], 7, dt);
      stage.yaw = damp(stage.yaw, aim.yaw + turn, 9, dt);
      // Sideways, so that the point looked at lands in the middle of the free part of the screen.
      const dist = cam.away - cam.z, off = ((720 - cam.centre) * dist) / (PX * cam.zoom);
      stage.fov((Math.atan(LENS / cam.zoom) * 360) / Math.PI);
      stage.look(eye.set(cam.x + off, cam.y + cam.high, cam.away), to.set(cam.x + off, cam.y, cam.z));
      tags.forEach((t, i) => {
        const on = open === i, a = stage.project(stage.spot(stage.jet.model.hardpoints[i * 2])), b = stage.project(stage.spot(stage.jet.model.hardpoints[i * 2 + 1])), q = stage.jet.root.localToWorld(near.copy(stage.jet.model.hardpoints[i * 2])).z >= stage.jet.root.localToWorld(near.copy(stage.jet.model.hardpoints[i * 2 + 1])).z ? a : b;
        css(t, { display: (open === null || on) && q.ahead ? 'flex' : 'none', left: Math.round(q.x - 15), top: Math.round(q.y + 14), background: on ? AMBER : INK, color: on ? INK : CREAM });
      });
    });
    go.focus({ preventScroll: true });
    const leave = () => { play('ui-back'); app.back(); };
    const esc = onEscape(app, () => (open !== null ? close(false) : leave()));
    const key = (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName === 'INPUT' || e.repeat) return; if (e.code === 'KeyQ') swap(p.saved!.at - 1); if (e.code === 'KeyE') swap(p.saved!.at + 1); };
    // What was showing before this tap: the tap itself moves the highlight.
    const how = (e: PointerEvent) => { touched = e.pointerType === 'touch'; tapped = trying; }, typing = () => { touched = false; };
    addEventListener('keydown', key); addEventListener('keydown', typing); root.addEventListener('pointerdown', how, true);
    return () => { stop(); esc(); clearTimeout(wait); removeEventListener('keydown', key); removeEventListener('keydown', typing); };
  },
};
export default def;
