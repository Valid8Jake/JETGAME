import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from 'three';
import type { App, Fx, JetId, JetModel, Loadout, Skin, WeaponId } from '@/contracts';
import { clamp, smoothstep } from '@/core/math';
import { SPECS } from '@/flight/specs';
import { createFx } from '@/fx';
import { buildJet } from '@/jets';
import { makeToon } from '@/render';
import { Parts } from './build';
import { person, type Person } from './people';
import { buildRoom, ladder, LAMPS, LOOK, trolley } from './room';
import { rounds } from './sets';
import { store, storeRadius } from './stores';

export type Stations = Loadout['stations'];
/** Yaw on the stand: nose to the left and a little toward the camera, as drawn. 0 = nose to the doors. */
export const POSE = (110 * Math.PI) / 180;
const GOLD = '#ffd23e', GLASS = '#232c4c';

/** A jet ready for close-ups: canopy cut free so it can open, on its wheels, with its weapons hung. */
export interface Parked {
  root: Group; model: JetModel;
  /** Middle of the cockpit opening, jet's own space, y measured from the floor. */
  cockpit: Vector3; canopyLen: number;
  /** 0 shut .. 1 open. */
  canopy(v: number): void;
  hang(jet: JetId, s: Stations): void;
  /** Floor-space spot under a station, side -1 left, 1 right. */
  under(station: number, side: number): Vector3;
}
function wheels(length: number): Group {
  const p = new Parts();
  const leg = (x: number, z: number) => p.bar('#d9d9e6', [x, 0.4, z], [x, 2, z], 0.09).tube('#1c1730', [x, 0.42, z], 0.42, 0.42, 0.3, [0, 0, Math.PI / 2], 12).tube('#d9d9e6', [x, 0.42, z], 0.18, 0.18, 0.32, [0, 0, Math.PI / 2], 8);
  leg(0, -length * 0.27); leg(-1.6, length * 0.1); leg(1.6, length * 0.1);
  const g = new Group(); g.add(new Mesh(p.build(), makeToon({ vertexColors: true, id: 13 })));
  return g;
}
/** Splits the glass off a jet's detail mesh, found by the kit's GLASS and GOLD colours. */
function cutCanopy(root: Object3D): { mesh: Mesh; box: Box3 } | null {
  let found: { mesh: Mesh; box: Box3 } | null = null;
  root.traverse((o) => {
    const m = o as Mesh, c = m.geometry?.getAttribute?.('color'), p = m.geometry?.getAttribute?.('position'), n = m.geometry?.getAttribute?.('normal');
    if (found || !c || !p || !n || m.geometry.index) return;
    const is = (i: number, r: number, g: number, b: number) => Math.abs(c.getX(i) - r) + Math.abs(c.getY(i) - g) + Math.abs(c.getZ(i) - b) < 0.03;
    const box = new Box3(), v = new Vector3(), glass = (i: number) => is(i, 0.17, 0.17, 0.36), gold = (i: number) => is(i, 1, 0.8, 0.35);
    for (let i = 0; i < p.count; i += 3) if (glass(i) && p.getY(i) > 0) for (let k = 0; k < 3; k++) box.expandByPoint(v.fromBufferAttribute(p, i + k));
    if (box.isEmpty()) return;
    box.expandByScalar(0.25);
    const keep: number[] = [], cut: number[] = [];
    for (let i = 0; i < p.count; i += 3) ((glass(i) || gold(i)) && box.containsPoint(v.fromBufferAttribute(p, i)) ? cut : keep).push(i, i + 1, i + 2);
    const pick = (ids: number[]) => {
      const g = new BufferGeometry();
      for (const [name, a] of [['position', p], ['normal', n], ['color', c]] as const) { const out = new Float32Array(ids.length * 3); ids.forEach((id, k) => out.set([a.getX(id), a.getY(id), a.getZ(id)], k * 3)); g.setAttribute(name, new BufferAttribute(out, 3)); }
      return g;
    };
    const mesh = new Mesh(pick(cut), m.material);
    m.geometry = pick(keep);
    m.parent!.add(mesh);
    found = { mesh, box: box.expandByScalar(-0.25) };
  });
  return found;
}
export function park(id: JetId, skin: Skin): Parked {
  const model = buildJet(id, skin), root = new Group(), spec = SPECS[id];
  model.setBurn(0);
  const cut = cutCanopy(model.root);
  let lift: number;
  if (model.setGear) { model.setGear(true); model.root.updateMatrixWorld(true); lift = -new Box3().setFromObject(model.root).min.y; }
  else { lift = 2.3; root.add(wheels(spec.length)); }
  model.root.position.y = lift;
  root.add(model.root);
  // Canopy hinges at its back edge.
  const box = cut?.box ?? new Box3(new Vector3(-0.5, 0.4, -spec.length * 0.36), new Vector3(0.5, 1.3, -spec.length * 0.12));
  const len = box.max.z - box.min.z, mid = box.getCenter(new Vector3()), sill = Math.max(box.min.y + 0.35, box.max.y - 0.7);
  const hinge = new Group(); hinge.position.set(0, sill, box.max.z - len * 0.12);
  if (cut) { cut.mesh.parent!.add(hinge); hinge.add(cut.mesh); cut.mesh.position.copy(hinge.position).negate(); }
  else { model.root.add(hinge); const p = new Parts().ball(GLASS, [0, 0, -len / 2], 0.5, [1, 1, len]).ball(GOLD, [0, 0.14, -len / 2], 0.44, [0.8, 1, len * 0.9]); hinge.add(new Mesh(p.build(), makeToon({ vertexColors: true, id: 14 }))); }
  const seat = new Parts().ball('#241f3a', [0, sill - 0.12, mid.z], 0.5, [Math.min(1.1, (box.max.x - box.min.x) * 0.95), 0.36, len * 0.8]).box('#6d4636', [0, sill + 0.24, mid.z + len * 0.14], [0.5, 0.85, 0.2], [-0.2, 0, 0]).box('#3a3260', [0, sill + 0.12, mid.z - len * 0.26], [0.7, 0.24, 0.35]).box('#8df5bd', [0, sill + 0.32, mid.z - len * 0.28], [0.26, 0.3, 0.04]);
  const inside = new Mesh(seat.build(), makeToon({ vertexColors: true, id: 15 })); inside.visible = false;
  model.root.add(inside);
  const hung = new Group(); model.root.add(hung);
  return {
    root, model, cockpit: new Vector3(0, lift + sill, mid.z), canopyLen: len,
    canopy(v) { hinge.rotation.x = v * 1.05; inside.visible = v > 0.02; },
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
    under(station, side) { const h = model.hardpoints[station * 2 + (side > 0 ? 1 : 0)]; return new Vector3(h.x, 0, h.z); },
  };
}

