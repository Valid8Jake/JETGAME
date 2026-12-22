import { InstancedMesh, Mesh, MeshBasicMaterial, ShaderMaterial, Vector3, type BufferGeometry, type Group } from 'three';
import type { JetId, JetModel, JetState, Skin } from '@/contracts';
import { buildJet } from '@/jets';

const isGlass = (r: number, g: number, b: number) => (Math.abs(r - 0.17) < 0.01 && Math.abs(g - 0.17) < 0.01 && Math.abs(b - 0.36) < 0.01) || (r > 0.98 && Math.abs(g - 0.8) < 0.01 && Math.abs(b - 0.35) < 0.01);
/** Where a pilot's eyes are in this model: just under the highest point of the canopy glass. */
export function eyeIn(geometries: BufferGeometry[]): Vector3 {
  const top = new Vector3(0, -Infinity, 0), v = new Vector3();
  for (const g of geometries) {
    const p = g.getAttribute('position'), c = g.getAttribute('color');
    if (c) for (let i = 0; i < p.count; i++) if (isGlass(c.getX(i), c.getY(i), c.getZ(i)) && p.getY(i) > top.y) top.copy(v.fromBufferAttribute(p, i));
  }
  return Number.isFinite(top.y) ? top.set(0, top.y - 0.08, top.z) : top.set(0, 1.25, -4.6);
}
/**
 * The jet you are sitting in, as the others see it, with the canopy glass and the part the cockpit takes
 * up cut away. `pin` fixes each material and mesh to the eye like the rest of the cockpit.
 */
export function createOwnJet(id: JetId, skin: Skin, to: Group, pin: (m: ShaderMaterial) => void, hook: (o: Mesh) => void) {
  const model: JetModel = buildJet(id, skin), geos: BufferGeometry[] = [], seen = new Set<ShaderMaterial>(), hooked = new Set<Mesh>();
  model.root.traverse((o) => { if (o instanceof Mesh && !(o instanceof InstancedMesh)) geos.push(o.geometry); });
  const eye = eyeIn(geos);
  model.root.position.copy(eye).negate();
  to.add(model.root);
  /** Stores add meshes as they are hung, so this runs again after each change. */
  const dress = () => model.root.traverse((o) => {
    if (!(o instanceof Mesh) || hooked.has(o)) return;
    hooked.add(o); o.frustumCulled = false;
    const m = o.material;
    // A helicopter's blades would sweep across the whole view.
    if (o.parent === model.root && o.position.y > eye.y + 0.2) { o.visible = false; return; }
    if (m instanceof MeshBasicMaterial) { o.visible = false; return; }
    if (m instanceof ShaderMaterial && !seen.has(m)) {
      seen.add(m); m.userData.shadow = false; pin(m);
      m.vertexShader = `uniform vec3 uShift;\n${m.vertexShader}`;
      m.uniforms.uEyeZ = { value: eye.z };
      m.fragmentShader = `uniform float uEyeZ;\n${m.fragmentShader.replace(/void main\(\)\s*\{/, `void main(){
        if (abs(vL.x) < 1.3 && vL.z < uEyeZ + 1.3) discard;
        if (abs(vL.x) < 1. && (distance(vC, vec3(.17, .17, .36)) < .02 || distance(vC, vec3(1., .8, .35)) < .02)) discard;`)}`;
    }
    hook(o);
  });
  let hung = '';
  return {
    model,
    update(s: JetState) {
      const ammo = s.ammo.join();
      if (ammo !== hung) { hung = ammo; model.setStores?.(s.loadout.stations, s.ammo); dress(); }
      model.setGear?.(s.gear);
      model.setBurn(s.input.boost && s.boost > 0 ? 1 : Math.max(0, s.input.throttle) * 0.5);
    },
    /** Shapes are shared with every other jet of the kind, so only the paint is ours to free. */
    dispose() { for (const m of seen) m.dispose(); },
  };
}
