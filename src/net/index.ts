/**
 * Online play for two. What other modules need to know:
 * - Each machine flies, damages and respawns the jets that are `local` to it. Everything else is moved here.
 * - Bus events go to the other machine by themselves, except `broken` and `end`. `score` and `stage` count only from the host.
 * - If a friend is gone for 10 s their jets turn `local` with `bot` on, and `game.isHost` turns true. Read both every tick.
 * - Testing on one computer: open two tabs with `?net=tab`. Add `&lag=100&jitter=30&loss=5` for a bad network.
 */
import type { Game, Session } from '@/contracts';
import { watch } from './notice';
import { createSession as create, type NetSession } from './session';
export { cleanCode } from './link';
export { nameFor } from './session';

export function createSession(): Session {
  const s = create(), stage = document.querySelector<HTMLElement>('#stage');
  if (stage) watch(s, stage);
  return s;
}
/** True once both players' levels are loaded, and always when nobody else is expected. Start countdowns on this. */
export function bothHere(g: Game, s: Session): boolean { const b = (s as NetSession).bridge; return !b || b.game !== g || b.alone || b.together; }
/** In onStart: the match is already flying (a friend coming back, or the host pressed start again), so play it at once. */
export const alreadyFlying = (s: Session) => (s as NetSession).live;
/** Round trip in ms, or null. */
export const pingOf = (s: Session) => (s as NetSession).ping ?? null;
/** The address that brings a friend straight to the lobby. */
export function inviteLink(code: string, screen?: string): string {
  const u = new URL(location.href), keep = ['net', 'peer', 'lag', 'jitter', 'loss'].map((k) => [k, u.searchParams.get(k)] as const);
  u.search = ''; u.hash = '';
  for (const [k, v] of keep) if (v) u.searchParams.set(k, v);
  if (screen) u.searchParams.set('screen', screen);
  u.searchParams.set('join', code);
  return u.href;
}
