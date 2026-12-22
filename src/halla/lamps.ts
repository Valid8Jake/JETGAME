/** The Sisters' searchlights. Both always look at the same jet, and that is the whole trick: whoever is not lit cannot be shot at. */
import { Color, ConeGeometry, Group, Mesh, Vector3 } from 'three';
import type { Game, JetState } from '@/contracts';
import { clearLine } from '@/combat/aim';
import { damp } from '@/core/math';
import { makeToon } from '@/render/toon';
import { FORTS, LAMP_UP } from './site';

export const LIGHT_REACH = 1500;
/** Seconds they hold on after losing sight, and seconds they take to find the next one. */
const HOLD = 1.1, SEARCH = 1.6;
export const lampPos = FORTS.map((f) => new Vector3(f.lamp.x, f.ground + LAMP_UP, f.lamp.z));

export function createLamps() {
  let lit: string | null = null, lost = 0, search = SEARCH;
  const on = [true, true];
  const seen = (g: Game, j: JetState) => j.alive && !j.onDeck && lampPos.some((p, i) => on[i] && p.distanceTo(j.pos) < LIGHT_REACH && clearLine(g, p, j.pos));
  return {
    on,
    get lit() { return lit; },
    /** On a guest: the host says who it is. */
    set(id: string | null) { lit = id; },
    left: () => on.filter(Boolean).length,
    /** The host works out who is lit, from where the jets are. */
    think(g: Game, dt: number) {
      if (!on[0] && !on[1]) { lit = null; return; }
      const j = lit ? g.jets.get(lit) : null;
      if (j) {
        lost = seen(g, j) ? 0 : lost + dt;
        if (lost < HOLD && j.alive) return;
        lit = null; search = SEARCH;
        return;
      }
      if ((search -= dt) > 0) return;
      // Whoever comes closest gets the light, and keeps it.
      let best = Infinity;
      for (const o of g.jets.values()) if (o.team === 'blue' && seen(g, o)) { const d = Math.min(...lampPos.map((p) => p.distanceTo(o.pos))); if (d < best) { best = d; lit = o.id; } }
      lost = 0; search = 0.2;
    },
  };
}
export type Lamps = ReturnType<typeof createLamps>;

/** The two beams. */
export function createBeams() {
  const root = new Group(), aim = lampPos.map((p) => p.clone().add(new Vector3(0, -40, 900))), hot = { value: 0 };
  // Tip at the lamp, open end far away.
  const geo = new ConeGeometry(1, 1, 18, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);
  const mat = makeToon({
    glow: 1, shadow: false, doubleSide: true, color: '#fff3c4', uniforms: { hot, uRed: { value: new Color('#ffd0a0') } },
    surface: `ivec2 bp = ivec2(gl_FragCoord.xy) & 3; int bm[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float st = (float(bm[bp.y * 4 + bp.x]) + .5) / 16.;
      if (st > (.4 + .12 * hot) * (1. - lp.z * .82) * smoothstep(60., 420., distance(wp, cameraPosition))) discard; col = mix(col, uRed, hot * .5);`,
  });
  const beams = lampPos.map((p) => { const b = new Mesh(geo, mat); b.position.copy(p); b.frustumCulled = false; root.add(b); return b; });
  const want = new Vector3();
  return {
    root,
    draw(g: Game, lamps: Lamps, dt: number) {
      const j = lamps.lit ? g.jets.get(lamps.lit) : null;
      hot.value = j ? 1 : 0;
      beams.forEach((b, i) => {
        b.visible = lamps.on[i];
        if (!b.visible) return;
        const p = lampPos[i], a = g.time * 0.5 * (i ? 1 : -1) + i * 2;
        if (j) want.copy(j.viewPos); else want.set(p.x + Math.sin(a) * 900, 120 + 60 * Math.sin(a * 2.3), p.z + Math.cos(a) * 900);
        const k = j ? 9 : 2;
        aim[i].set(damp(aim[i].x, want.x, k, dt), damp(aim[i].y, want.y, k, dt), damp(aim[i].z, want.z, k, dt));
        const far = Math.max(700, aim[i].distanceTo(p) * 1.12);
        b.lookAt(aim[i]); b.scale.set(far * 0.045, far * 0.045, far);
      });
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}
