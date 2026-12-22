import type { Action, App, Game, ModeDef } from '@/contracts';
/** Set by main.ts. */
const app = () => (window as unknown as { app?: App }).app;
/** Free flight: the smallest complete mode. Copy it to start a new one. Fly with ?fly=islands. */
const def: ModeDef = {
  id: 'free',
  level: (s) => ({ map: s.map, seed: s.seed }),
  create(setup) {
    let g: Game;
    const key = (a: Action) => app()?.input.prompt(a).toUpperCase() ?? '';
    const keys = () => ([['go', 'GO'], ['brake', 'BRAKE'], ['boost', 'BOOST'], ['view', 'VIEW'], ['pause', 'PAUSE']] as [Action, string][]).map(([a, t]) => `${key(a)} ${t}`).join('   ');
    let dead = 0;
    return {
      start(game) {
        g = game;
        for (const p of setup.players) {
          g.addJet({ id: p.id, team: p.team, loadout: p.loadout, bot: p.bot });
          const s = g.world.spawn(p.team, 0);
          g.respawn(p.id, s.pos, s.quat, 210);
        }
      },
      tick() {
        const me = g.me;
        if (!me.alive && (dead += 1 / 60) > 2) { dead = 0; const s = g.world.spawn(me.team, 0); g.respawn(me.id, s.pos, s.quat, 210); }
      },
      stop() {},
      hud: () => ({ markers: [], sub: 'FREE FLIGHT', hint: g.time < 14 && app()?.input.active !== 'touch' ? keys() : '' }),
    };
  },
};
export default def;
