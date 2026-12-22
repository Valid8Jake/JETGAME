import type { Skin } from '@/contracts';
/** The five hangar skins, colours from the design. */
export const SKINS = {
  ghost: { pattern: 'plain', main: '#a9b0bf', second: '#7d859a', tips: '#e85a3a' },
  splinter: { pattern: 'splinter', main: '#dfe4ec', second: '#5d6883', tips: '#f0a040' },
  tiger: { pattern: 'stripes', main: '#f2b63c', second: '#2a2438', tips: '#f2f0e6' },
  arctic: { pattern: 'splinter', main: '#f4f7fb', second: '#7fa9cf', tips: '#2456b8' },
  midnight: { pattern: 'digital', main: '#343850', second: '#23253a', tips: '#36d6c3' },
} satisfies Record<string, Skin>;
