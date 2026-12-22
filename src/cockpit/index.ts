import { AddEquation, CustomBlending, Group, Mesh, OneFactor, PlaneGeometry, ShaderMaterial, Vector3, ZeroFactor, type Material, type PerspectiveCamera } from 'three';
import type { Cockpit, JetId, JetState } from '@/contracts';
import { clamp, damp } from '@/core/math';
import { makeToon } from '@/render';
import { FRAME, P, PX } from './build';
import { FAMILY } from './families';
import { buildAround } from './around';
import { buildParts, PIVOT, type Part } from './model';
import { createOwnJet } from './ownjet';
import { createScreens } from './screens';

/**
 * The cockpit is pinned to the eye and drawn with its own fixed framing, so speed widening the view
 * never shrinks the panel. All positions stay local until the last step, so it never jitters far out.
 */
const PLACE = /* glsl */ `
  vec4 eyeP = modelViewMatrix * p; eyeP.xyz += uShift;
  gl_Position = projectionMatrix * eyeP;
  gl_Position.xy *= min(1., projectionMatrix[1][1] / projectionMatrix[0][0] / 1.6) / (${FRAME.toFixed(3)} * projectionMatrix[1][1]);`;
/** Roughly where the pilot's eye is in the jet. The camera decides exactly; this only tells it apart from other cameras. */
const EYE = new Vector3(0, 1.25, -4.6);
/** Steps of sun as everywhere else, held back below the hood, with worn paint and a little light from inside. */
const PAINTWORK = /* glsl */ `
  float d = dot(n, uSun), s = d > .6 ? 1. : d > .3 ? .75 : d > .05 ? .45 : 0.;
  s *= vW.y - cameraPosition.y < -.12 && uLit >= 0. ? .55 : 1.;
  col *= .9 + .16 * step(.52, vnoise((lp.xy + lp.z * .65) * uGrain));
  vec3 sh = mix(vec3(dot(uShade, vec3(.3, .59, .11))), uShade, .6);
  vec3 dark = col * (sh * (1.08 + .3 * n.y) + .12);
  col = mix(mix(dark, col * uSunCol, s), col, uLit * (1. - .25 * uNight)) / 1.15; glow = 1.;`;

