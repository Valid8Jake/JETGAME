import { bake, jobs } from './bank';
import type { Buf } from './dsp';
const post = self as unknown as { postMessage(m: unknown, move: Transferable[]): void; onmessage: ((e: MessageEvent<number>) => void) | null };
/** Told how many takes of each sound to make, then makes them all. */
post.onmessage = (e) => { for (const [id, k] of jobs(e.data)) { const t = bake(id, k); post.postMessage({ id, k, t }, (Array.isArray(t) ? t : [t]).map((c) => (c as Buf).buffer)); } };
