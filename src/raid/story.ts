/** Every word spoken in Saltpan Nine. Our own story, place and people. One breath each, shown on screen. */
export type StageName = 'ride' | 'land' | 'yard' | 'breach' | 'office' | 'papers' | 'jets';
export type Who = 'MARLOW' | 'WREN' | 'FINCH' | 'HARROW';
export interface Line { who: Who; text: string }
const M = (text: string): Line => ({ who: 'MARLOW', text }), W = (text: string): Line => ({ who: 'WREN', text }), F = (text: string): Line => ({ who: 'FINCH', text }), H = (text: string): Line => ({ who: 'HARROW', text });

/**
 * The private army that took Kessa Dam was paid by somebody. Its paymaster, Corvin Harrow, runs the money out of a salt works
 * that has not shipped salt in thirty years. His account book names everyone who paid for the jammer. Two helicopters,
 * two people, one book. Wren flies the second one and only speaks when flying with a lone player.
 */
export const OPENING: Record<StageName, Line[]> = {
  ride: [M('Saltpan Nine has not sold any salt in thirty years.'), M('But the lights are on, and Harrow pays his army from there.'), W('Two of us, one book. I have packed light.')],
  land: [M('That is the place. Put it down in the yard.'), W('I will take the other pad. Mind the washing line.')],
  yard: [W('Boots down. Front door is the red awning.'), M('Towers can see the whole yard. Stay near the crates.')],
  breach: [W('I am on the right. You open it, I go in.')],
  office: [M('Harrow keeps his office at the back.'), W('Check the side rooms. I count better than they hide.')],
  papers: [W('Harrow is down. The book will be on the desk.')],
  jets: [M('You have the book? Good. Finch is one minute out.'), F('Hello! I am bringing the roof down. Please do not be under it.'), W('Back to the helicopters. Running would be sensible.')],
};
export const SAY = {
  alarm: W('Well. They know we are here.'),
  tower: W('Tower down. That one had the good view.'),
  harrow: H('You flew all this way to read my sums?'),
  halfway: M('Thirty seconds. Move.'),
  close: F('Ten seconds! I can see you! Why can I still see you?'),
  bombs: F('Roof is gone! That was the correct roof, yes?'),
  second: M('Finch is coming round for the yard. Do not be in it.'),
  aboard: W('I am in. Rotor is up. Any time you like.'),
  clear: M('Both birds clear. Read me that first page.'),
  won: W('First page says Harrow paid himself most of it.'),
  meDown: W('Stay there. I am coming to get you.'),
  wrenDown: W('I have been hit. It is very annoying. Help me up?'),
  back: M('Get up. The spare kit is at the helicopter.'),
  heliDown: M('Spare helicopter is on its way to you.'),
};
/** Top left, from the design. */
export const GOALS: Record<StageName, string> = { ride: 'FLY IN LOW', land: 'LAND AND JUMP OUT', yard: 'REACH THE FRONT DOOR', breach: 'BREACH TOGETHER', office: 'TAKE OUT THE TARGET', papers: 'TAKE THE BOOK', jets: 'GET OUT' };
export const BRIEF: [string, string][] = [
  ['Fly in low', 'Through the valley and over the wall'],
  ['Land and jump out', 'Either pad. The camera drops into your head'],
  ['The yard', 'Eight guards, three towers. Use the crates'],
  ['Kick the door', 'One each side. One opens it, one goes in'],
  ['The office', 'Harrow shoots back. Take the book off the desk'],
  ['Get out', 'The jets are coming. One minute to be gone'],
];
const readTime = (l: Line) => 1.6 + l.text.length * 0.05;
/** One voice at a time. New stages drop what nobody has heard yet. */
export class Radio {
  now: Line | null = null;
  private left = 0; private gap = 0; private queue: Line[] = [];
  constructor(private wren: () => boolean, private heard: () => void = () => {}) {}
  say(...l: Line[]) { for (const x of l) if (x.who !== 'WREN' || this.wren()) this.queue.push(x); }
  cut(...l: Line[]) { this.queue.length = 0; this.left = Math.min(this.left, 0.6); this.say(...l); }
  tick(dt: number) {
    if (this.now && (this.left -= dt) <= 0) { this.now = null; this.gap = 0.35; }
    if (!this.now && (this.gap -= dt) <= 0) { const l = this.queue.shift(); if (l) { this.now = l; this.left = readTime(l); this.heard(); } }
  }
}
