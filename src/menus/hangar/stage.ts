import { Box3, Group, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { App, Fx, JetId, JetModel, Loadout, Skin, WeaponId } from '@/contracts';
import { clamp } from '@/core/math';
import { SPECS } from '@/flight/specs';
import { createFx } from '@/fx';
import { buildJet } from '@/jets';
import { makeToon } from '@/render';
import { Parts } from './build';
import { person } from './people';
import { buildRoom, LAMPS, LOOK, trolley } from './room';
import { rounds } from './sets';
import { store, storeRadius } from './stores';

export type Stations = Loadout['stations'];
/** Yaw on the stand: nose to the left and a little toward the camera, as drawn. 0 = nose to the doors. */
export const POSE = (110 * Math.PI) / 180;

/** A jet on its wheels, with its weapons hung. */
export interface Parked {
  root: Group; model: JetModel;
  hang(jet: JetId, s: Stations): void;
}
function wheels(length: number): Group {
  const p = new Parts();
  const leg = (x: number, z: number) => p.bar('#d9d9e6', [x, 0.4, z], [x, 2, z], 0.09).tube('#1c1730', [x, 0.42, z], 0.42, 0.42, 0.3, [0, 0, Math.PI / 2], 12).tube('#d9d9e6', [x, 0.42, z], 0.18, 0.18, 0.32, [0, 0, Math.PI / 2], 8);
  leg(0, -length * 0.27); leg(-1.6, length * 0.1); leg(1.6, length * 0.1);
  const g = new Group(); g.add(new Mesh(p.build(), makeToon({ vertexColors: true, id: 13 })));
  return g;
}
export function park(id: JetId, skin: Skin): Parked {
  const model = buildJet(id, skin), root = new Group(), spec = SPECS[id];
  model.setBurn(0);
  let lift = 2.3;
  if (model.setGear) { model.setGear(true); model.root.updateMatrixWorld(true); lift = -new Box3().setFromObject(model.root).min.y; } else root.add(wheels(spec.length));
  model.root.position.y = lift;
  const hung = new Group(); model.root.add(hung); root.add(model.root);
  return {
    root, model,
    hang(jet, s) {
      if (model.setStores) { model.setStores(s, s.map((w) => rounds(jet, w)) as [number, number, number, number]); return; }
      hung.clear();
      s.forEach((w, i) => [0, 1].forEach((k) => {
        const at = model.hardpoints[i * 2 + k], side = k ? 1 : -1, r = storeRadius(w);
        const one = store(w, 16);
        one.position.copy(at); if (i === 0) one.position.x += side * (r + 0.05); else one.position.y -= r + 0.12;
        hung.add(one);
        if (i === 1 || i === 2) { const two = store(w, 16); two.position.copy(one.position); two.position.x -= side * (r * 2 + 0.35); hung.add(two); }
      }));
    },
  };
}

export interface Hangar {
  scene: Scene; camera: PerspectiveCamera; fx: Fx;
  jet: Parked;
  /** Yaw of the turntable. */
  yaw: number;
  show(id: JetId, skin: Skin, stations: Stations, drop: boolean): void;
  /** Swap weapons at once. With a station, that one arrives with a puff. */
  arm(jet: JetId, stations: Stations, station?: number): void;
  /** A spot on the jet as it stands in the room now. */
  spot(p: Vector3): Vector3;
  /** Where a point falls on the 1440 x 810 stage. */
  project(p: Vector3): { x: number; y: number; ahead: boolean };
  /** Vertical field of view for the 16:9 stage, whatever the window shape. */
  fov(deg: number): void;
  look(from: Vector3, to: Vector3): void;
  /** Runs until the returned function is called. */
  run(app: App, frame: (dt: number, t: number) => void): () => void;
}
let one: Hangar | null = null;
/** The hangar is built once and kept, so moving between its screens is instant. */
export const hangar = (app: App): Hangar => (one ??= create(app));

function create(app: App): Hangar {
  const scene = new Scene(), camera = new PerspectiveCamera(37, 16 / 9, 0.3, 3000), table = new Group();
  scene.add(buildRoom(), table);
  let shake = 0;
  const fx = createFx(scene, app.renderer, (n) => { shake = Math.max(shake, n); });
  const parked = new Map<string, Parked>();
  const get = (id: JetId, skin: Skin) => { let p = parked.get(id); if (!p) parked.set(id, (p = park(id, skin))); p.model.setSkin(skin); return p; };
  const guard = person('orange'), marshal = person('orange'), hand = person('green');
  const cart = trolley();
  (['radar', 'heat', 'radar'] as WeaponId[]).forEach((w, i) => { const s = store(w, 11); s.position.set((i - 1) * 0.3, 0.84, 0); s.scale.setScalar(0.8); cart.add(s); });
  cart.position.set(18.5, 0, -10); cart.rotation.y = 1.45; cart.scale.setScalar(1.25);
  scene.add(guard.root, marshal.root, hand.root, cart);
  let fall = 0, dusted = true, base = 37, jetId: JetId = 'f22';
  const eye = new Vector3(), aim = new Vector3(), a = new Vector3(), b = new Vector3();
  const h: Hangar = {
    scene, camera, fx, jet: null as unknown as Parked, yaw: POSE,
    show(id, skin, stations, drop) {
      const p = get(id, skin);
      if (h.jet !== p) { h.jet?.root.removeFromParent(); h.jet = p; }
      jetId = id; p.root.position.y = 0; table.add(p.root); p.hang(id, stations);
      if (drop && !matchMedia('(prefers-reduced-motion: reduce)').matches) { fall = 0.0001; dusted = false; p.root.position.y = 13; }
    },
    arm(jet, stations, station) {
      jetId = jet; h.jet.hang(jet, stations);
      if (station === undefined) return;
      for (const k of [0, 1]) { const p = h.spot(h.jet.model.hardpoints[station * 2 + k]); for (let i = 0; i < 7; i++) { const q = (i / 7) * Math.PI * 2; fx.puff({ pos: p, vel: b.set(Math.cos(q) * 2.2, Math.sin(q) * 1.4 - 0.4, Math.sin(q) * 1.2), size: 0.22, grow: 0.7, life: 0.3 + (i % 3) * 0.07, colour: i % 2 ? '#fff3d0' : '#cdb6c4' }); } }
    },
    spot(p) { table.updateMatrixWorld(true); return h.jet.model.root.localToWorld(p.clone()); },
    project(p) {
      const v = p.clone().project(camera), k = Math.min(innerWidth / 1440, innerHeight / 810);
      return { x: 720 + (v.x * innerWidth) / 2 / k, y: 405 - (v.y * innerHeight) / 2 / k, ahead: v.z < 1 };
    },
    fov(deg) { base = deg; },
    look(from, to) { eye.copy(from); aim.copy(to); },
    run(owner, frame) {
      owner.renderer.setLook(LOOK, false); owner.renderer.setLamps(LAMPS);
      let id = 0, then = performance.now(), t = 0, on = true;
      const loop = (now: number) => {
        if (!on) return;
        id = requestAnimationFrame(loop);
        const dt = clamp((now - then) / 1000, 0, 0.1); then = now; t += dt;
        life(dt, t); frame(dt, t);
        const k = Math.min(innerWidth / 1440, innerHeight / 810);
        camera.fov = (2 * Math.atan(Math.tan((base * Math.PI) / 360) * (innerHeight / (810 * k))) * 180) / Math.PI;
        const s = shake * 0.09 * (app.profile.settings.shake / 7); shake *= Math.exp(-dt * 7);
        camera.position.copy(eye); camera.lookAt(aim);
        camera.position.x += Math.sin(t * 71) * s; camera.position.y += Math.sin(t * 93) * s;
        fx.update(dt, camera);
        owner.renderer.render({ scene, camera });
      };
      id = requestAnimationFrame(loop);
      return () => { on = false; cancelAnimationFrame(id); owner.renderer.setLamps([]); };
    },
  };
  /** Crew on their rounds, and the drop. */
  function life(dt: number, t: number) {
    table.rotation.y = h.yaw;
    guard.root.position.set(-17.4, 0, 3); guard.root.rotation.y = -1.9; guard.stand(t);
    marshal.root.position.set(-10.5, 0, -14); marshal.root.rotation.y = Math.PI;
    marshal.stand(t * 0.6);
    // The green hand walks between crate and stand, turning at each end.
    const lap = (t * 0.11) % 2, out = lap < 1, k = out ? lap : 2 - lap;
    hand.root.position.set(17.5 - k * 5, 0, -8 + k * 1.5); hand.root.rotation.y = out ? 1.3 : -1.85; hand.walk(t * 1.6);
    if (fall > 0) {
      fall += dt / 0.75;
      // The design's keyframes: down by 62%, two small bounces.
      const y = fall < 0.62 ? 13 * (1 - (fall / 0.62) ** 2) : fall < 0.86 ? 0.4 * Math.sin(((fall - 0.62) / 0.24) * Math.PI) : 0;
      h.jet.root.position.y = y;
      if (fall >= 0.62 && !dusted) {
        dusted = true; shake = 1; app.sound.play('jet-land', { pitch: 1.25 - SPECS[jetId].hull / 400 });
        for (let i = 0; i < 26; i++) { const q = (i / 26) * Math.PI * 2; fx.puff({ pos: a.set(Math.cos(q) * 5, 0.3, Math.sin(q) * 3.4), vel: b.set(Math.cos(q) * 4.5, 0.5, Math.sin(q) * 4), size: 0.5 + (i % 3) * 0.2, grow: 1.1, life: 0.6 + (i % 4) * 0.12, colour: i % 2 ? '#cdb6c4' : '#a593b4' }); }
      }
      if (fall >= 1) { fall = 0; h.jet.root.position.y = 0; }
    }
  }
  return h;
}
