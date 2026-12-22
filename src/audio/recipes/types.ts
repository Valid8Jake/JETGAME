import type { Rng } from '@/core/noise';
import type { Take } from '../dsp';
export type Recipes = Record<string, (r: Rng, take: number) => Take>;
