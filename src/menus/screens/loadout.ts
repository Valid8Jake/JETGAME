import { Vector3 } from 'three';
import type { ScreenDef } from '@/contracts';
import { STATION_NAMES, WEAPON_ORDER, WEAPONS } from '@/combat/weapons';
import { SPECS } from '@/flight/specs';
import { AMBER, at, CREAM, h, INK, title, TITLE } from '@/ui/kit';
import { myLoadout, onEscape } from '../hangar/flow';
import { refusal, rounds } from '../hangar/sets';
import { hangar } from '../hangar/stage';
import { FRAME, GLASSY, icon, mark, meter, pick } from '../hangar/widgets';
/** Stage pixels per metre and where the middle of the jet sits, from the design's 600 px plan view. */
const CX = 318, CY = 332;
/** design/screens/Loadout.dc.html with the player's own jet seen from above. */
const def: ScreenDef = {
  id: 'loadout',
  mount(root, app, params) {
    const me = myLoadout(app), stage = hangar(app), spec = SPECS[me.jet], sound = app.sound;
    let st = 1;
    const scale = Math.min(530 / spec.length, 400 / (spec.halfSpan * 2));
    stage.show(me.jet, me.skin, me.stations, false);
    // Dots sit on the real hardpoints, spread so that no two overlap.
    const hp = stage.jet.model.hardpoints, half: number[] = [];
    for (let i = 3; i >= 0; i--) half[i] = Math.max(Math.abs(hp[i * 2 + 1].x) * scale, i === 3 ? 50 : half[i + 1] + 40);
    const dots = STATION_NAMES.map((_n, i) => [1, -1].map((s) => at({ left: CX + s * half[i] - 18, top: CY + hp[i * 2].z * scale - 18, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, border: `2px solid ${CREAM}` }, String(i + 1))));
    const stations = STATION_NAMES.map((n, i) => {
      const w = h('span', { fontFamily: TITLE, fontSize: 28, lineHeight: 1 });
      const b = pick(() => { st = i; sound.play('ui-move'); draw(); }, { height: 74, padding: '0 14px', display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', fontFamily: "VT323,'Courier New',monospace" },
        h('span', { fontSize: 40 }, String(i + 1)), h('span', { display: 'flex', flexDirection: 'column', gap: 2 }, w, h('span', { fontSize: 24, lineHeight: 1 }, n)));
      return { w, b };
    });
    const cards = WEAPON_ORDER.map((id) => {
      const pic = icon(id, 180, 80);
      const b = pick(() => {
        const no = refusal(id, st);
        if (no) { sound.play('ui-no'); draw(`${WEAPONS[id].name}: ${no}`); return; }
        me.stations[st] = id; app.save(); sound.play('weapon-hang'); stage.arm(me.jet, me.stations, false); draw();
      }, { height: 102, padding: '0 10px', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', fontSize: 28 }, pic, h('span', {}, WEAPONS[id].name));
      return { id, b, pic };
    });
    const wname = title('', 34), msg = h('div', { marginTop: 6, fontSize: 27, lineHeight: 1.05 });
    msg.setAttribute('aria-live', 'polite');
    const bars = ['Range', 'Turning', 'Damage'].map((n) => { const m = meter(136); m.el.style.marginTop = '6px'; return { m, el: h('div', { width: 140 }, h('div', { fontSize: 24, lineHeight: 1 }, n), m.el) }; });
    const draw = (say = '') => {
      const cur = WEAPONS[me.stations[st]];
      wname.textContent = cur.name; msg.textContent = say || cur.blurb; cur.bars.forEach((v, i) => bars[i].m.set(v / 6));
      stations.forEach((s, i) => { s.w.textContent = `${WEAPONS[me.stations[i]].name} x${rounds(me.jet, me.stations[i])}`; mark(s.b, i === st); for (const d of dots[i]) { d.style.background = i === st ? AMBER : INK; d.style.color = i === st ? INK : CREAM; } });
      for (const c of cards) { mark(c.b, c.id === cur.id); c.pic.style.opacity = refusal(c.id, st) ? '.45' : '1'; }
    };
    const toHangar = () => { if (params.fromHangar) app.back(); else app.go('hangar', params); };
    const getIn = pick(() => { sound.play('ui-pick'); if (params.pick) toHangar(); else app.go('board', { setup: params.setup, done: params.done }); }, { width: 170, height: 56, fontSize: 32, background: AMBER, color: INK, border: 'none' }, params.pick ? 'Done' : 'Get in');
    getIn.classList.add('on');
    root.style.overflow = 'visible';
    root.append(
      at({ left: 640, top: -1500, width: 4000, height: 3810, background: INK }),
      h('h1', { position: 'absolute', left: 32, top: 28, margin: 0, fontFamily: TITLE, fontWeight: 400, fontSize: 56, lineHeight: 1, textShadow: `4px 4px 0 ${INK}` }, 'Weapons'),
      at({ left: 32, top: 88, fontSize: 30, lineHeight: 1 }, spec.name),
      pick(toHangar, { position: 'absolute', left: 478, top: 28, width: 138, height: 52, fontSize: 30 }, 'Hangar'),
      ...dots.flat(),
      at({ left: 24, top: 628, width: 592, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }, ...stations.map((s) => s.b)),
      at({ left: 664, top: 28, width: 752, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }, ...cards.map((c) => c.b)),
      at({ left: 664, top: 598, width: 752, height: 184, boxSizing: 'border-box', padding: '16px 22px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: GLASSY, border: FRAME },
        h('div', {}, wname, msg), h('div', { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }, h('div', { display: 'flex', gap: 24 }, ...bars.map((b) => b.el)), getIn)));
    // Looking straight down from far off, so the plan view is nearly flat.
    const D = 120, x = (720 - CX) / scale, z = (405 - CY) / scale;
    stage.yaw = 0; stage.fov((2 * Math.atan(405 / scale / D) * 180) / Math.PI); stage.look(new Vector3(x, D, z), new Vector3(x, 0, z));
    const stop = stage.run(app, () => {}, { top: true });
    draw(); stations[1].b.focus({ preventScroll: true });
    const esc = onEscape(app, toHangar);
    return () => { stop(); esc(); };
  },
};
export default def;
