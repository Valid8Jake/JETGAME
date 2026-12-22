import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
type P3 = [number, number, number];
/** Collects simple coloured shapes and melts them into one mesh, so a whole room is a few draw calls. */
export class Parts {
  private list: BufferGeometry[] = [];
  add(g: BufferGeometry, colour: string, at: P3 = [0, 0, 0], turn: P3 = [0, 0, 0]) {
    const n = g.index ? g.toNonIndexed() : g, c = new Color(colour), count = n.attributes.position.count, a = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) a.set([c.r, c.g, c.b], i * 3);
    n.setAttribute('color', new BufferAttribute(a, 3)); n.deleteAttribute('uv');
    n.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1)));
    this.list.push(n);
    return this;
  }
  box(colour: string, at: P3, size: P3, turn?: P3) { return this.add(new BoxGeometry(...size), colour, at, turn); }
  ball(colour: string, at: P3, r: number, stretch: P3 = [1, 1, 1]) { return this.add(new SphereGeometry(r, 12, 8).scale(...stretch), colour, at); }
  /** Upright unless turned. */
  tube(colour: string, at: P3, r0: number, r1: number, len: number, turn?: P3, sides = 10) { return this.add(new CylinderGeometry(r1, r0, len, sides), colour, at, turn); }
  cone(colour: string, at: P3, r: number, len: number, turn?: P3, sides = 10) { return this.add(new ConeGeometry(r, len, sides), colour, at, turn); }
  /** A round bar between two points. */
  bar(colour: string, a: P3, b: P3, r: number, sides = 6) {
    const A = new Vector3(...a), d = new Vector3(...b).sub(A), q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()), e = new Euler().setFromQuaternion(q);
    return this.tube(colour, A.addScaledVector(d, 0.5).toArray() as P3, r, r, d.length(), [e.x, e.y, e.z], sides);
  }
  build(): BufferGeometry { return mergeGeometries(this.list); }
}
