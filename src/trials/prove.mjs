// Flies every trial with the test pilot, then saves its best runs (runs/*.json) and the medal times (medals.json).
//   node src/trials/prove.mjs            all levels, 24 tries each, 500 for the last two
//   node src/trials/prove.mjs 9,17       only these, saved as well
//   node src/trials/prove.mjs 9,17 6     only these, 6 tries, and nothing is saved
import { fork } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
if (process.send) {
  const { createServer } = await import('vite');
  const s = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const { prove } = await s.ssrLoadModule('/src/trials/prove.ts');
  process.on('message', (j) => { if (!j) { void s.close().then(() => process.exit(0)); return; } const t = Date.now(); let r = null, error; try { r = prove(j.n, j.leg, j.tries); } catch (e) { error = String(e.stack ?? e); } process.send({ ...j, r, error, ms: Date.now() - t }); });
  process.send('ready');
} else {
  const [only, tries] = process.argv.slice(2), wanted = only ? only.split(',').map(Number) : Array.from({ length: 20 }, (_, i) => i + 1);
  // The slowest first, so the workers finish together.
  const jobs = wanted.flatMap((n) => (n === 20 ? [0, 1, 2] : [0]).map((leg) => ({ n, leg, tries: Number(tries) || (n >= 19 ? 500 : 24) }))).sort((a, b) => b.tries - a.tries || b.n - a.n), done = [];
  await Promise.all(Array.from({ length: Math.min(jobs.length, cpus().length) }, () => new Promise((end) => {
    const w = fork(fileURLToPath(import.meta.url), { stdio: 'inherit' });
    w.on('exit', end);
    w.on('message', (m) => {
      if (m !== 'ready') {
        done.push(m);
        console.log(`${m.n}${m.n === 20 ? `.${m.leg}` : ''}`.padEnd(5), m.r ? `${m.r.time.toFixed(2)} s, ${m.r.good} of ${m.r.runs} runs finished` : `NOT PROVEN ${m.error ?? ''}`, `(${(m.ms / 1000).toFixed(1)} s)`, m.r ? JSON.stringify(m.r.why) : '');
      }
      w.send(jobs.shift() ?? null);
    });
  })));
  if (done.some((d) => !d.r)) process.exitCode = 1;
  if (!tries) {
    const design = JSON.parse(readFileSync(`${here}levels.json`, 'utf8')), medals = {}, file = (id) => `${here}runs/${id}.json`;
    mkdirSync(`${here}runs`, { recursive: true });
    for (const d of design) {
      const legs = done.filter((x) => x.n === d.level).sort((a, b) => a.leg - b.leg);
      // A level that was not proven keeps its last good run.
      if (legs.length && legs.every((x) => x.r)) writeFileSync(file(d.id), JSON.stringify(legs.map((x) => ({ time: Number(x.r.time.toFixed(3)), gates: x.r.gates.map((t) => Number(t.toFixed(2))), ghost: x.r.ghost }))));
      if (existsSync(file(d.id))) medals[d.id] = Number(JSON.parse(readFileSync(file(d.id), 'utf8')).reduce((s, x) => s + x.time, 0).toFixed(3));
    }
    writeFileSync(`${here}medals.json`, `${JSON.stringify(medals, null, 1)}\n`);
    console.log('saved runs/ and medals.json');
  }
}
