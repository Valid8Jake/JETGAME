import type { Session } from '@/contracts';
/** STUB for builder 10: always solo. */
export function createSession(): Session {
  const no = () => Promise.reject(new Error('Online play is not built yet'));
  return { role: 'solo', state: 'idle', code: null, me: 'p1', mate: null, host: no, join: no, leave() {}, setReady() {}, start() {}, onStart: () => () => {}, onChange: () => () => {}, attach: () => () => {} };
}