export function createCockpit(jet: JetId): Cockpit {
  const family = FAMILY[jet], root = new Group(), screens = createScreens(family), shift = { value: new Vector3() }, lean = new Vector3(), v = new Vector3();
  const joints = { throttle: new Group(), stick: new Group() }, mats: Material[] = [], meshes: Mesh[] = [];
  for (const k of ['throttle', 'stick'] as const) { joints[k].position.copy(PIVOT[k]); root.add(joints[k]); }

  const pin = (m: ShaderMaterial) => { m.uniforms.uShift = shift; m.vertexShader = m.vertexShader.replace(/gl_Position\s*=[^;]+;/, PLACE); mats.push(m); return m; };
  const at = new Vector3(), warn = { value: 1 };
  const hook = (o: Mesh) => {
    const before = o.onBeforeRender;
    // Seen through any other camera, such as the missile cam, it is moved out of the picture.
    o.onBeforeRender = (r, sc, cam, geo, mat, group) => {
      before.call(o, r, sc, cam, geo, mat, group);
      v.setFromMatrixPosition(root.matrixWorld);
      if (v.distanceToSquared(at.setFromMatrixPosition(cam.matrixWorld)) > 16) shift.value.set(0, 0, 1e5);
      else shift.value.copy(v.applyMatrix4((cam as PerspectiveCamera).matrixWorldInverse)).negate().add(lean);
    };
  };
  const mesh = (geo: Mesh['geometry'], m: Material, to: Group = root) => {
    const o = new Mesh(geo, m); o.frustumCulled = false; to.add(o); meshes.push(o); hook(o);
    return o;
  };
  const place = (p: Part, to: Group) => {
    const m = p.screens
      ? makeToon({ id: p.id, vertexColors: true, doubleSide: true, shadow: false, uniforms: { uShift: shift, uSheet: { value: screens.texture } }, surface: 'vec4 t = texture2D(uSheet, vC.xy); if (t.a < .5) discard; col = t.rgb / 1.15; glow = 1.;' })
      : makeToon({ id: p.id, vertexColors: true, doubleSide: true, shadow: false, uniforms: { uShift: shift, uLit: p.live ? warn : { value: p.lit ?? 0 }, uGrain: { value: p.grain ?? 26 } }, surface: PAINTWORK });
    mesh(p.geo, pin(m as ShaderMaterial), p.joint ? joints[p.joint] : to);
  };
  const plain = new Group(); root.add(plain);
  for (const p of buildParts(family)) place(p, p.plain ? plain : root);
  /** The seat, the back of the cockpit, your body and your own jet. Not even built until the goggles first go on. */
  let around: { group: Group; jet: ReturnType<typeof createOwnJet> } | null = null;
  const lookRound = (s: JetState) => {
    const group = new Group(); root.add(group);
    for (const p of buildAround(family)) place(p, group);
    return { group, jet: createOwnJet(jet, s.loadout.skin, group, pin, hook) };
  };
  // Gunsight glass: one dot in sixteen. It leaves depth and outlines of the world behind it alone.
  const glass = pin(makeToon({ id: 0, shadow: false, uniforms: { uShift: shift }, surface: 'if (mod(floor(gl_FragCoord.x), 4.) > 0. || mod(floor(gl_FragCoord.y), 4.) > 0.) discard; col = vec3(.36, .33, .5); glow = 1.;' }) as ShaderMaterial);
  glass.depthWrite = false; glass.blending = CustomBlending; glass.blendEquation = AddEquation; glass.blendSrc = OneFactor; glass.blendDst = ZeroFactor; glass.blendSrcAlpha = ZeroFactor; glass.blendDstAlpha = OneFactor;
  const pane = new PlaneGeometry(236 * PX * 1.11, 208 * PX * 1.11); { const c = P(720, 340, 1.11); pane.translate(c.x, c.y, c.z); }
  mesh(pane, glass).renderOrder = 50;

  /** One picture pixel at panel depth. Leaning moves in whole steps so small print stays sharp. */
  const step = 2 * PX;
  let wait = 0, push = 0, tx = 0, ty = 0, lx = 0, ly = 0;
  return {
    root,
    update(dt, g) {
      const s = g.me, i = s.input;
      root.quaternion.copy(s.viewQuat); root.position.copy(EYE).applyQuaternion(s.viewQuat).add(s.viewPos);
      const worn = !!g.goggles?.on;
      if (worn) (around ??= lookRound(s)).jet.update(s);
      if (around) around.group.visible = worn;
      plain.visible = !worn;
      push = damp(push, i.boost && s.boost > 0 ? 1 : i.throttle * 0.6, 9, dt);
      tx = damp(tx, clamp(i.aimX + i.roll, -1, 1), 12, dt); ty = damp(ty, clamp(i.aimY, -1, 1), 12, dt);
      joints.throttle.position.z = PIVOT.throttle.z - push * 0.05; joints.throttle.rotation.x = -push * 0.12;
      joints.stick.rotation.set(ty * 0.13, 0, -tx * 0.15);
      // Your head sinks as you pull and sways against the turn.
      lx = damp(lx, tx * 0.012, 5, dt); ly = damp(ly, clamp((s.g - 1) / 6, -0.3, 1) * 0.014, 6, dt);
      lean.set(Math.round(lx / step) * step, Math.round(ly / step) * step, 0);
      if ((wait -= dt) <= 0) { screens.draw(g, Math.max(0.1, dt)); wait = 0.1; warn.value = screens.warning ? 1 : 0.35; }
    },
    dispose() { for (const m of meshes) m.geometry.dispose(); for (const m of mats) m.dispose(); screens.dispose(); around?.jet.dispose(); },
  };
}
