/** Never more than three flashes in any second, whoever asks. The kill counts as two: white, then flipped. */
export function createFlashLimit(clock: () => number) {
  let seen: { t: number; n: number }[] = [], last = -9;
  return {
    /** Kills may use all three. Everything else leaves room for one, so a kill is rarely refused. */
    ask(n: 1 | 2): boolean {
      const t = clock();
      seen = seen.filter((s) => t - s.t < 1);
      // Repeats within a few frames are the same flash still going.
      if (n === 1 && t - last < 0.07) { last = t; return true; }
      if (seen.reduce((a, s) => a + s.n, 0) + n > (n === 2 ? 3 : 2)) return false;
      seen.push({ t, n }); last = t;
      return true;
    },
  };
}