interface Haul { station: number; id: WeaponId; t: number; root: Group; crew: Person; done(): void }
export interface Hangar {
  scene: Scene; camera: PerspectiveCamera; fx: Fx;
  jet: Parked; pilot: Person; mate: Person;
  /** What the crew are doing. */
  mood: 'stand' | 'walk' | 'board';
  /** Yaw of the turntable. */
  yaw: number;
  show(id: JetId, skin: Skin, stations: Stations, drop: boolean): void;
  mateJet(l: Loadout | null): void;
  /** Swap weapons: at once, or wheeled over by a crew member. */
  arm(jet: JetId, stations: Stations, wheel: boolean, clunk?: () => void): void;
  /** Finish any trolley run now. */
  settle(): void;
  ladder: Group;
  /** Vertical field of view for the 16:9 stage, whatever the window shape. */
  fov(deg: number): void;
  look(from: Vector3, to: Vector3): void;
  /** Runs until the returned function is called. `top` draws the jet alone from above. */
  run(app: App, frame: (dt: number, t: number) => void, o?: { top?: boolean }): () => void;
  /** Where a point falls on the 1440 x 810 stage. */
  project(p: Vector3): { x: number; y: number; ahead: boolean };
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
  const get = (id: JetId, skin: Skin, who = '') => { let p = parked.get(who + id); if (!p) parked.set(who + id, (p = park(id, skin))); p.model.setSkin(skin); return p; };
  const pilot = person('pilot'), mate = person('pilot'), steps = ladder(3.6);
  const guard = person('orange'), marshal = person('orange'), hand = person('green'), porter = person('green');
  const cart = trolley();
  (['radar', 'heat', 'radar'] as WeaponId[]).forEach((w, i) => { const s = store(w, 11); s.position.set((i - 1) * 0.3, 0.84, 0); s.scale.setScalar(0.8); cart.add(s); });
  cart.position.set(18.5, 0, -10); cart.rotation.y = 1.45; cart.scale.setScalar(1.25);
  scene.add(pilot.root, mate.root, steps, guard.root, marshal.root, hand.root, porter.root, cart);
  pilot.root.visible = mate.root.visible = steps.visible = porter.root.visible = false;
  const wall = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2).translate(0, -20, 0), new MeshBasicMaterial({ color: '#4a4478' })), topScene = new Scene();
  topScene.add(wall);

  let fall = 0, dusted = true, base = 37, other: Parked | null = null, haul: Haul | null = null, hung: Stations | null = null, jetId: JetId = 'f22', topNow = false;
  const queue: (() => void)[] = [];
  const eye = new Vector3(), aim = new Vector3(), a = new Vector3(), b = new Vector3();
  const hangNow = (s: Stations) => { hung = [...s] as Stations; h.jet.hang(jetId, hung); };
  const endHaul = () => { if (!haul) return; const x = haul; haul = null; scene.remove(x.root); porter.root.visible = false; x.done(); queue.shift()?.(); };
  const h: Hangar = {
    scene, camera, fx, jet: null as unknown as Parked, pilot, mate, mood: 'stand', yaw: POSE, ladder: steps,
    show(id, skin, stations, drop) {
      const p = get(id, skin);
      if (h.jet !== p) { h.jet?.root.removeFromParent(); h.jet = p; }
      jetId = id; p.root.position.y = 0; p.canopy(0); (topNow ? topScene : table).add(p.root); hangNow(stations);
      if (drop && !matchMedia('(prefers-reduced-motion: reduce)').matches) { fall = 0.0001; dusted = false; p.root.position.y = 13; }
    },
    mateJet(l) {
      const next = l ? get(l.jet, l.skin, 'mate-') : null;
      if (other && other !== next) other.root.removeFromParent();
      other = next;
      if (l && other) { other.hang(l.jet, l.stations); other.root.position.set(-15.5, 0, -15); other.root.rotation.y = POSE + 0.1; scene.add(other.root); }
    },
    arm(jet, stations, wheel, clunk) {
      jetId = jet;
      if (!wheel || !hung) { hangNow(stations); return; }
      const goal = [...stations] as Stations;
      goal.forEach((id, station) => {
        const start = () => {
          if (hung![station] === id || latest !== goal) { queue.shift()?.(); return; }
          const root = trolley(), w = store(id, 11); w.position.y = 0.72 + storeRadius(id); root.add(w); scene.add(root);
          porter.root.visible = true;
          haul = { station, id, t: 0, root, crew: porter, done() { const s = [...hung!] as Stations; s[station] = id; hangNow(s); clunk?.(); } };
        };
        latest = goal;
        if (haul || queue.length) queue.push(start); else start();
      });
      latest = goal;
    },
    settle() { queue.length = 0; if (haul) { scene.remove(haul.root); haul = null; porter.root.visible = false; } if (latest) hangNow(latest); latest = null; },
    fov(deg) { base = deg; },
    look(from, to) { eye.copy(from); aim.copy(to); },
    project(p) {
      const v = p.clone().project(camera), k = Math.min(innerWidth / 1440, innerHeight / 810);
      return { x: 720 + (v.x * innerWidth) / 2 / k, y: 405 - (v.y * innerHeight) / 2 / k, ahead: v.z < 1 };
    },
    run(owner, frame, o = {}) {
      topNow = !!o.top;
      if (h.jet) (topNow ? topScene : table).add(h.jet.root);
      owner.renderer.setLook(LOOK, false); owner.renderer.setLamps(topNow ? [] : LAMPS);
      let id = 0, then = performance.now(), t = 0, on = true;
      const loop = (now: number) => {
        if (!on) return;
        id = requestAnimationFrame(loop);
        const dt = clamp((now - then) / 1000, 0, 0.1); then = now; t += dt;
        life(dt, t); frame(dt, t);
        const k = Math.min(innerWidth / 1440, innerHeight / 810);
        camera.fov = (2 * Math.atan(Math.tan((base * Math.PI) / 360) * (innerHeight / (810 * k))) * 180) / Math.PI;
        const s = shake * 0.09 * (app.profile.settings.shake / 7); shake *= Math.exp(-dt * 7);
        camera.position.copy(eye); camera.up.set(0, topNow ? 0 : 1, topNow ? -1 : 0); camera.lookAt(aim);
        camera.position.x += Math.sin(t * 71) * s; camera.position.y += Math.sin(t * 93) * s;
        fx.update(dt, camera);
        owner.renderer.render({ scene: topNow ? topScene : scene, camera });
      };
      id = requestAnimationFrame(loop);
      return () => { on = false; cancelAnimationFrame(id); h.settle(); owner.renderer.setLamps([]); };
    },
  };
  let latest: Stations | null = null;
  /** Crew on their rounds, the drop, the trolley. */
  function life(dt: number, t: number) {
    table.rotation.y = h.yaw;
    guard.root.position.set(-17.4, 0, 3); guard.root.rotation.y = -1.9; guard.stand(t);
    marshal.root.position.set(-10.5, 0, -14); marshal.root.rotation.y = Math.PI;
    if (h.mood === 'walk') { marshal.root.position.set(7.5, 0, 9); marshal.root.rotation.y = 0.3; marshal.wave(t); }
    else if (h.mood === 'board') { marshal.root.position.set(3.4, 0, h.jet.cockpit.z - 1.9); marshal.root.rotation.y = 1.35; marshal.stand(t); } else marshal.stand(t * 0.6);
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
    if (haul) {
      const time = 1.5; haul.t += dt / time;
      const side = Math.cos(h.yaw) < 0 ? -1 : 1;
      b.copy(h.jet.under(haul.station, side)).applyAxisAngle(up, h.yaw); a.set(b.x + 13, 0, b.z + 6);
      const e = smoothstep(0, 1, Math.min(1, haul.t)), dir = Math.atan2(a.x - b.x, a.z - b.z);
      haul.root.position.lerpVectors(a, b, e); haul.root.rotation.y = dir;
      porter.root.position.copy(haul.root.position).add(a.set(Math.sin(dir), 0, Math.cos(dir)).multiplyScalar(2.3)); porter.root.rotation.y = dir; porter.walk(haul.t * 7, 0.6);
      if (haul.t >= 1.12) endHaul();
    }
  }
  const up = new Vector3(0, 1, 0);
  return h;
}
