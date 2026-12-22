import type { JetId } from '@/contracts';
/** One cockpit, painted and fitted out by where the jet comes from. */
export interface Family {
  /** Panel, hood and light trim. */
  panel: string; hood: string; trim: string; rail: string; wall: string;
  stick: 'slim' | 'chunky' | 'ring' | 'tall';
  /** Fins seen in the mirrors and over your shoulder. */
  fins: 1 | 2;
}
const stealth: Omit<Family, 'fins'> = { panel: '#6f688f', hood: '#4f4768', trim: '#a79bd0', rail: '#8d84b4', wall: '#5d5688', stick: 'slim' };
const classic: Omit<Family, 'fins'> = { panel: '#77708a', hood: '#4b4560', trim: '#b3a8c8', rail: '#978fae', wall: '#68617f', stick: 'chunky' };
const euro: Omit<Family, 'fins'> = { panel: '#5f6a8c', hood: '#434964', trim: '#9caad0', rail: '#7f8db2', wall: '#505c80', stick: 'ring' };
const east: Omit<Family, 'fins'> = { panel: '#4f918f', hood: '#3f4a5c', trim: '#93cfc8', rail: '#6fb0ac', wall: '#437f82', stick: 'tall' };
export const FAMILY: Record<JetId, Family> = {
  f22: { ...stealth, fins: 2 }, f35: { ...stealth, fins: 2 }, f117: { ...stealth, fins: 2 }, sr71: { ...stealth, fins: 2 }, f16: { ...stealth, panel: '#6a6c92', wall: '#585b88', fins: 1 },
  f14: { ...classic, fins: 2 }, f15: { ...classic, fins: 2 }, f18: { ...classic, fins: 2 }, a10: { ...classic, fins: 2 }, uh60: { ...classic, fins: 1 },
  typhoon: { ...euro, fins: 1 }, su35: { ...east, fins: 2 }, su57: { ...east, fins: 2 }, mig29: { ...east, fins: 2 },
};
