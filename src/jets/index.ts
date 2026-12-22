import { Color, ConeGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import type { JetId, JetModel, Skin } from '@/contracts';
import { SPECS } from '@/flight/specs';
import { makeToon } from '@/render/toon';
import type { Shape } from './kit';
import generic from './models/generic';
/** Add models/<id>.ts with a default export that returns a Shape and that jet uses it. */
const files = import.meta.glob('./models/*.ts', { eager: true }) as Record<string, { default: () => Shape }>;
interface Made { shape: Shape; paint: BufferGeometry; detail: BufferGeometry }
const made = new Map<JetId, Made>();
function shapeOf(id: JetId): Made {
  let m = made.get(id);
  if (!m) { const f = files[`./models/${id}.ts`], shape = f ? f.default() : generic(SPECS[id]); made.set(id, (m = { shape, paint: shape.paint.build(), detail: shape.detail.build() })); }
  return m;
}
const PATTERN: Record<Skin['pattern'], number> = { plain: 0, splinter: 1, stripes: 2, digital: 3 };
let nextId = 60;
export function buildJet(id: JetId, skin: Skin): JetModel {
  const { shape, paint, detail } = shapeOf(id), root = new Group(), ink = nextId === 250 ? (nextId = 60) : nextId++;
  const u = { uMain: { value: new Color() }, uSecond: { value: new Color() }, uTips: { value: new Color() }, uPattern: { value: 0 } };
  const body = new Mesh(paint, makeToon({
    id: ink, vertexColors: true, rim: 1, uniforms: u, doubleSide: true,
    surface: /* glsl */ `
      float camo = 0.;
      if (uPattern < .5) camo = step(.62, vnoise(lp.xz * .33 + 4.)) * .35;
      else if (uPattern < 1.5) { vec2 q = lp.xz * .42; q += vec2(vnoise(q * .7), vnoise(q * .7 + 9.)) * 1.2; camo = step(.52, vnoise(q)); }
      else if (uPattern < 2.5) camo = lp.z < -5.4 ? 1. : step(.62, fract(lp.z * .34 + abs(lp.x) * .12 + vnoise(lp.xz * .5) * .35));
      else camo = step(.5, vnoise(floor(lp.xz * 1.25) * .45));
      vec3 skin = mix(uMain, uSecond, camo);
      // Panel lines, thin and broken.
      float line = step(.965, fract(lp.z * .42)) + step(.97, fract(abs(lp.x) * .5 + .2)); skin *= 1. - .14 * min(1., line);
      col = vC.g < .5 ? uTips : skin;`,
  }));
  const parts = new Mesh(detail, makeToon({ id: ink, vertexColors: true, rim: 0.4, doubleSide: true }));
  root.add(body, parts);
  const flameGeo = new ConeGeometry(shape.nozzleSize, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const outer = makeToon({ color: '#ff9226', glow: 1, id: ink, doubleSide: true, shadow: false }), inner = new MeshBasicMaterial({ color: '#fff0c0' });
  const flames = shape.nozzles.map((n) => {
    const g = new Group(), a = new Mesh(flameGeo, outer), b = new Mesh(flameGeo, inner);
    b.scale.set(0.6, 0.6, 0.45); b.position.z = -0.02; g.add(a, b); g.position.set(...n); root.add(g);
    return g;
  });
  const V = (p: readonly [number, number, number], s = 1) => new Vector3(p[0] * s, p[1], p[2]);
  const model: JetModel = {
    root,
    setSkin(s) { u.uMain.value.set(s.main); u.uSecond.value.set(s.second); u.uTips.value.set(s.tips); u.uPattern.value = PATTERN[s.pattern]; },
    setBurn(v) { flames.forEach((f, i) => { f.visible = v > 0.02; f.scale.set(1, 1, (0.6 + 3.6 * v) * (0.88 + 0.12 * Math.sin(performance.now() * 0.05 + i * 2))); }); },
    wingtips: shape.wingtips.map((p) => V(p)), nozzles: shape.nozzles.map((p) => V(p)),
    hardpoints: shape.hardpoints.flatMap((p) => [V(p, -1), V(p)]),
  };
  model.setSkin(skin); model.setBurn(0);
  return model;
}
