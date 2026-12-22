import { Color, ConeGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { BufferGeometry, Material } from 'three';
import type { JetId, JetModel, Skin } from '@/contracts';
import { SPECS } from '@/flight/specs';
import { makeToon } from '@/render/toon';
import { createGear, gearOf } from './gear';
import { GREY, Mould, type Shape } from './kit';
import generic from './models/generic';
import { breakUp, type Piece } from './pieces';
import { createStores } from './stores';
export { SKINS } from './skins';
export { buildWeapon, roundPlace, weaponGeometry, weaponLength, weaponRadius } from './stores';
/** Add models/<id>.ts with a default export that returns a Shape and that jet uses it. */
const files = import.meta.glob('./models/*.ts', { eager: true }) as Record<string, { default: () => Shape }>;
interface Made { shape: Shape; paint: BufferGeometry; detail: BufferGeometry; pylons: BufferGeometry; legs: ReturnType<typeof gearOf>; rotors: BufferGeometry[]; pieces?: Piece[] }
const made = new Map<JetId, Made>();
function shapeOf(id: JetId): Made {
  let m = made.get(id);
  if (!m) {
    const f = files[`./models/${id}.ts`], shape = f ? f.default() : generic(SPECS[id]), racks = new Mould();
    // Outer and inner wing stations get a pylon from the store up into the wing.
    for (const p of shape.hardpoints.slice(1, 3)) for (const s of [1, -1]) racks.loft([{ z: p[2] - 1, y: p[1], w: 0.03, up: 0.5, down: 0, box: 0.9, rake: -0.4 }, { z: p[2] - 0.5, y: p[1], w: 0.09, up: 0.5, down: 0.04, box: 0.9 }, { z: p[2] + 1, y: p[1], w: 0.05, up: 0.5, down: 0.04, box: 0.9 }], GREY, s * p[0], 8);
    made.set(id, (m = { shape, paint: shape.paint.build(), detail: shape.detail.build(), pylons: racks.build(), legs: gearOf(shape), rotors: (shape.rotors ?? []).map((r) => r.blades.build()) }));
  }
  return m;
}
/** Height of a jet's origin above the ground when it stands on its wheels. */
export const standHeight = (id: JetId) => shapeOf(id).shape.stand ?? 2.3;
const PATTERN: Record<Skin['pattern'], number> = { plain: 0, splinter: 1, stripes: 2, digital: 3 };
let nextId = 60;
const newInk = () => (nextId === 250 ? (nextId = 60) : nextId++);
export function buildJet(id: JetId, skin: Skin): JetModel {
  const kept = shapeOf(id), { shape, paint, detail, pylons, legs } = kept, root = new Group(), ink = newInk();
  const u = { uMain: { value: new Color() }, uSecond: { value: new Color() }, uTips: { value: new Color() }, uPattern: { value: 0 } };
  const paintMat = (ink: number, off = new Vector3()) => makeToon({
    id: ink, vertexColors: true, rim: 1, uniforms: { ...u, uOff: { value: off } }, doubleSide: true,
    surface: /* glsl */ `
      vec3 sp = lp + uOff; float camo = 0.;
      if (uPattern < .5) camo = step(.62, vnoise(sp.xz * .33 + 4.)) * .35;
      else if (uPattern < 1.5) {
        // Pointed leaves in staggered rows, each nudged and sized a little differently.
        vec2 q = vec2((sp.x + sp.y * .8) * .23 + sp.z * .08, sp.z * .25 - sp.x * .08); float row = floor(q.y); q.x += .5 * mod(row, 2.) + .23 * row;
        vec2 cell = floor(q), f = fract(q) - .5; f.y += (hash(cell) - .5) * .16; float along = f.x * 1.75 + f.y * .5;
        camo = step(abs(f.y - f.x * .35), (.33 + .1 * hash(cell + 7.)) * (1. - along * along * 1.35));
      }
      else if (uPattern < 2.5) camo = step(.62, fract(sp.z * .34 + abs(sp.x) * .12 + vnoise(sp.xz * .5) * .35));
      else camo = step(.5, vnoise(floor(sp.xz * 1.25) * .45));
      if (vC.b < .5) camo = uPattern < .5 ? .35 : 1.;
      vec3 skin = mix(uMain, uSecond, camo);
      // Panel lines, thin and broken.
      float line = step(.965, fract(sp.z * .42)) + step(.97, fract(abs(sp.x) * .5 + .2)); skin *= 1. - .14 * min(1., line);
      col = vC.g < .5 ? uTips : skin;`,
  });
  const partMat = (ink: number) => makeToon({ id: ink, vertexColors: true, rim: 0.4, doubleSide: true });
  const body = new Mesh(paint, paintMat(ink)), metal = partMat(ink), parts = new Mesh(detail, metal);
  root.add(body, parts, new Mesh(pylons, metal));
  const gear = createGear(root, legs, metal);
  if (shape.fixedGear) gear.set(true);
  const spinners = (shape.rotors ?? []).map((r, i) => { const m = new Mesh(kept.rotors[i], metal); m.position.set(...r.at); root.add(m); return { m, r }; });
  // Blades turn while someone drives setBurn every frame, and wind down on a parked helicopter.
  let driven = -1e9, spin = 0, push = 0, before = performance.now();
  body.onBeforeRender = () => {
    gear.step();
    if (!spinners.length) return;
    const now = performance.now(), dt = Math.min(0.1, (now - before) / 1000); before = now;
    spin += ((now - driven < 250 ? 0.8 + 0.3 * push : 0) - spin) * Math.min(1, dt * 1.5);
    for (const s of spinners) s.m.rotation[s.r.axis] = (s.m.rotation[s.r.axis] + s.r.speed * spin * dt) % (Math.PI * 2);
  };
  const flameGeo = new ConeGeometry(shape.nozzleSize, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const outer = makeToon({ color: '#ff9226', glow: 1, id: ink, doubleSide: true, shadow: false }), inner = new MeshBasicMaterial({ color: '#fff0c0' });
  const flames = shape.nozzles.map((n) => {
    const g = new Group(), a = new Mesh(flameGeo, outer), b = new Mesh(flameGeo, inner);
    b.scale.set(0.6, 0.6, 0.45); b.position.z = -0.02; g.add(a, b); g.position.set(...n); root.add(g);
    return g;
  });
  const V = (p: readonly [number, number, number], s = 1) => new Vector3(p[0] * s, p[1], p[2]);
  const hardpoints = shape.hardpoints.flatMap((p) => [V(p, -1), V(p)]);
  let torn: { piece: Piece; skin: Material; metal: Material }[] | null = null;
  const model: JetModel = {
    root,
    setSkin(s) { u.uMain.value.set(s.main); u.uSecond.value.set(s.second); u.uTips.value.set(s.tips); u.uPattern.value = PATTERN[s.pattern]; },
    setBurn(v) { driven = performance.now(); push = v; flames.forEach((f, i) => { f.visible = v > 0.02; f.scale.set(1, 1, (0.6 + 3.6 * v) * (0.88 + 0.12 * Math.sin(performance.now() * 0.05 + i * 2))); }); },
    wingtips: shape.wingtips.map((p) => V(p)), nozzles: shape.nozzles.map((p) => V(p)),
    hardpoints, setStores: createStores(root, hardpoints, SPECS[id].rounds, metal), setGear: (down) => gear.set(down || !!shape.fixedGear),
    /** Placed in the jet's own space and centred on themselves: put them through root's matrix, then spin and throw each one. */
    pieces() {
      kept.pieces ??= breakUp(shape, paint, detail);
      torn ??= kept.pieces.map((piece) => { const n = newInk(); return { piece, skin: paintMat(n, piece.centre), metal: partMat(n) }; });
      return torn.map((t) => { const g = new Group(); g.name = t.piece.name; g.add(new Mesh(t.piece.paint, t.skin), new Mesh(t.piece.detail, t.metal)); g.position.copy(t.piece.centre); return g; });
    },
  };
  model.setSkin(skin); model.setBurn(0); driven = -1e9;
  return model;
}
