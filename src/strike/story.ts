/** Every word spoken in Kessa Dam. Our own story and people. One breath each, shown on screen. */
export type StageName = 'launch' | 'coast' | 'river' | 'dam' | 'break' | 'weather' | 'home';
export const STAGES: StageName[] = ['launch', 'coast', 'river', 'dam', 'break', 'weather', 'home'];
export type Who = 'MARLOW' | 'FINCH' | 'TERN' | 'BREE';
export interface Line { who: Who; text: string }
const M = (text: string): Line => ({ who: 'MARLOW', text }), F = (text: string): Line => ({ who: 'FINCH', text }), T = (text: string): Line => ({ who: 'TERN', text });

/** Said in order as the stage begins. Finch only speaks when he is flying with you. */
export const OPENING: Record<StageName, Line[]> = {
  launch: [M('Two jets, one storm. Be back before it is.')],
  coast: [T('Northwind jets, this is Tern, harbour master at Orrin.'), T('Forty boats out here, all blind. Follow my lamp to the river.'), F('Forty boats. Fine. I always talk this much, by the way.')],
  river: [T('They froze four gun barges into my river.'), T('The dishes on the rims aim them. No dish, no gun.'), F('So we break the plates. I am very good at breaking plates.')],
  dam: [M('The jammer runs off those turbines. Drown them.'), T('Break both ends and the lake comes down gently.'), T('Break the gates in the middle and it all comes at once.')],
  break: [M('Turbines are under. Jammer dead, guns dead. Get out.'), T('Here comes the ice! Down the river, and climb as it rises!'), F('It is right behind us. It is RIGHT behind us.')],
  weather: [M('Two jets hunting you in that cloud. Radar is useless.'), T('They cannot see you either. Heat and guns.'), F('I have flown in milk. This is worse than milk.')],
  home: [T('The boats have lit their lamps for you. Follow them round.'), M('Deck is clear. Slow down, line up, catch a wire.')],
};
export const SAY = {
  arch: T('Ice arch ahead. It has stood two hundred winters. Mind it.'),
  dish: T('That dish is down. Its gun has gone blind.'),
  end: T('One end is open. The lake is coming down slowly.'),
  gun: F('It took the gun with it! Did you plan that? Say you did.'),
  middle: T('That was the middle. That was ALL of it. Go!'),
  gentle: T('Both ends. She is coming down like a lamb. Mostly.'),
  pierGone: T('There goes my pier. It was a bad pier.'),
  pierSafe: T('The pier is still there. I could kiss you both.'),
  round: T('The bowl is wide enough to turn in. Come round again.'),
  finchBombs: F('I will take an end. Nobody make me laugh.'),
  oneDown: M('One gone. The other is still in there.'),
  bothDown: F('Both down! Did you see that? Nobody saw that.'),
  lost: T('They have lost you in the snow and gone home.'),
  missed: M('Missed them all. Go round. The deck is not leaving.'),
  trapped: M('That will do. I have seen worse. This morning.'),
  supper: T('Forty boats coming in. Orrin owes you supper.'),
  youDown: M('Spare jet is on its way. Ten seconds.'),
  finchDown: F('I am fine! I am in a tree, but I am fine!'),
  late: M('Storm is a minute off. Wrap it up.'),
};
export const TITLES: Record<StageName, string> = { launch: 'LAUNCH', coast: 'COAST', river: 'FROZEN RIVER', dam: 'KESSA DAM', break: 'RUN', weather: 'SNOW CLOUD', home: 'HOME' };
/** The six rows of the briefing. */
export const BRIEF: [string, string][] = [
  ['Launch', 'Off the Northwind, low past the lost boats'],
  ['Frozen river', 'Rim dishes aim the gun barges. Break them'],
  ['Kessa Dam', 'Break the wall, let the lake drown the hall'],
  ['Run', 'Middle first: fast ice. Both ends: slower'],
  ['Snow cloud', 'Two hunters, no radar. Heat and guns only'],
  ['Home', 'Follow the boat lamps round and catch a wire'],
];
/** Seconds a line stays up: long enough to read twice. */
export const readTime = (l: Line) => 1.6 + l.text.length * 0.05;

/** One voice at a time. Lines wait their turn, and old ones are dropped when the stage moves on. */
export class Radio {
  now: Line | null = null;
  private left = 0;
  private gap = 0;
  private queue: Line[] = [];
  constructor(private finch: boolean, private heard: () => void = () => {}) {}
  say(...lines: Line[]) { for (const l of lines) if (this.finch || l.who !== 'FINCH') this.queue.push(l); }
  /** Say this before anything still waiting. */
  cut(...lines: Line[]) { this.queue.length = 0; this.left = Math.min(this.left, 0.6); this.say(...lines); }
  tick(dt: number) {
    if (this.now && (this.left -= dt) <= 0) { this.now = null; this.gap = 0.35; }
    if (!this.now && (this.gap -= dt) <= 0) {
      const l = this.queue.shift();
      if (l) { this.now = l; this.left = readTime(l); this.heard(); }
    }
  }
}
