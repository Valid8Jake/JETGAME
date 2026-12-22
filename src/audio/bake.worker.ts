import { bake, jobs } from './bank';
import type { Buf } from './dsp';
const post = self as unknown as { postMessage(m: unknown, move: Transferable[]): void };
for (const [id, k] of jobs()) { const t = bake(id, k); post.postMessage({ id, k, t }, (Array.isArray(t) ? t : [t]).map((c) => (c as Buf).buffer)); }
