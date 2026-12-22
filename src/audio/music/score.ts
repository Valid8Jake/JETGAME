/**
 * The score of Low Level. Written for this game: D minor, 112 beats a minute, sixteen steps to a bar.
 * Notes are semitones from the D above middle C. `[step, note, length in steps]`.
 */
export const BPM = 112, STEP = 60 / BPM / 4, BAR = 16;
export type Note = [number, number, number];
export type Mood = 'menu' | 'cruise' | 'race' | 'fight' | 'hold' | 'home' | 'none';
export type Chord = { root: number; notes: number[] };
const c = (root: number, ...notes: number[]): Chord => ({ root, notes });
const Dm = c(0, -5, 0, 3, 7), Dm9 = c(0, 3, 7, 10, 14), Bb = c(-4, -4, 0, 3, 7), C = c(-2, -2, 2, 5, 10), Am = c(-5, -5, -2, 2, 5), F = c(3, -2, 3, 7, 10), Gm = c(5, -4, 0, 5, 8), Asus = c(-5, -5, 0, 2, 7);

/** Sixteen bars. Cruise, race, menu and home all share this road, so moving between them never clashes. */
export const ROAD: Chord[] = [Dm9, Dm9, Bb, C, Dm9, Dm9, Bb, Am, F, C, Gm, Bb, F, C, Bb, Asus];
/** The tune: it leans on the fifth, falls away, then climbs a little higher each time it returns. */
export const TUNE: Note[][] = [
  [[0, 7, 6], [6, 5, 2], [8, 3, 7]], [[4, 0, 4], [8, 3, 4], [12, 5, 4]], [[0, 7, 10], [10, 10, 6]], [[0, 5, 12]],
  [[0, 7, 6], [6, 5, 2], [8, 3, 4], [12, 0, 4]], [[0, -2, 8], [8, 0, 8]], [[0, 3, 6], [6, 5, 6], [12, 7, 4]], [[0, 5, 10]],
  [[0, 12, 6], [6, 10, 2], [8, 7, 8]], [[4, 5, 4], [8, 10, 8]], [[0, 8, 6], [6, 7, 2], [8, 5, 7]], [[0, 3, 8], [8, 5, 4], [12, 7, 4]],
  [[0, 12, 12], [12, 14, 4]], [[0, 17, 10], [10, 14, 6]], [[0, 12, 14]], [[0, 7, 4], [8, 2, 6]],
];
/** Order the arpeggio walks the chord in: eight notes, uneven on purpose. */
export const WALK = [0, 2, 1, 3, 2, 4, 1, 2];

export const BATTLE: Chord[] = [Dm, Dm, Bb, C, Dm, Dm, Gm, Asus, F, C, Gm, Bb, F, C, Bb, Asus];
/** The fight's engine: a bar of low sixteenths, from the chord's root. null is a gap. */
export const DRIVE: (number | null)[] = [0, null, 0, 0, null, 0, 3, null, 0, 0, null, 0, 5, 3, 0, -2];
export const DRIVE2: (number | null)[] = [0, 0, null, 0, 7, null, 0, 0, null, 0, 5, null, 3, null, 0, 0];
/** The call that rides over it, low brass, every other time round. */
export const CALL: Note[][] = [
  [[0, 0, 3], [3, 3, 3], [6, 5, 2], [8, 7, 8]], [[0, 10, 4], [4, 7, 4], [8, 5, 6], [14, 3, 2]], [[0, 7, 3], [3, 8, 3], [6, 7, 2], [8, 3, 8]], [[0, 5, 6], [8, 2, 4], [12, 5, 4]],
  [[0, 0, 3], [3, 3, 3], [6, 5, 2], [8, 7, 8]], [[0, 12, 6], [6, 10, 6], [12, 7, 4]], [[0, 8, 6], [6, 7, 2], [8, 5, 8]], [[0, 7, 6], [8, 2, 8]],
  [[0, 7, 6], [6, 10, 2], [8, 12, 8]], [[0, 10, 6], [8, 5, 8]], [[0, 8, 3], [3, 7, 3], [6, 5, 2], [8, 0, 8]], [[0, 3, 8], [8, 7, 8]],
  [[0, 12, 6], [6, 15, 2], [8, 12, 8]], [[0, 14, 6], [6, 10, 2], [8, 5, 8]], [[0, 12, 12]], [[0, 7, 4], [4, 5, 4], [8, 2, 8]],
];
export const STABS: number[][] = [[0, 6], [3, 11], [0, 6, 12], [3, 6, 11]];
/** Drum bars: x hit, o softer, . nothing. */
export const DRUMS: Record<string, Record<string, string>> = {
  cruise: { kick: 'x.....x...x.....', snare: '....x.......x..o', hat: 'x.o.x.o.x.o.x.o.', shaker: 'oooooooooooooooo' },
  race: { kick: 'x...x...x...x.o.', snare: '....x.......x...', hat: '..x...x...x...x.', shaker: 'oxooxoooxoooxooo' },
  fight: { kick: 'x..x..x...x..x..', snare: '....x..o.o..x...', hat: 'x.xxx.xxx.xxx.xx', open: '..........o.....' },
  fightB: { kick: 'x..x..x.x.x..x.x', snare: '....x..o.o..x.oo', hat: 'xxxxxxxxxxxxxxxx', tom: '...........o..xx' },
  home: { kick: 'x.........x.....', rim: '....x.......x...', hat: '..o...o...o...o.' },
  menu: { kick: 'o.........o.....', rim: '............o...', hat: '..o...o...o...o.' },
  hold: { kick: 'x..o............', rim: '........o.......' },
};
