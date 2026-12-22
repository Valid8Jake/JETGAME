import { Vector3 } from 'three';
import type { JetId, ScreenDef, Skin } from '@/contracts';
import { JET_ORDER, SPECS } from '@/flight/specs';
import { damp } from '@/core/math';
import { SKINS } from '@/jets/skins';
import { AMBER, at, css, h, INK, RED, title } from '@/ui/kit';
import { myLoadout, onEscape } from '../hangar/flow';
import { hangar, POSE } from '../hangar/stage';
import { FRAME, GLASSY, mark, meter, pick } from '../hangar/widgets';
const LABEL: Record<Skin['pattern'], string> = { plain: 'Plain', splinter: 'Splinter', stripes: 'Stripes', digital: 'Digital' };
/** design/screens/Hangar.dc.html in a real room. `pick: true` makes the main button go back to whoever opened it. */
const def: ScreenDef = {
  id: 'hangar',
  mount(root, app, params) {
    const me = myLoadout(app), stage = hangar(app), sound = app.sound;
    const same = (a: Skin, b: Skin) => a.pattern === b.pattern && a.main === b.main && a.second === b.second && a.tips === b.tips;
    const name = h('h1', { margin: 0, fontFamily: "'Jersey 10','Trebuchet MS',sans-serif", fontWeight: 400, height: 42, lineHeight: '42px', whiteSpace: 'nowrap' });
    const meters = ['Speed', 'Turn', 'Armour', 'Weapons'].map((n) => { const m = meter(136); return { m, el: h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, h('span', { fontSize: 26, lineHeight: 1 }, n), m.el) }; });
    const cobra = title('Can do the cobra', 26, { display: 'inline-block', padding: '5px 12px', background: RED, color: INK });
    const known = h('div', { fontSize: 21, lineHeight: '18px' });
    const stats = at({ left: 32, top: 32, width: 300, boxSizing: 'border-box', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14, background: GLASSY, border: FRAME }, name, ...meters.map((x) => x.el), h('div', { height: 36 }, cobra, known));
    const note = at({ left: 32, bottom: 146, padding: '6px 14px', background: INK, fontSize: 27, lineHeight: 1, visibility: 'hidden' });
    note.setAttribute('role', 'status');
    let hide = 0;
    const say = (t: string) => { note.textContent = t; note.style.visibility = 'visible'; clearTimeout(hide); hide = window.setTimeout(() => { note.style.visibility = 'hidden'; }, 3500); };

    const jets = JET_ORDER.map((id) => {
      const open = SPECS[id].stage1;
      const b = pick(() => { if (!open) { sound.play('ui-no'); say(`${SPECS[id].name} is locked for now. It arrives in a later update.`); return; } if (id === me.jet) return; me.jet = id; app.save(); sound.play('ui-pick'); draw(true); },
        { height: 50, padding: '0 6px', fontSize: 25, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 });
      if (!open) {
        // A small padlock, so locked reads without colour.
        const lock = h('span', { position: 'relative', width: 14, height: 11, background: 'currentColor', marginTop: 7, flex: 'none' }, at({ left: 2, top: -8, width: 10, height: 9, boxSizing: 'border-box', border: '3px solid currentColor', borderBottom: 'none' }));
        b.append(lock); b.setAttribute('aria-label', `${SPECS[id].name}, locked`);
      }
      b.append(SPECS[id].name);
      return { id, b, open };
    });
    const swatch = (s: Skin) => [s.main, s.second, s.tips].map((c) => h('span', { width: 16, height: 26, background: c }));
    const skinRow = { width: 224, height: 54, padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 28 };
    const skins = (Object.keys(SKINS) as (keyof typeof SKINS)[]).map((k) => ({ s: SKINS[k] as Skin, b: pick(() => { me.skin = { ...SKINS[k] }; paint(); }, skinRow, k[0].toUpperCase() + k.slice(1), h('span', { display: 'flex', border: `2px solid ${INK}` }, ...swatch(SKINS[k]))) }));
    const mix = h('span', { display: 'flex', border: `2px solid ${INK}` });
    const own = pick(() => { const on = tray.style.display === 'none'; tray.style.display = on ? 'flex' : 'none'; own.setAttribute('aria-expanded', String(on)); sound.play('ui-pick'); }, skinRow, 'Own colours', mix);

    // Own colours: pattern and three colours.
    const wells = ([['main', 'Main'], ['second', 'Second'], ['tips', 'Tips']] as const).map(([k, label]) => {
      const i = h('input', { width: 74, height: 40, padding: 0, border: FRAME, background: INK, boxSizing: 'border-box', cursor: 'pointer' }) as HTMLInputElement;
      i.type = 'color'; i.setAttribute('aria-label', `${label} colour`);
      i.oninput = () => { me.skin = { ...me.skin, [k]: i.value }; paint(false); };
      i.onchange = () => paint();
      return { k, i, el: h('label', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 27 }, label, i) };
    });
    const patterns = (Object.keys(LABEL) as Skin['pattern'][]).map((p) => ({ p, b: pick(() => { me.skin = { ...me.skin, pattern: p }; paint(); }, { height: 42, fontSize: 24, padding: 0 }, LABEL[p]) }));
    const tray = at({ right: 268, top: 32, width: 250, boxSizing: 'border-box', padding: '16px 18px', display: 'none', flexDirection: 'column', gap: 10, background: GLASSY, border: FRAME },
      title('Own colours', 32), ...wells.map((w) => w.el), h('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }, ...patterns.map((x) => x.b)));

    const paint = (keep = true) => { stage.jet.model.setSkin(me.skin); if (keep) { app.save(); sound.play('skin'); } draw(false); };
    const leave = () => { if (params.pick) app.back(); else app.go('board', { setup: params.setup, done: params.done }); };
    const weapons = pick(() => { sound.play('ui-pick'); app.go('loadout', { ...params, fromHangar: true }); }, { marginTop: 12, height: 60, fontSize: 32 }, 'Weapons');
    const getIn = pick(() => { sound.play('ui-pick'); leave(); }, { height: 66, fontSize: 34, background: AMBER, color: INK, border: 'none' }, params.pick ? 'Use this jet' : 'Get in');
    getIn.classList.add('on');
    const back = pick(() => app.back(), { position: 'absolute', left: 32, top: 338, width: 110, height: 46, fontSize: 27 }, 'Back');

    let far = 1;
    const draw = (drop: boolean) => {
      const s = SPECS[me.jet];
      name.textContent = s.name; name.style.fontSize = `${Math.min(42, Math.floor(620 / s.name.length))}px`;
      far = Math.max(1, Math.min(1.33, s.length / 22)); s.bars.forEach((v, i) => meters[i].m.set(v / 6));
      cobra.style.display = s.cobra ? 'inline-block' : 'none'; known.style.display = s.cobra ? 'none' : 'block'; known.textContent = s.knownFor;
      for (const j of jets) { mark(j.b, j.id === me.jet); if (!j.open) css(j.b, { color: '#a79fc4', borderColor: '#8d86ad' }); }
      let found = false;
      for (const k of skins) { const on = same(k.s, me.skin); found ||= on; mark(k.b, on); }
      mark(own, !found); mix.replaceChildren(...swatch(me.skin));
      for (const w of wells) w.i.value = me.skin[w.k];
      for (const p of patterns) mark(p.b, p.p === me.skin.pattern);
      if (drop) stage.show(me.jet as JetId, me.skin, me.stations, true);
    };
    // Drag anywhere on the room to spin the stand.
    const pad = at({ inset: 0, cursor: 'grab', touchAction: 'none' });
    let grab: number | null = null, spin = 0;
    pad.onpointerdown = (e) => { grab = e.clientX; pad.setPointerCapture(e.pointerId); pad.style.cursor = 'grabbing'; };
    pad.onpointermove = (e) => { if (grab === null) return; spin = ((e.clientX - grab) / Math.max(320, innerWidth)) * 5; stage.yaw += spin; grab = e.clientX; };
    pad.onpointerup = pad.onpointercancel = () => { grab = null; pad.style.cursor = 'grab'; };

    root.append(pad, stats, back, note, tray,
      at({ right: 32, top: 32, width: 224, display: 'flex', flexDirection: 'column', gap: 8 }, ...skins.map((k) => k.b), own, weapons, getIn),
      at({ left: 32, right: 32, bottom: 28, display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 8 }, ...jets.map((j) => j.b)));
    stage.mood = 'stand'; stage.yaw = POSE; stage.pilot.root.visible = stage.mate.root.visible = stage.ladder.visible = false; stage.mateJet(null);
    stage.fov(37.3); 
    // Long jets need more room between the panels, so the camera steps back for them.
    const eye = new Vector3(), aim = new Vector3(0, 3.47, 0);
    let away = 0;
    const frame = (dt: number) => { away = away ? damp(away, far, 5, dt) : far; stage.look(eye.set(0, 6.9 * (0.4 + 0.6 * away), 29 * away), aim); };
    const stop = stage.run(app, (dt) => { frame(dt); if (grab === null && Math.abs(spin) > 1e-4) { stage.yaw += spin; spin *= Math.exp(-dt * 4); } });
    draw(true);
    getIn.focus({ preventScroll: true });
    const esc = onEscape(app, () => app.back());
    return () => { stop(); esc(); clearTimeout(hide); };
  },
};
export default def;
