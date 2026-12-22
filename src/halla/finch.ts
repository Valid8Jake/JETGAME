/** What Finch does at each stage. He is flown by the shared bot; this only decides his orders. */
import { giveOrder, type Order } from '@/ai';
import type { Game, JetState, Loadout } from '@/contracts';
import { SKINS } from '@/jets/skins';
import { boats, boatsPast, THROUGH } from './convoy';
import { FORT_Z, KITE, laneX, lane, legAim } from './site';
import type { StageName } from './story';

/** Laser bombs for the ice, the lamps, the arch and the cables. */
export const FINCH: Loadout = { jet: 'f18', skin: { ...SKINS.arctic }, callsign: 'Finch', stations: ['heat', 'laser', 'laser', 'heat'] };

export interface Sight {
  stage: StageName; lead: JetState; shipZ: number;
  /** Seconds the ship has been stopped by something in her way, and what it is. */
  stuckFor: number; berg: number;
  lit: string | null; lamps: readonly boolean[];
  /** Legs of the arch still standing, moorings still tied. */
  legs: (-1 | 1)[]; moor: number[];
  /** Seconds since anything got done. After a while he stops waiting for you. */
  quiet: number;
}
const nearestOf = <T>(list: T[], far: (t: T) => number): T | undefined => [...list].sort((a, b) => far(a) - far(b))[0];

/** Order, and a name for it, so the same order is not given twice. */
export function decide(g: Game, me: JetState, s: Sight): [string, Order] {
  const lead = s.lead, hit = (id: string): [string, Order] => [id, { do: 'attack', target: id }];
  const wing = (): [string, Order] => (lead.alive ? ['wing', { do: 'wing', leader: lead.id }] : around('ship', laneX(s.shipZ), 260, s.shipZ, 800));
  const around = (name: string, x: number, y: number, z: number, radius: number): [string, Order] => [`${name}${Math.round(z / 400)}`, { do: 'patrol', at: { x, y, z }, radius }];
  switch (s.stage) {
    case 'swell': return s.quiet > 30 ? around('ship', laneX(s.shipZ), 260, s.shipZ, 500) : wing();
    case 'floes': case 'harbour': return s.berg >= 0 && s.stuckFor > (s.stage === 'floes' ? 14 : 10) ? hit(`berg-${s.berg + 1}`) : wing();
    case 'sisters': {
      if (s.lit === me.id) return around('dance', laneX(FORT_Z), 230, FORT_Z, 700);
      const i = nearestOf([0, 1].filter((k) => s.lamps[k]), (k) => Math.abs(g.targets.get(`light-${k + 1}`)!.pos.x - me.pos.x));
      return i !== undefined && s.quiet > 5 ? hit(`light-${i + 1}`) : wing();
    }
    case 'door': {
      const chase = nearestOf(boats(g), (b) => b.pos.z);
      // Any that got through are shooting at her: those first, always the one closest to her, so he sees each run through.
      const loose = nearestOf(boatsPast(g), (b) => b.pos.z);
      if (loose) return hit(loose.id);
      if (!s.legs.length) return chase ? hit(chase.id) : wing();
      // One leg can go early. The last one waits for the ship.
      if (s.legs.length === 2 || s.shipZ < THROUGH) {
        const leg = nearestOf(s.legs, (k) => -Math.abs(legAim(k).x - lead.pos.x))!;
        if (s.legs.length === 2 ? s.shipZ < 760 : s.quiet > 2) return hit(leg < 0 ? 'leg-1' : 'leg-2');
      }
      return around('arch', lane(260).x, 260, 260, 700);
    }
    case 'kite': {
      const foe = [...g.jets.values()].filter((j) => j.team === 'red' && j.alive);
      const next = nearestOf(s.moor, (k) => { const t = g.targets.get(`moor-${k + 1}`); return t ? -t.pos.distanceTo(lead.pos) : 0; });
      if (next !== undefined && (!foe.length || s.quiet > 22)) return hit(`moor-${next + 1}`);
      return foe.length ? around('kite', KITE.x, 420, KITE.z, 900) : wing();
    }
  }
}
export function createFinch() {
  let last = '';
  return { think(g: Game, me: JetState, s: Sight) { const [key, order] = decide(g, me, s); if (key !== last) { last = key; giveOrder(me, order); } }, forget() { last = ''; } };
}
