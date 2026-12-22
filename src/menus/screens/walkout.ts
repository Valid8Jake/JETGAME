import { Vector3 } from 'three';
import type { ScreenDef } from '@/contracts';
import { STATION_NAMES, WEAPONS } from '@/combat/weapons';
import { clamp, damp, lerp, smoothstep } from '@/core/math';
import { AMBER, at, CREAM, h, INK, MINT, SHADOW, title } from '@/ui/kit';
import { abandon, type Boarding, holder, myLoadout, onEscape, share, watch } from '../hangar/flow';
import { nextFor, READY_SETS, setIndex } from '../hangar/sets';
import { hangar, POSE } from '../hangar/stage';
import { FRAME, GLASSY, icon, mark, pick } from '../hangar/widgets';
const WALK = 12, SHORT = 4, JOG = 3;
/** design/screens/Walkout.dc.html, live: you walk to the jet while choosing what hangs on it. */
const def: ScreenDef = {
  id: 'walkout',
  mount(root, app, params) {
    const p = params as Boarding & { rematch?: boolean }, me = myLoadout(app), stage = hangar(app), sound = app.sound;
    if (p.left) return;
    Object.assign(p, { first: undefined, seated: false, away: false });
    const friend = p.setup?.players.find((x) => x.id !== p.setup!.me && (!x.bot ? x.id === app.session.mate?.id : x.team === p.setup!.players.find((y) => y.id === p.setup!.me)?.team));
    const mateLoad = () => app.session.mate?.loadout ?? friend?.loadout;
    share(app);

    const rows = STATION_NAMES.map((n, i) => {
      const pic = h('span', { display: 'flex' }), w = h('span', { display: 'block', fontSize: 28, lineHeight: 1 });
      const b = pick(() => { me.stations[i] = nextFor(me.stations[i], i); change(); }, { height: 76, padding: '0 12px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' },
        pic, h('span', {}, w, h('span', { display: 'block', marginTop: 3, fontFamily: "VT323,'Courier New',monospace", fontSize: 24, lineHeight: 1 }, n)));
      b.setAttribute('aria-label', `${n}: next weapon`);
      return { pic, w, b };
    });
    const sets = READY_SETS.map((s) => pick(() => { me.stations = [...s.stations]; change(); }, { height: 50, padding: 0, fontSize: 25, whiteSpace: 'nowrap' }, s.name));
    const draw = () => { const k = setIndex(me.stations); sets.forEach((b, i) => mark(b, i === k)); rows.forEach((r, i) => { r.w.textContent = WEAPONS[me.stations[i]].name; r.pic.replaceChildren(icon(me.stations[i], 110, 49)); }); };
    const change = () => { sound.play('ui-pick'); app.save(); share(app); stage.arm(me.jet, me.stations, true, () => sound.play('weapon-hang')); draw(); };
    const ready = pick(() => { if (jog) return; jog = true; rate = (1 - s) / JOG; ready.textContent = 'On the way'; sound.play('ready'); }, { height: 60, fontSize: 32, background: AMBER, color: INK, border: 'none' }, 'Ready, jog there');
    ready.classList.add('on');
    const secs = h('span'), fill = h('div', { width: 0, height: '100%', background: AMBER });
    const tag = at({ left: 0, top: 0, padding: '4px 10px', background: INK, color: MINT, fontSize: 26, lineHeight: 1, whiteSpace: 'nowrap', display: 'none' });
    const pad = at({ inset: 0, touchAction: 'none' });
    root.append(pad, tag,
      title('Walk to your jet', 56, { position: 'absolute', left: 40, top: 30, whiteSpace: 'nowrap', color: CREAM, textShadow: SHADOW, pointerEvents: 'none' }),
      at({ left: 40, top: 98, padding: '5px 12px', background: INK, fontSize: 28, lineHeight: 1, pointerEvents: 'none' }, 'Jet locked in. Climb in when you get there'),
      at({ left: 32, bottom: 28, width: 560, boxSizing: 'border-box', padding: '14px 20px', background: GLASSY, border: FRAME }, h('div', { display: 'flex', justifyContent: 'space-between', fontSize: 28, lineHeight: 1 }, h('span', {}, 'To the ladder'), secs), h('div', { marginTop: 10, height: 16, border: `2px solid ${CREAM}` }, fill)),
      at({ right: 32, top: 32, width: 400, boxSizing: 'border-box', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 10, background: GLASSY, border: FRAME },
        title('Your loadout', 34, { color: AMBER }), h('div', { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }, ...sets), ...rows.map((r) => r.b), ready));

    // Look round by dragging, step sideways with the roll keys.
    let look = 0, grab: number | null = null;
    pad.onpointerdown = (e) => { grab = e.clientX; pad.setPointerCapture(e.pointerId); };
    pad.onpointermove = (e) => { if (grab !== null) { look = clamp(look - ((e.clientX - grab) / Math.max(320, innerWidth)) * 2.2, -1.1, 1.1); grab = e.clientX; } };
    pad.onpointerup = pad.onpointercancel = () => { grab = null; };
    const left = holder(app, 'rollLeft', pad), right = holder(app, 'rollRight', pad);

    stage.mood = 'walk'; stage.yaw = POSE; stage.show(me.jet, me.skin, me.stations, false);
    const up = new Vector3(0, 1, 0), cock = stage.jet.cockpit.clone().setY(0).applyAxisAngle(up, POSE), port = new Vector3(-1, 0, 0).applyAxisAngle(up, POSE);
    const from = new Vector3(1, 0, 25), to = cock.clone().addScaledVector(port, 2.3), dir = to.clone().sub(from).normalize(), side = new Vector3(-dir.z, 0, dir.x);
    stage.ladder.visible = true; stage.ladder.position.copy(to).addScaledVector(port, -0.25); stage.ladder.scale.y = 1; stage.ladder.rotation.set(0, Math.atan2(port.x, port.z), 0, 'YXZ'); stage.ladder.rotateX(-0.28);
    stage.pilot.root.visible = true; stage.mate.root.visible = !!friend;
    stage.mateJet(friend ? mateLoad() ?? null : null);
    let s = p.rematch ? 1 - SHORT / WALK : 0, rate = 1 / WALK, jog = false, step = 0, drift = 0, foot = 0, run = 0, gone = false, seen = JSON.stringify(mateLoad());
    const pos = new Vector3(), eye = new Vector3(), aim = new Vector3();
    stage.fov(53);
    const frame = (dt: number, t: number) => {
      s = Math.min(1, s + rate * dt);
      drift = clamp(drift + ((right.held() ? 1 : 0) - (left.held() ? 1 : 0)) * dt * 1.6, -2.4, 2.4);
      if (grab === null) look = damp(look, 0, 0.8, dt);
      run = damp(run, jog ? 1 : 0, 6, dt);
      const off = drift * (1 - smoothstep(0.7, 1, s));
      pos.lerpVectors(from, to, s).addScaledVector(side, off);
      const yaw = Math.atan2(-dir.x, -dir.z);
      stage.pilot.root.position.copy(pos); stage.pilot.root.rotation.y = yaw;
      step += dt * lerp(1.7, 3, run);
      if (s < 1) stage.pilot.walk(step, run); else stage.pilot.stand(t);
      if (Math.floor(step + 0.5) !== foot) { foot = Math.floor(step + 0.5); if (s < 1) sound.play('step', { gain: 0.5 }); }
      if (friend) {
        // Your mate keeps pace on your left, then peels off to their own jet.
        const m = stage.mate.root, peel = smoothstep(0.35, 1, s);
        m.position.copy(pos).addScaledVector(side, -1.75 - off - peel * 3).addScaledVector(dir, 2.3 + peel * 6); m.rotation.y = yaw + peel * 0.5; stage.mate.walk(step * 0.97 + 0.4, run);
        const load = mateLoad(), now = JSON.stringify(load);
        if (now !== seen) { seen = now; stage.mateJet(load ?? null); }
      }
      // Over the right shoulder, easing in as you arrive.
      const close = smoothstep(0.75, 1, s), back = lerp(4.4, 3.8, close), turn = look;
      eye.copy(dir).multiplyScalar(-back).applyAxisAngle(up, turn).add(pos).addScaledVector(side, lerp(0.6, 0.9, close)); eye.y = 2.6;
      // Frame the whole jet left of the panel, without losing the pilot.
      const swing = clamp(Math.atan2(-dir.x, -dir.z) - Math.atan2(eye.x, eye.z) + 0.07, 0, 0.36);
      aim.copy(dir).multiplyScalar(12).applyAxisAngle(up, turn - swing).add(eye); aim.y = 2.2;
      stage.look(eye, aim);
      if (friend) {
        const at2 = stage.project(stage.mate.root.position.clone().setY(2.35)), mark2 = app.session.mate?.ready ? ', READY' : '';
        tag.style.display = at2.ahead ? 'block' : 'none'; tag.textContent = `${(app.session.mate?.callsign ?? friend.loadout.callsign ?? 'PLAYER 2').toUpperCase()}${mark2}`;
        tag.style.left = `${clamp(at2.x - tag.offsetWidth / 2, 16, 960)}px`; tag.style.top = `${clamp(at2.y - 34, 140, 640)}px`;
      }
      const leftSecs = Math.ceil((1 - s) / rate - 1e-6);
      secs.textContent = leftSecs === 1 ? '1 second' : `${leftSecs} seconds`; fill.style.width = `${s * 100}%`;
      watch(app, p);
      if (s >= 1 && !gone && !p.away) { gone = true; app.go('board', p as Record<string, unknown>); }
    };
    const stop = stage.run(app, frame);
    draw(); ready.focus({ preventScroll: true });
    const esc = onEscape(app, () => abandon(app, p));
    return () => { stop(); esc(); left.dispose(); right.dispose(); };
  },
};
export default def;
