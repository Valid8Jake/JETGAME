import { Box3, InstancedMesh, Vector3 } from 'three';
import type { Group, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { JetId, Loadout } from '@/contracts';
import { SPECS } from '@/flight/specs';
import { SKINS, buildJet, roundPlace, standHeight, weaponRadius } from './index';
const ALL = Object.keys(SPECS) as JetId[];
const LOAD: Loadout['stations'] = ['heat', 'radar', 'laser', 'bunker'];
const hung = (root: Object3D) => { let n = 0; root.traverse((o) => { if (o instanceof InstancedMesh && o.visible) n += o.count; }); return n; };
describe.each(ALL)('%s', (id) => {
  const jet = buildJet(id, SKINS.splinter), size = new Box3().setFromObject((jet.root as Group).children[0]).getSize(new Vector3());
  it('has the size the flight table says', () => {
    // A helicopter's span and length are its rotors', so measure all of it.
    if (SPECS[id].heli) new Box3().setFromObject(jet.root).getSize(size);
    expect(Math.abs(size.x / 2 - SPECS[id].halfSpan)).toBeLessThan(0.6);
    expect(Math.abs(size.z - SPECS[id].length)).toBeLessThan(2.2);
  });
  it('mirrors left and right', () => {
    const b = new Box3().setFromObject(jet.root.children[0]);
    expect(b.min.x).toBeCloseTo(-b.max.x, 3);
    expect(jet.hardpoints).toHaveLength(8);
    for (let i = 0; i < 8; i += 2) { expect(jet.hardpoints[i].x).toBeCloseTo(-jet.hardpoints[i + 1].x); expect(jet.hardpoints[i].x).toBeLessThan(0); }
  });
  it('hangs what is aboard and drops what is fired', () => {
    const n = SPECS[id].rounds;
    jet.setStores!(LOAD, [n, n, n, 2]); expect(hung(jet.root)).toBe(n * 3 + 2);
    jet.setStores!(LOAD, [n - 1, n, 0, 1]); expect(hung(jet.root)).toBe(n * 2);
    jet.setStores!(['heat', 'heat', 'heat', 'heat'], [n, n, n, n]); expect(hung(jet.root)).toBe(n * 4);
  });
  it('keeps belly stores off the ground', () => {
    for (let n = 0; n < 2; n++) expect(roundPlace(jet.hardpoints, 3, n, 'bunker', 2).y - weaponRadius('bunker') * 2.6).toBeGreaterThan(-standHeight(id));
  });
  it('stands on its wheels', () => {
    const j = buildJet(id, SKINS.ghost); j.setGear!(true);
    const low = new Box3(); j.root.updateMatrixWorld(true); j.root.traverseVisible((o) => { if ((o as { geometry?: unknown }).geometry) low.expandByObject(o); });
    expect(low.min.y).toBeCloseTo(-standHeight(id), 1);
  });
  it('breaks into 6 to 9 pieces that add up to the jet', () => {
    const p = jet.pieces!(), whole = new Box3().setFromObject(jet.root.children[0]), sum = new Box3();
    expect(p.length).toBeGreaterThanOrEqual(6); expect(p.length).toBeLessThanOrEqual(9);
    for (const o of p) { o.updateMatrixWorld(true); sum.expandByObject(o.children[0]); }
    expect(sum.min.distanceTo(whole.min)).toBeLessThan(0.01); expect(sum.max.distanceTo(whole.max)).toBeLessThan(0.01);
    expect(jet.pieces!()[0]).not.toBe(p[0]);
  });
});
