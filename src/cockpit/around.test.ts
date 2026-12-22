import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FAMILY } from './families';
import { buildAround } from './around';
describe('looking round the cockpit', () => {
  it('keeps everything clear of the camera and puts most of it behind or beside you', () => {
    for (const jet of ['f22', 'f15', 'typhoon', 'su35'] as const) {
      let near = Infinity, behind = 0, all = 0;
      const v = new Vector3();
      for (const p of buildAround(FAMILY[jet])) { const a = p.geo.getAttribute('position'); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); near = Math.min(near, v.length()); all++; if (v.z > 0) behind++; } }
      expect(near).toBeGreaterThan(0.28); expect(behind / all).toBeGreaterThan(0.5);
    }
  });
});
