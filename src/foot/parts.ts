import { BoxGeometry, BufferAttribute, type BufferGeometry, Color, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
type P3 = [number, number, number];
/** Simple coloured shapes melted into one mesh. */
export class Parts {
  private list: BufferGeometry[] = [];
  add(g: BufferGeometry, colour: string, at: P3, turn: P3 = [0, 0, 0]) {
    const n = g.index ? g.toNonIndexed() : g, c = new Color(colour), count = n.attributes.position.count, a = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) a.set([c.r, c.g, c.b], i * 3);
    n.setAttribute('color', new BufferAttribute(a, 3)); n.deleteAttribute('uv');
    n.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1)));
    this.list.push(n);
    return this;
  }
  box(colour: string, at: P3, size: P3, turn?: P3) { return this.add(new BoxGeometry(...size), colour, at, turn); }
  ball(colour: string, at: P3, r: number, stretch: P3 = [1, 1, 1]) { return this.add(new SphereGeometry(r, 12, 8).scale(...stretch), colour, at); }
  ring(colour: string, at: P3, r: number, tube: number) { return this.add(new TorusGeometry(r, tube, 6, 20), colour, at); }
  /** Lies along Z: a barrel. */
  rod(colour: string, at: P3, r: number, len: number, sides = 10) { return this.add(new CylinderGeometry(r, r, len, sides), colour, at, [Math.PI / 2, 0, 0]); }
  /** A tapering bar from a to b. */
  limb(colour: string, a: P3, b: P3, r0: number, r1: number, sides = 8) {
    const A = new Vector3(...a), d = new Vector3(...b).sub(A), e = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()));
    return this.add(new CylinderGeometry(r1, r0, d.length(), sides), colour, A.addScaledVector(d, 0.5).toArray() as P3, [e.x, e.y, e.z]);
  }
  build(): BufferGeometry { return mergeGeometries(this.list); }
}
