import { Vector3 } from 'three';
import type { ScreenDef } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/math';
import { AMBER, at, CREAM, INK } from '@/ui/kit';
import { abandon, type Boarding, holdName, holder, myLoadout, onEscape, watch } from '../hangar/flow';
import { hangar } from '../hangar/stage';
import { pick } from '../hangar/widgets';
const CLIMB = 2.4;
/** design/screens/Board.dc.html, live: hold the use key and the pilot climbs, sits, and the canopy comes down. */
const def: ScreenDef = {
  id: 'board',
  mount(root, app, params) {
    const p = params as Boarding, me = myLoadout(app), stage = hangar(app);
    if (p.left) return;
    const btn = pick(() => {}, { position: 'absolute', left: 470, top: 10, width: 500, height: 50, border: 'none', fontSize: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'none', outline: 'none' });
    const fill = at({ position: 'static', width: 0, height: '100%', background: AMBER });
    root.style.overflow = 'visible';
    root.append(at({ left: -2000, top: -1500, width: 5440, height: 1570, background: INK }), at({ left: -2000, bottom: -1500, width: 5440, height: 1570, background: INK }), btn, at({ left: 520, bottom: 24, width: 400, height: 20, boxSizing: 'content-box', border: `2px solid ${CREAM}` }, fill));
    const hold = holder(app, 'use', btn);

    stage.mood = 'board'; stage.yaw = 0; stage.show(me.jet, me.skin, me.stations, false); stage.jet.canopy(1); stage.mateJet(null);
    const c = stage.jet.cockpit, pilot = stage.pilot, foot = new Vector3(2.5, 0, c.z + 0.1), head = new Vector3(1.4, c.y - 0.1, c.z + 0.1), lean = Math.atan2(foot.x - head.x, head.y);
    stage.ladder.visible = pilot.root.visible = true;
    stage.ladder.position.copy(foot); stage.ladder.rotation.set(-lean, Math.PI / 2, 0, 'YXZ'); stage.ladder.scale.y = Math.hypot(foot.x - head.x, head.y) * 1.08 / 3.6;
    stage.mate.root.visible = false;
    let v = 0, shut = 0, rung = 0, gone = false;
    const eye = new Vector3(), aim = new Vector3();
    stage.fov(44);
    const stop = stage.run(app, (dt, t) => {
      const held = hold.held();
      if (held && v < 1) v = Math.min(1, v + dt / CLIMB);
      const r = Math.floor(v * 7);
      if (r !== rung) { rung = r; app.sound.play('ladder', { gain: 0.7, pitch: 1 + (r % 3) * 0.04 }); }
      // Up the rungs, then over the edge and down into the seat.
      const k = clamp(v / 0.78, 0, 1), over = smoothstep(0.78, 1, v);
      pilot.root.rotation.y = lerp(Math.PI / 2, 0, over);
      pilot.root.position.set(lerp(lerp(foot.x, head.x, k) + 0.42, 0, over), lerp(k * (c.y - 1.15), c.y - 1.25, over) + Math.sin(over * Math.PI) * 0.7, c.z + 0.1 + over * 0.15);
      if (v <= 0) pilot.stand(t); else pilot.climb(v * 9);
      if (v >= 1) { if (!shut) app.sound.play('canopy'); shut = Math.min(1, shut + dt / 0.9); stage.jet.canopy(1 - smoothstep(0, 1, shut)); }
      // Slow push in.
      eye.set(9 - v * 0.6, c.y + 0.55, c.z + 1.35); aim.set(0, c.y - 0.35, c.z - 0.35);
      stage.look(eye, aim);
      btn.textContent = v >= 1 ? 'Canopy closing' : `Hold ${holdName(app, 'use')} to climb in`;
      fill.style.width = `${v * 100}%`;
      watch(app, p);
      if (shut >= 1 && !gone && !p.away) { gone = true; app.go('seat', p as Record<string, unknown>); }
    });
    btn.focus({ preventScroll: true });
    const esc = onEscape(app, () => abandon(app, p), true);
    return () => { stop(); esc(); hold.dispose(); stage.jet.canopy(0); };
  },
};
export default def;
