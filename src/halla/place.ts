/** Where Fly again picks the mission up: the stage the ship was lost in. Coming in through the briefing starts from the open sea. */
import { BERGS, FORT_HOLD, KITE_HOLD, SHIP_START } from './site';
import type { StageName } from './story';

/** Where she is when a stage is picked up. */
export const SHIP_AT: Record<StageName, number> = { swell: SHIP_START, floes: SHIP_START, sisters: BERGS[2] + 60, door: FORT_HOLD, kite: -300, harbour: KITE_HOLD };
let place: { stage: StageName; who: string } | null = null;
/** `who` is who flew it: another crew starts from the sea. */
export const keepPlace = (stage: StageName, who: string) => { place = stage === 'swell' || stage === 'floes' ? null : { stage, who }; };
export const forgetPlace = () => { place = null; };
/** Good for one go: the next flight starts from the sea unless she is lost again. */
export const takePlace = (who: string) => { const p = place; place = null; return p?.who === who ? p.stage : null; };
