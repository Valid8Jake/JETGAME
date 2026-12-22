/** World units are metres, seconds and radians. +Y is up, a jet's nose points down its local -Z. */
export const FT_PER_M = 3.28084;
export const KT_PER_MS = 1.94384;
export const DEG = Math.PI / 180;
export const toKt = (ms: number) => Math.round(ms * KT_PER_MS);
export const toFt = (m: number) => Math.round(m * FT_PER_M);
export const fromFt = (ft: number) => ft / FT_PER_M;
/** 0:47.32 */
export function fmtTime(s: number): string {
  const c = Math.round(s * 100);
  return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`;
}
/** 1:12 */
export const fmtClock = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
export const fmtFt = (m: number) => toFt(Math.max(0, m)).toLocaleString('en-US');
export const fmtKm = (m: number) => (m / 1000).toFixed(1);
