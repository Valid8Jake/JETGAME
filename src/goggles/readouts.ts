import type { Game } from '@/contracts';
import { WEAPONS } from '@/combat/weapons';
import { fmtFt, toKt } from '@/core/units';
import { at, CREAM, INK, MINT } from '@/ui/kit';
/** The four big read-outs from the design's Goggles screen, over the cockpit. */
export function createReadouts(stage: HTMLElement) {
  const box = (s: Parameters<typeof at>[0]) => at({ padding: '4px 14px', background: INK, fontSize: 54, lineHeight: 1, whiteSpace: 'nowrap', ...s });
  const kt = box({ left: 40, top: 11, color: MINT }), ft = box({ right: 40, top: 11, color: MINT }), arm = box({ left: 40, top: 724, color: CREAM }), hull = box({ right: 40, top: 724, color: CREAM });
  // data-panel puts it in the same middle 80% as the HUD.
  const root = at({ inset: 0, pointerEvents: 'none', display: 'none' }, kt, ft, arm, hull);
  root.dataset.panel = ''; root.dataset.readouts = '';
  stage.prepend(root);
  const set = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };
  return {
    show(g: Game | null) {
      const on = !!g?.me?.alive && stage.dataset.view === 'cockpit', want = on ? '' : 'none';
      if (root.style.display !== want) root.style.display = want;
      if (!on) return;
      const me = g!.me;
      set(kt, `${toKt(me.speed)} KT`); set(ft, `${fmtFt(me.pos.y - (g!.world.water ?? 0))} FT`);
      set(arm, `${WEAPONS[me.loadout.stations[me.station]].name.toUpperCase()} ${me.ammo[me.station]}`); set(hull, `HULL ${Math.ceil(Math.max(0, me.hull))}`);
    },
  };
}
