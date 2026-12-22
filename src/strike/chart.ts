/** The briefing chart: the real level seen from above, painted in the colours of design/art/briefing-map.png. */
import type { LevelSpec } from '@/contracts';
import { maps } from '@/world';
import { RIVER_LENGTH, riverAt } from './route';
import { STRIKE_LEVEL } from './site';

export const CHART = 320;
/** A square of a level: metres across, and where its left and top edges are. */
export interface Area { level: LevelSpec; span: number; west: number; north: number }
const KESSA: Area = { level: STRIKE_LEVEL, span: 9200, west: -4600, north: -6000 };
export const toChart = (x: number, z: number, a = KESSA): [number, number] => [((x - a.west) / a.span) * CHART, ((z - a.north) / a.span) * CHART];
export const metres = (m: number, a = KESSA) => (m / a.span) * CHART;
/** The river as an SVG path, nudged sideways so the way out can sit beside the way in. */
export function riverPath(side: number, from = -520, to = RIVER_LENGTH - 60): string {
  const out: string[] = [];
  for (let s = from; s <= to; s += 160) { const p = riverAt(s, undefined, side), [x, y] = toChart(p.x, p.z); out.push(`${x.toFixed(1)} ${y.toFixed(1)}`); }
  return `M${out.join('L')}`;
}
const INKS = ['#1f2c5c', '#3a3a5e', '#4c74c4', '#6f93dc', '#a9adb8', '#d5dadf', '#fdf1d8'].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
const SEA = [[29, 58, 104], [38, 78, 126]], PINE = [30, 62, 66], BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const painted = new Map<string, ImageData>();
/** Paints a few rows at a time so the screen opens at once. Returns a stop function. */
export function paintChart(canvas: HTMLCanvasElement, area = KESSA): () => void {
  canvas.width = canvas.height = CHART;
  const c = canvas.getContext('2d');
  if (!c) return () => {};
  const done = painted.get(area.level.map);
  if (done) { c.putImageData(done, 0, 0); return () => {}; }
  const map = maps.get(area.level.map).create(area.level), img = c.createImageData(CHART, CHART), { west: WEST, north: NORTH } = area, px = area.span / CHART, W = CHART + 1;
  let above = new Float32Array(W), here = new Float32Array(W), y = -1, on = true;
  const row = (r: number, into: Float32Array) => { for (let i = 0; i < W; i++) into[i] = map.base(WEST + (i - 1) * px, NORTH + r * px); };
  row(-1, above);
  const work = () => {
    if (!on) return;
    const until = performance.now() + 9;
    while (++y < CHART) {
      row(y, here);
      for (let x = 0; x < CHART; x++) {
        const h = here[x + 1], dx = (h - here[x]) / px, dz = (h - above[x + 1]) / px, d = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16, slope = 1 - 1 / Math.hypot(dx, 1, dz);
        let ink: number[];
        if (map.water !== null && h < map.water) ink = SEA[h > map.water - 22 && d > 0.5 ? 1 : 0];
        else {
          const lit = 0.66 + (dx * 0.62 + dz * 0.5) / Math.hypot(dx, 1, dz);
          ink = INKS[Math.max(0, Math.min(INKS.length - 1, Math.floor(lit * (INKS.length - 1) + d)))];
          const t = map.treeAt(WEST + x * px, NORTH + y * px, h, slope);
          if (t.chance > 0.35 && d < t.chance * 0.5) ink = PINE;
        }
        img.data.set([ink[0], ink[1], ink[2], 255], (y * CHART + x) * 4);
      }
      [above, here] = [here, above];
      if (performance.now() > until) break;
    }
    c.putImageData(img, 0, 0, 0, 0, CHART, Math.min(CHART, y + 1));
    if (y >= CHART - 1) { painted.set(area.level.map, img); return; }
    requestAnimationFrame(work);
  };
  work();
  return () => { on = false; };
}
