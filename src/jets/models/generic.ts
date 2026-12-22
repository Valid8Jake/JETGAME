import type { JetId, JetSpec } from '@/contracts';
import { DARK, GLASS, GOLD, GREY, Mould, PAINT, type Shape } from '../kit';
/** Stand-in for jets whose own model file does not exist yet: right size, one or two engines and fins. */
export default function generic(s: JetSpec): Shape {
  const paint = new Mould(), detail = new Mould(), L = s.length / 2, W = s.halfSpan;
  const single = (['f16', 'f35', 'typhoon'] as JetId[]).includes(s.id), oneFin = (['f16', 'typhoon'] as JetId[]).includes(s.id), delta = s.id === 'typhoon';
  const body = single && s.id !== 'typhoon' ? 0.95 : 1.55, ex = single && s.id !== 'typhoon' ? [0] : [0.75, -0.75];
  paint.loft([{ z: -L, y: -0.1, w: 0.05, up: 0.05, down: 0.05 }, { z: -L * 0.78, y: 0, w: 0.5, up: 0.45, down: 0.45 }, { z: -L * 0.45, y: 0.05, w: 0.85, up: 0.8, down: 0.85 }, { z: -L * 0.1, y: 0.05, w: body, up: 0.8, down: 0.9, box: 0.5 }, { z: L * 0.5, y: 0.05, w: body, up: 0.65, down: 0.75, box: 0.5 }, { z: L * 0.86, y: 0.05, w: body * 0.85, up: 0.5, down: 0.55, box: 0.4 }], PAINT);
  if (delta) { paint.wing([body * 0.8, 0, -L * 0.25], [body * 0.8, 0, L * 0.78], [W, 0, L * 0.62], [W, 0, L * 0.78], 0.28); paint.wing([0.6, 0.35, -L * 0.62], [0.6, 0.35, -L * 0.42], [2.1, 0.2, -L * 0.4], [2.1, 0.2, -L * 0.33], 0.12, 0); }
  else { paint.wing([body * 0.8, 0.1, -L * 0.18], [body * 0.8, 0.1, L * 0.45], [W, 0.05, L * 0.22], [W, 0.05, L * 0.42], 0.28); paint.wing([body * 0.7, 0, L * 0.6], [body * 0.7, 0, L * 0.92], [W * 0.55, 0, L * 0.88], [W * 0.55, 0, L * 1.02], 0.16, 0); }
  if (oneFin) paint.wing([0, 0.6, L * 0.2], [0, 0.5, L * 0.85], [0.01, 3.4, L * 0.72], [0.01, 3.4, L * 0.95], 0.22, 0.24, false);
  else paint.wing([body * 0.8, 0.5, L * 0.35], [body * 0.8, 0.5, L * 0.82], [body * (s.id === 'f18' ? 1.35 : 0.9), 3, L * 0.72], [body * (s.id === 'f18' ? 1.35 : 0.9), 3, L * 0.95], 0.2, 0.24);
  for (const x of ex) detail.loft([{ z: L * 0.8, y: 0.05, w: 0.6, up: 0.58, down: 0.58 }, { z: L * 0.97, y: 0.05, w: 0.46, up: 0.44, down: 0.44 }], (z) => (z > L * 0.96 ? DARK : GREY), x);
  detail.loft([{ z: -L * 0.72, y: 0.35, w: 0.05, up: 0.05, down: 0.2 }, { z: -L * 0.6, y: 0.45, w: 0.44, up: 0.55, down: 0.3 }, { z: -L * 0.45, y: 0.55, w: 0.55, up: 0.72, down: 0.3 }, { z: -L * 0.22, y: 0.65, w: 0.1, up: 0.15, down: 0.1 }], (_z, a) => (a > 0.14 && a < 0.36 ? GOLD : GLASS), 0, 16);
  return { paint, detail, nozzleSize: 0.5, nozzles: ex.map((x) => [x, 0.05, L * 0.97]), wingtips: [[W, 0, L * 0.4], [-W, 0, L * 0.4]], hardpoints: [[W, 0, L * 0.3], [W * 0.7, -0.35, L * 0.22], [W * 0.45, -0.4, L * 0.15], [0.6, -1, 0]], wheels: [[0, -0.6, -L * 0.5], [1.3, -0.6, L * 0.22], [-1.3, -0.6, L * 0.22]] };
}
