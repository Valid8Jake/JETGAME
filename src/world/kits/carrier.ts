import type { BlockDef, StructureDef } from '@/contracts';
type V3 = [number, number, number];
type Kit = { deck: number; length: number; width: number };
const DECK = ['#4a4956', '#454452', '#4e4c5a'], WHITE = '#d8d4d2', ORANGE = '#d9922e';

/** The Northwind. y = 0 is the sea, the deck's top is at `deck`, the bow points to -Z. Plates give way only to a bunker buster. */
export function carrier(o: Kit, cats: { x: number; z: number; endZ: number }[]): StructureDef {
  const blocks: BlockDef[] = [], { deck, length: L, width: W } = o;
  const add = (pos: V3, size: V3, color: string, strength = 4, e: Partial<BlockDef> = {}) => blocks.push({ pos, size, color, strength, ...e });
  const n = 22, s = L / n;
  for (let i = 0; i < n; i++) {
    const z = -L / 2 + (i + 0.5) * s, t = (i + 0.5) / n;
    // Port side bulges for the angled strip, starboard for the lifts and the island.
    const port = t < 0.05 ? 17 : t < 0.1 ? 20 : t < 0.2 ? 22 + (t - 0.1) * 40 : t < 0.42 ? 26 + (t - 0.2) * 59 : t < 0.8 ? W / 2 : t < 0.95 ? W / 2 - (t - 0.8) * 60 : 27;
    const star = t < 0.05 ? 17 : t < 0.1 ? 20 : t < 0.3 ? 22 + (t - 0.1) * 40 : t < 0.38 ? 33 : t < 0.86 ? W / 2 : 30;
    const cut = [-port, -port / 3, star / 3, star];
    for (let k = 0; k < 3; k++) add([(cut[k] + cut[k + 1]) / 2, deck - 1.5, z], [cut[k + 1] - cut[k], 3, s], DECK[(i * 2 + k) % 3]);
    // Gallery under the deck edge, then the hull, narrowing to the bow and the keel.
    add([(star - port) / 2, deck - 5, z], [star + port - 5, 4, s], '#565a72');
    const beam = t < 0.04 ? 8 : t < 0.09 ? 17 : t < 0.15 ? 26 : t < 0.24 ? 33 : 38;
    add([0, 12, z], [beam + 4, 10, s], '#686d87'); add([0, 4, z], [beam, 7, s], '#5e637d'); add([0, -1.6, z], [Math.max(6, beam - 3), 4.8, s], '#7c3a3e', 4, { anchor: true });
    if (i % 2 && i > 2) for (const a of [-1, 1]) add([a * (beam / 2 + 2.1), 13, z], [0.4, 1.4, 5], '#ffd98a', 1, { glow: true });
    if (i % 2) { add([-port + 0.5, deck + 0.25, z], [0.7, 0.5, 0.7], '#7ad0ff', 1, { glow: true }); add([star - 0.5, deck + 0.25, z], [0.7, 0.5, 0.7], '#7ad0ff', 1, { glow: true }); }
  }
  // Lift edges and the centre line.
  for (const [x, z] of [[33, -36], [33, 74], [-32, 96]]) { for (const a of [-1, 1]) add([x, deck + 0.05, z + a * 10], [11, 0.1, 0.5], ORANGE, 2); add([x - Math.sign(x) * 5.5, deck + 0.05, z], [0.5, 0.1, 20], ORANGE, 2); }
  // Catapults: track, start line and blast screen, lying flat so the middle of the deck stays clear.
  for (const c of cats) {
    const len = c.z - c.endZ;
    add([c.x, deck + 0.05, c.z - len / 2], [0.7, 0.1, len], WHITE, 2);
    for (const a of [-1, 1]) add([c.x + a * 1.4, deck + 0.04, c.z - len / 2], [0.35, 0.08, len], '#2f2e3c', 2);
    add([c.x, deck + 0.05, c.z + 9], [15, 0.1, 0.6], '#c2452f', 2);
    for (const a of [-1, 0, 1]) add([c.x + a * 5, deck + 0.1, c.z + 15], [4.8, 0.2, 5], '#3c4678', 2);
  }
  // Island on the starboard side.
  const x = 29, z = 22;
  add([x, deck + 6, z], [13, 12, 34], '#8c8a96'); add([x, deck + 15, z - 2], [12, 6, 26], '#7f7e8e'); add([x, deck + 20.5, z - 5], [13.6, 5, 17], '#8c8a96');
  add([x, deck + 20.9, z - 13.7], [12, 2, 0.5], '#ffd98a', 1, { glow: true }); add([x - 7, deck + 20.9, z - 5], [0.5, 2, 15], '#ffd98a', 1, { glow: true }); add([x - 6.2, deck + 15.6, z - 2], [0.5, 1.6, 22], '#8fc4e8', 1, { glow: true });
  add([x, deck + 23.7, z - 5], [15, 1.4, 18.6], '#4a4a66', 3); add([x + 1, deck + 22, z + 7], [7, 8, 7], '#6a697c', 3);
  add([x, deck + 34, z - 3], [2.4, 20, 2.4], '#34365a', 3); add([x, deck + 36, z - 3], [15, 1.4, 1.6], '#34365a', 2); add([x, deck + 29, z - 3], [7, 1.2, 7], '#34365a', 2);
  add([x, deck + 31.4, z - 6.6], [9, 3.6, 0.8], '#c9cbd6', 1); add([x, deck + 45, z - 3], [1, 2, 1], '#ff5a48', 1, { glow: true });
  for (const a of [-1, 0, 1]) add([x - 6.7, deck + 8, z + a * 9], [0.4, 3, 3.4], '#4a4a66', 2);
  // Tractors and crates in the lee of it.
  for (const [a, b, c] of [[27, 50, '#d9b04a'], [32, 56, '#d9b04a'], [25, 60, '#8c5a4a'], [34, -8, '#d9b04a']] as [number, number, string][]) { add([a, deck + 0.9, b], [2.6, 1.8, 4.6], c, 1); add([a, deck + 2.1, b + 1], [1.8, 0.8, 1.6], '#34365a', 1); }
  // The landing lights: green is on the glide, amber above, red below.
  for (let i = 0; i < 5; i++) add([-W / 2 + 1.6, deck + 1 + i * 1.3, 62], [1.6, 1.1, 0.6], i === 2 ? '#7dffa0' : i > 2 ? '#ffc65a' : '#ff5a48', 1, { glow: true });
  for (const a of [-1, 1]) add([-W / 2 + 1.6 + a * 2.6, deck + 3.6, 62], [3.2, 0.8, 0.6], '#7dffa0', 1, { glow: true });
  add([-W / 2 + 1.6, deck + 3, 62.6], [2.2, 6.8, 0.6], '#34365a', 2);
  return { id: 'carrier', blocks };
}

