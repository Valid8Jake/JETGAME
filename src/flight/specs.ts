import type { JetId, JetSpec } from '@/contracts';
import { ALL } from '@/core/unlock';
type T = JetSpec['traits'];
const j = (id: JetId, name: string, cruise: number, boost: number, turn: number, hull: number, rounds: number, bars: JetSpec['bars'], knownFor: string, halfSpan: number, length: number, o: { cobra?: true; stage1?: true; heli?: true; traits?: T } = {}): Omit<JetSpec, 'row'> =>
  ({ id, name, cruise, boost, turn, hull, rounds, bars, knownFor, halfSpan, length, cobra: !!o.cobra, stage1: !!o.stage1 || ALL, heli: !!o.heli, grip: o.heli ? 6 : 3.5, traits: o.traits });
/** BUILD-SPEC section 5 table, in the hangar's order. All fourteen fly; a row without stage1 would show as locked. */
const LIST = [
  j('f22', 'F-22 Raptor', 210, 340, 88, 90, 4, [5, 5, 3, 4], 'Does everything well', 6.8, 18.9, { cobra: true, stage1: true }),
  j('f35', 'F-35 Lightning II', 195, 310, 78, 100, 4, [4, 4, 4, 5], 'Locks on 20% faster', 5.4, 15.7, { stage1: true, traits: { lockTime: 0.8 } }),
  j('f14', 'F-14 Tomcat', 205, 345, 68, 100, 4, [4, 3, 4, 5], 'Long lance reaches 25% further', 8, 19.1, { stage1: true, traits: { longRange: 1.25 } }),
  j('f15', 'F-15 Eagle', 215, 350, 78, 100, 4, [5, 4, 4, 5], 'Fast climber', 6.5, 19.4, { stage1: true, traits: { climb: 0.5 } }),
  j('f16', 'F-16 Falcon', 205, 325, 95, 75, 4, [4, 5, 2, 3], 'Tightest turn without a cobra', 5, 15, { stage1: true }),
  j('f18', 'F/A-18 Hornet', 195, 310, 84, 95, 4, [4, 4, 4, 5], 'Easiest carrier landing', 6.2, 17.1, { stage1: true }),
  j('a10', 'A-10 Warthog', 130, 180, 72, 160, 6, [2, 3, 6, 6], 'Gun does triple damage to ground targets', 8.8, 16.3, { stage1: true, traits: { gunGround: 3 } }),
  j('f117', 'F-117 Nighthawk', 180, 260, 58, 80, 4, [3, 2, 3, 3], 'SAMs see it at half range', 6.6, 20, { stage1: true, traits: { samRange: 0.5 } }),
  j('sr71', 'SR-71 Blackbird', 270, 460, 45, 80, 2, [6, 1, 2, 1], 'Nothing catches it', 8.5, 30, { stage1: true }),
  j('typhoon', 'Typhoon', 212, 340, 90, 85, 4, [5, 5, 3, 5], 'Boost refills 20% faster', 5.5, 16, { stage1: true, traits: { boostRefill: 1.2 } }),
  j('su35', 'Su-35 Flanker', 208, 335, 90, 95, 4, [5, 5, 4, 5], 'Best cobra', 7.6, 21.9, { cobra: true, stage1: true }),
  j('su57', 'Su-57 Felon', 212, 342, 88, 90, 4, [5, 5, 3, 5], 'SAMs see it at 70% range', 7, 20.1, { cobra: true, stage1: true, traits: { samRange: 0.7 } }),
  j('mig29', 'MiG-29 Fulcrum', 200, 325, 92, 80, 4, [4, 5, 3, 4], 'Turns hard, burns boost fast', 5.7, 17.3, { cobra: true, stage1: true, traits: { boostDrain: 1.3 } }),
  j('uh60', 'UH-60 Black Hawk', 75, 110, 110, 140, 6, [1, 4, 6, 5], 'Hovers, lands anywhere flat', 8.2, 19.8, { heli: true, stage1: true }),
];
export const SPECS = Object.fromEntries(LIST.map((s, row) => [s.id, { ...s, row }])) as Record<JetId, JetSpec>;
export const JET_ORDER = LIST.map((s) => s.id);
