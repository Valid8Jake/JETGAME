/** Every word spoken in "Light for Halla". One breath each, shown on screen. */
import type { Line } from '@/strike/story';
export type StageName = 'swell' | 'floes' | 'sisters' | 'door' | 'kite' | 'harbour';
export const STAGES: StageName[] = ['swell', 'floes', 'sisters', 'door', 'kite', 'harbour'];
const M = (text: string): Line => ({ who: 'MARLOW', text }), F = (text: string): Line => ({ who: 'FINCH', text }), T = (text: string): Line => ({ who: 'TERN', text }), B = (text: string): Line => ({ who: 'BREE', text });

export const OPENING: Record<StageName, Line[]> = {
  swell: [M('Halla has been dark since you drowned that dam. Fix it.'), B('Patience here! One generator, one stove, no guns. Hello!'), T('Mind the spouts. They walk. Bomb the foot and they fall.')],
  floes: [B('There you are! There is a small amount of ice in my way.'), T('That is Kessa ice. We did that.'), T('They moored mines round it. Shoot one. Stand well back.')],
  sisters: [T('The Sisters. Two forts, two lamps, one bad temper.'), T('They only ever look at one jet. The other is invisible.'), F('So one of us is very brave and one of us is very sneaky.')],
  door: [B('I have six boats behind me, and none of them are waving.'), T('Let her under the arch first. Then take both its legs.'), F('Bags I the left leg. Or the right. Whichever you hate.')],
  kite: [M('That is the eye. And that is their gun station, on a string.'), T('Four cables hold it down. No cables, no station.'), F('Two fighters up there. I will keep them busy. Probably.')],
  harbour: [T('Halla ahead. You cannot see it. That is rather the point.'), B('One more lump in the harbour mouth, if you would be so kind.')],
};
export const SAY = {
  spout: F('You bombed the weather! You can DO that?'),
  berg: B('Lovely. Coming through.'),
  stuck: B('She is creaking a bit. Any time you like.'),
  chain: T('One mine, and the rest got the idea.'),
  litYou: F('They are looking at you! Keep them looking!'),
  litFinch: F('It is on me! It is very bright! Go, go, go!'),
  lampOne: T('One Sister is blind. The other has noticed.'),
  now: B('I am under and out the other side! Drop it!'),
  leg: T('One leg gone. She is standing on the other. Stubborn.'),
  early: T('Early, but shut is shut. She can squeeze past the rubble.'),
  hurry: T('They are nearly at the arch. Drop it now or not at all!'),
  loose: B('They are through! Guns, please! Any guns! Yours!'),
  shut: T('Four thousand years it stood. Well. It was in a good cause.'),
  boatsOut: B('Nothing behind me but seagulls. Thank you!'),
  cable: T('Cable gone. Look at it lean.'),
  lastCable: T('One left. I would not be underneath.'),
  down: M('Station is in the sea. Good. Tidy.'),
  hurt: B('We are taking water. Only the ordinary amount. For now.'),
  bad: B('That is more than the ordinary amount!'),
  youDown: M('Spare jet is on its way. Ten seconds.'),
  finchDown: F('I am fine! I am in a boat! It is a very small boat!'),
  lights: T('Look at that. Look at that. Every window.'),
  supper: B('Kettle is on. All of Halla says come and get it.'),
};
export const TITLES: Record<StageName, string> = { swell: 'BLACK WATER', floes: 'THE ICE ROAD', sisters: 'THE SISTERS', door: 'SHUT THE DOOR', kite: 'THE KITE', harbour: 'HALLA' };
/** The six rows of the briefing. */
export const BRIEF: [string, string][] = [
  ['Black water', 'Through the waterspouts to the supply ship'],
  ['The ice road', 'Shoot the mines. They will crack the bergs'],
  ['The Sisters', 'One takes the light, one breaks the lamps'],
  ['Shut the door', 'Ship first. Then drop the arch on the boats'],
  ['The Kite', 'Cut four cables and the station falls'],
  ['Halla', 'Clear the harbour and bring the light home'],
];