/** The angled strip, set down on the deck as its own structure because it is turned. -Z is the way a jet rolls, z = 0 the third wire. */
export function landingStrip(o: { deck: number; halfWidth: number; length: number; wires: number[] }): StructureDef {
  const { deck, halfWidth: w, length: L, wires } = o, aft = 44, mid = aft - L / 2;
  const blocks: BlockDef[] = [{ pos: [0, deck - 1, mid], size: [w * 2 + 3, 2.1, L], color: '#3f3e4b', strength: 4 }, { pos: [0, deck / 2 - 3, mid], size: [4, deck + 3, 4], color: '#565a72', strength: 4, anchor: true }];
  const mark = (x: number, z: number, sx: number, sz: number, color: string, glow = false) => blocks.push({ pos: [x, deck + 0.1, z], size: [sx, 0.14, sz], color, strength: 2, glow });
  for (const s of [-1, 1]) mark(s * w, mid, 0.8, L, WHITE);
  for (let z = aft - 8; z > aft - L + 6; z -= 14) mark(0, z, 0.9, 8, ORANGE);
  for (let z = aft - 1; z > aft - L; z -= 14) mark(0, z, 0.6, 0.8, '#fff0b8', true);
  for (const z of wires) mark(0, z, w * 2 - 1, 0.35, '#c9cbd6');
  for (let i = -5; i <= 5; i++) if (i) mark(i * 2.2, aft - 3, 1.1, 5, WHITE);
  return { id: 'strip', blocks };
}
