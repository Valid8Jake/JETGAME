import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { CameraRig, InputHub } from '@/contracts';
import { clamp, damp, forwardOf, lerp, lookQuat, smoothstep, upOf } from '@/core/math';
/** Chase and cockpit cameras. Builder 4 adds the missile cam, head look and touch feel. */
export function createCameraRig(_hub: InputHub): CameraRig {
  const camera = new PerspectiveCamera(62, 16 / 9, 0.25, 16000);
  const up = new Vector3(0, 1, 0), f = new Vector3(), u = new Vector3(), want = new Vector3(), look = new Vector3(), q = new Quaternion();
  let snap = true, shake = 0, t = 0;
  const rig: CameraRig = {
    camera, view: 'chase', missile: null,
    shake(a) { shake = Math.min(1.5, shake + a); },
    cut() { snap = true; },
    update(dt, g, view, head) {
      const me = g.me;
      t += dt;
      if (view.view) { rig.view = rig.view === 'chase' ? 'cockpit' : 'chase'; snap = true; }
      if (!me.alive) { camera.lookAt(me.viewPos); return; }
      forwardOf(me.viewQuat, f); upOf(me.viewQuat, u);
      const back = view.lookBehind ? -1 : 1;
      if (rig.view === 'cockpit') {
        camera.position.copy(me.viewPos).addScaledVector(f, 4.6).addScaledVector(u, 1.25);
        camera.quaternion.copy(me.viewQuat);
        if (back < 0) camera.quaternion.multiply(q.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI));
        if (head?.live) camera.quaternion.multiply(q.setFromAxisAngle(new Vector3(0, 1, 0), head.yaw)).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), head.pitch));
      } else {
        up.lerp(want.set(0, 1, 0).lerp(u, 0.45), snap ? 1 : 1 - Math.exp(-3.5 * dt)).normalize();
        const dist = lerp(19, 24, smoothstep(150, 340, me.speed));
        want.copy(me.viewPos).addScaledVector(f, -dist * back).addScaledVector(up, 6.2);
        want.y = Math.max(want.y, g.world.height(want.x, want.z) + 2);
        if (snap) camera.position.copy(want);
        else {
          // Ease in the jet's frame, so speed alone never leaves the camera behind.
          camera.position.addScaledVector(me.vel, dt);
          camera.position.lerp(want, 1 - Math.exp(-7 * dt));
          camera.position.y = Math.max(camera.position.y, g.world.height(camera.position.x, camera.position.z) + 2);
        }
        look.copy(me.viewPos).addScaledVector(f, 60 * back).addScaledVector(up, 3);
        const target = view.lookTarget && me.lock.targetId ? (g.jets.get(me.lock.targetId)?.viewPos ?? g.targets.get(me.lock.targetId)?.pos) : null;
        if (target) look.copy(target);
        q.copy(lookQuat(look.sub(camera.position), up));
        camera.quaternion.slerp(q, snap ? 1 : 1 - Math.exp(-11 * dt));
      }
      const agl = me.pos.y - g.world.height(me.pos.x, me.pos.z);
      const rough = smoothstep(300, 345, me.speed) * 0.25 + smoothstep(25, 8, agl) * 0.25;
      shake = damp(shake, 0, 4, dt);
      const a = (shake + rough) * (g.settings.shake / 7) * 0.006;
      camera.quaternion.multiply(q.set(Math.sin(t * 61) * a, Math.sin(t * 47 + 1) * a, Math.sin(t * 53 + 2) * a * 0.6, 1).normalize());
      const fov = clamp(lerp(58, 74, smoothstep(150, 340, me.speed)), 58, 74);
      camera.fov = snap ? fov : damp(camera.fov, fov, 4, dt);
      camera.updateProjectionMatrix();
      snap = false;
    },
  };
  return rig;
}
