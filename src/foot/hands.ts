import { Group, Mesh, type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { FootWeapon, Game } from '@/contracts';
import { clamp, damp, lerp, smoothstep } from '@/core/math';
import { DEG } from '@/core/units';
import { makeToon } from '@/render';
import { type Arms, GRENADE, GUNS } from './arms';
import { Parts } from './parts';
const STEEL = '#2b2850', DARK = '#1d1a38', DEEP = '#141129', GRIP = '#33432f', SLEEVE = '#3f5570', GLOVE = '#2c3a30', CYAN = '#3fe0e8', AMBER = '#ffb23e';
export interface HandsIn { eye: Vector3; yaw: number; pitch: number; arms: Arms; zoom: number; sprint: boolean; pace: number; grounded: boolean; down: boolean; rx: number }
/** The guns are drawn over everything near, so they never poke through a wall. */
const front = (m: ReturnType<typeof makeToon>) => { m.vertexShader = m.vertexShader.replace(/\}\s*$/, 'gl_Position.z = (gl_Position.z + gl_Position.w) * .04 - gl_Position.w; }'); return m; };

/** First-person camera, hands and gun, laid out from design/art/raid3.png (hip) and raid5.png (sights). */
export function createHands(g: Game) {
  const root = new Group(), hold = new Group(), left = new Group();
  const body = front(makeToon({ vertexColors: true, id: 62, shadow: false })), arm = front(makeToon({ vertexColors: true, id: 63, shadow: false }));
  const meshes: Mesh[] = [], mesh = (p: Parts, m = body) => { const o = new Mesh(p.build(), m); o.frustumCulled = false; meshes.push(o); return o; };
  /* Rifle: the ring sight's middle is 0.115 above the barrel. */
  const rifle = new Group(), clip = mesh(new Parts().box(GRIP, [0, -0.14, 0], [0.045, 0.2, 0.09], [0.22, 0, 0]).box(DARK, [0, -0.235, -0.022], [0.052, 0.025, 0.098], [0.22, 0, 0]));
  const top = new Parts().box(DARK, [0, 0, 0.06], [0.085, 0.11, 0.44]).box(STEEL, [0, 0.005, -0.36], [0.075, 0.085, 0.42]).box(DARK, [0, -0.05, 0.23], [0.075, 0.12, 0.2]).box(DEEP, [0, -0.13, 0.14], [0.05, 0.15, 0.06], [-0.3, 0, 0])
    .rod(DARK, [0, 0.005, -0.74], 0.016, 0.38).rod(STEEL, [0, 0.005, -0.93], 0.028, 0.09).box(DEEP, [0, 0.062, -0.02], [0.044, 0.044, 0.1]).ring(STEEL, [0, 0.13, -0.03], 0.043, 0.0075)
    .box(CYAN, [-0.032, 0.052, -0.2], [0.014, 0.014, 0.07]).box(DARK, [0, 0.04, -0.85], [0.008, 0.03, 0.012]);
  for (let i = 0; i < 7; i++) top.box(DEEP, [0, 0.055, -0.17 - i * 0.055], [0.046, 0.02, 0.03]);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) top.box(GRIP, [s * 0.038, -0.005, -0.27 - i * 0.09], [0.008, 0.05, 0.055]);
  clip.position.set(0, 0, -0.04); rifle.add(mesh(top), clip);
  /* Pistol, a grenade and the charge. */
  const pistol = new Group(), slide = mesh(new Parts().box(STEEL, [0, 0.03, -0.1], [0.046, 0.05, 0.27]).box(DEEP, [0, 0.062, -0.22], [0.01, 0.016, 0.014]).box(DEEP, [-0.014, 0.062, 0.02], [0.01, 0.016, 0.014]).box(DEEP, [0.014, 0.062, 0.02], [0.01, 0.016, 0.014]).rod(DEEP, [0, 0.03, -0.24], 0.012, 0.02));
  const pclip = mesh(new Parts().box(DARK, [0, -0.09, 0.02], [0.034, 0.13, 0.05], [-0.2, 0, 0]));
  pistol.add(slide, pclip, mesh(new Parts().box(DARK, [0, -0.012, -0.09], [0.042, 0.035, 0.24]).box(GRIP, [0, -0.08, 0.02], [0.044, 0.15, 0.062], [-0.2, 0, 0])), mesh(new Parts().ball(GLOVE, [0.005, -0.09, 0.03], 0.055, [0.9, 1.1, 1]).limb(SLEEVE, [0.02, -0.14, 0.09], [0.12, -0.42, 0.42], 0.055, 0.085), arm));
  const nade = new Group(); nade.add(mesh(new Parts().ball('#4d6b45', [0, 0.02, 0], 0.062, [1, 1.2, 1]).box(DEEP, [0, 0.1, 0], [0.036, 0.036, 0.036]).box(AMBER, [0.034, 0.07, 0], [0.012, 0.08, 0.022])), mesh(new Parts().ball(GLOVE, [0.02, -0.045, 0.03], 0.062).limb(SLEEVE, [0.03, -0.09, 0.07], [0.14, -0.42, 0.4], 0.055, 0.085), arm));
  const brick = new Group(); brick.add(mesh(new Parts().box('#d8a24a', [0, 0.02, 0], [0.24, 0.16, 0.07]).box(DEEP, [0, 0.02, 0.036], [0.245, 0.03, 0.01]).box(DEEP, [0.04, 0.02, 0.04], [0.08, 0.1, 0.02]).box('#ff7a4d', [0.04, 0.045, 0.054], [0.024, 0.024, 0.01])), mesh(new Parts().ball(GLOVE, [0.1, -0.05, 0.03], 0.062).limb(SLEEVE, [0.11, -0.09, 0.06], [0.2, -0.42, 0.4], 0.055, 0.085), arm));
  left.add(mesh(new Parts().ball(GLOVE, [0, 0, 0], 0.055, [1, 0.85, 1.2]).limb(SLEEVE, [-0.01, -0.03, 0.05], [-0.17, -0.5, 0.42], 0.05, 0.09), arm));
  const models: Record<FootWeapon, Group> = { rifle, pistol, grenade: nade, charge: brick };
  hold.add(rifle, pistol, nade, brick, left); const lob = nade.clone(); lob.scale.set(-1, 1, 1); lob.visible = false; root.add(hold, lob); g.world.scene.add(root);

  /** Where each is held: at the hip, and with the sights at the eye. */
  const HIP: Record<FootWeapon, [number, number, number]> = { rifle: [0.265, -0.262, -0.6], pistol: [0.19, -0.2, -0.62], grenade: [0.22, -0.2, -0.55], charge: [0.1, -0.2, -0.58] };
  const SIGHT: Record<FootWeapon, [number, number, number]> = { rifle: [0, -0.13, -0.6], pistol: [0, -0.068, -0.56], grenade: HIP.grenade, charge: HIP.charge };
  const q = new Quaternion(), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), v = new Vector3();
  let walk = 0, sway = 0, dipped = 0, dipV = 0, run = 0, push = 0, shots = 0, roll = 0, fov = 62, stride = 0, last: PerspectiveCamera | null = null;
  return {
    root,
    /** Knees bend on landing. */
    dip(speed: number) { dipV -= Math.min(1.6, speed * 0.16); },
    /** Tip of the barrel in the world, where flashes and tracers start. */
    muzzle(out: Vector3) {
      const w = models.rifle.visible ? out.set(0, 0.005, -1) : out.set(0, 0.03, -0.27);
      return last ? hold.localToWorld(w) : w;
    },
    frame(dt: number, cam: PerspectiveCamera, i: HandsIn) {
      const { arms: a, zoom } = i, calm = 1 - zoom * 0.85, shake = g.settings.shake / 7, w = a.weapon;
      last = cam;
      dipV += (-dipped * 170 - dipV * 20) * Math.min(dt, 0.03); dipped = clamp(dipped + dipV * Math.min(dt, 0.03), -0.14, 0.04);
      stride = damp(stride, i.grounded ? clamp(i.pace / 4.5, 0, 1.5) : 0, 9, dt);
      walk += dt * (i.sprint ? 10.5 : 5.2 + stride * 2.6);
      const bobY = Math.abs(Math.sin(walk)) * 0.03 * stride, bobX = Math.cos(walk) * 0.016 * stride;
      roll = damp(roll, i.down ? 24 * DEG : 0, 5, dt);
      cam.position.copy(i.eye); cam.position.y += (bobY * (1 - zoom * 0.7) + dipped) * shake;
      cam.quaternion.setFromAxisAngle(Y, i.yaw).multiply(q.setFromAxisAngle(X, i.pitch)).multiply(q.setFromAxisAngle(Z, roll + bobX * 0.12 * shake));
      // Sights bring the picture closer, a sprint widens it a little.
      fov = damp(fov, lerp(i.sprint ? 67 : 62, w === 'pistol' ? 50 : 43, zoom), 18, dt);
      cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      root.position.copy(cam.position); root.quaternion.copy(cam.quaternion);

      for (const k of Object.keys(models) as FootWeapon[]) models[k].visible = k === w;
      if (a.shots !== shots) { if (a.shots > shots) push = Math.min(1.4, push + (w === 'pistol' ? 1 : 0.75)); shots = a.shots; }
      push = damp(push, 0, w === 'pistol' ? 13 : 19, dt); run = damp(run, i.sprint ? 1 : 0, 11, dt); sway = damp(sway, clamp(i.rx * 0.016, -0.05, 0.05), 9, dt);
      const h = HIP[w], s = SIGHT[w], z = smoothstep(0, 1, zoom);
      const up = a.draw > 0 ? a.draw / (w === 'rifle' ? GUNS.rifle.draw : GUNS.pistol.draw) : 0, spec = w === 'rifle' || w === 'pistol' ? GUNS[w] : null, r = spec && a.reload >= 0 ? clamp(a.reload / spec.reload, 0, 1) : 0;
      const tilt = r ? smoothstep(0, 0.14, r) * smoothstep(1, 0.86, r) : 0, t = a.throwing;
      const arc = t >= 0 ? smoothstep(0, GRENADE.windup, t) * smoothstep(GRENADE.whole, GRENADE.windup + 0.1, t) : 0;
      hold.position.set(lerp(h[0], s[0], z) + (bobX * 0.8 + sway) * calm - run * 0.1, lerp(h[1], s[1], z) - bobY * 0.55 * calm - up * 0.36 - tilt * 0.03 - run * 0.05 + dipped * 0.35 - (w === 'grenade' ? 0 : arc * 0.26), lerp(h[2], s[2], z) + push * (w === 'pistol' ? 0.045 : 0.032));
      hold.rotation.set(push * (w === 'pistol' ? 0.13 : 0.02) * (1 - z * 0.6) - up * 0.7 + tilt * 0.22 - run * 0.28, lerp(w === 'rifle' ? 0.095 : 0.03, 0, z) + run * 0.75 + sway * 1.5 * calm, tilt * -0.42 + run * 0.18, 'YXZ');
      if (w === 'grenade' && t >= 0) { const go = smoothstep(GRENADE.windup * 0.5, GRENADE.windup + 0.1, t); hold.position.y += arc * 0.16 - go * 0.5; hold.position.z += (1 - go) * arc * 0.1 - go * 0.12; nade.visible = t < GRENADE.windup + 0.12; }
      // With a gun up, the left hand throws: drawn back beside the head, then forward and away.
      lob.visible = w !== 'grenade' && t >= 0 && t < GRENADE.whole - 0.1;
      if (lob.visible) {
        const back = smoothstep(0, GRENADE.windup * 0.75, t), go = smoothstep(GRENADE.windup * 0.75, GRENADE.windup + 0.08, t), end = smoothstep(GRENADE.windup + 0.06, GRENADE.whole - 0.1, t);
        lob.position.set(-0.3 + go * 0.12, -0.5 + back * 0.42 + go * 0.03 - end * 0.6, -0.5 - go * 0.16); lob.rotation.set(back * 0.5 - go * 1.1, 0, 0);
        lob.children[0].visible = t < GRENADE.windup;
      }
      // Reload: the old magazine drops away, the left hand brings a new one up, then works the bolt.
      const steps = spec?.steps ?? [0, 1, 1], gone = r > 0 ? smoothstep(steps[0], steps[0] + 0.13, r) : 0, back = r > 0 ? smoothstep(steps[1] - 0.17, steps[1], r) : 1, off = r > 0 ? gone * (1 - back) : 0;
      clip.position.set(-off * 0.05, -off * 0.42, -0.04 + off * 0.06); pclip.position.set(0, -off * 0.34, off * 0.03);
      slide.position.z = w === 'pistol' ? push * 0.045 + (r > steps[2] - 0.12 ? smoothstep(steps[2] - 0.12, steps[2] - 0.02, r) * smoothstep(steps[2] + 0.05, steps[2], r) * 0.06 : 0) : 0;
      const bolt = r > steps[1] ? smoothstep(steps[1], steps[2] - 0.05, r) * smoothstep(1, steps[2] + 0.04, r) : 0, reach = r > 0 ? smoothstep(0.02, steps[0], r) * (1 - smoothstep(steps[1], steps[2] - 0.05, r)) : 0;
      left.visible = w === 'rifle' || w === 'pistol';
      if (w === 'rifle') left.position.set(-0.02, -0.055, -0.4).lerp(v.set(-0.05, -0.2 - off * 0.42, 0), reach).lerp(v.set(-0.07, 0.03, 0.05), bolt);
      else left.position.set(-0.035, -0.1, 0.0).lerp(v.set(-0.02, -0.19 - off * 0.34, 0.03), reach).lerp(v.set(-0.03, 0.05, 0.02), bolt);
      root.updateMatrixWorld(true);
    },
    dispose() { g.world.scene.remove(root); for (const m of meshes) m.geometry.dispose(); body.dispose(); arm.dispose(); },
  };
}
