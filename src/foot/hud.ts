import { type PerspectiveCamera, Vector3 } from 'three';
import type { Soldier } from '@/contracts';
import { AMBER, at, bar, CREAM, h, INK, MINT, mono, PLATE, RED, SHADOW, title } from '@/ui/kit';
/** Something to do right here. `part` fills while the button is held. */
export interface Prompt { text: string; at: Vector3; part: number; hold: boolean }
export interface HudIn { s: Soldier; /** Radians. */ spread: number; zoom: number; gun: boolean; prompt: Prompt | null; key: string; yaw: number; mate: Soldier | null }
/** Health, rounds, crosshair, hit marks and prompts, from design/screens/Raid3 to Raid5. */
export function createFootHud() {
  const root = at({ inset: 0, pointerEvents: 'none', overflow: 'hidden', color: CREAM });
  root.dataset.foot = '';
  const life = bar(1, MINT), fill = life.firstChild as HTMLElement;
  const health = at({ left: 32, bottom: 28, padding: '14px 18px', background: PLATE, display: 'flex', flexDirection: 'column', gap: 6 }, mono('HEALTH', 24), life);
  const n = mono('30', 64, { lineHeight: 0.9 }), rest = mono('/ 120', 28), name = mono('', 24), nades = mono('', 24), bang = mono('', 24);
  const ammo = at({ left: 292, bottom: 28, height: 76, boxSizing: 'border-box', padding: '10px 18px', background: PLATE, display: 'flex', alignItems: 'baseline', gap: 8 }, n, rest);
  const extra = at({ left: 292, bottom: 112, display: 'flex', gap: 22, alignItems: 'center', textShadow: SHADOW }, name, nades, bang);
  const cross = at({ left: 720, top: 405 }), arms = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => ({ x, y, el: at({ width: x ? 12 : 3, height: x ? 3 : 12, marginLeft: x ? -6 : -1.5, marginTop: x ? -1.5 : -6, background: CREAM, outline: `2px solid ${INK}` }) })), dot = at({ width: 5, height: 5, marginLeft: -2.5, marginTop: -2.5, background: MINT, outline: `2px solid ${INK}` });
  const mark = at({ left: 0, top: 0 }, ...[45, 135, 225, 315].map((a) => at({ width: 14, height: 4, left: -7, top: -2, background: CREAM, outline: `2px solid ${INK}`, transform: `rotate(${a}deg) translateX(20px)` })));
  cross.append(...arms.map((a) => a.el), dot, mark);
  const from = Array.from({ length: 4 }, () => at({ left: 720, top: 405, width: 0, height: 0, opacity: 0 }, at({ left: -60, top: -196, width: 120, height: 14, background: RED, outline: `3px solid ${INK}`, clipPath: 'polygon(0 100%, 50% 0, 100% 100%, 82% 100%, 50% 40%, 18% 100%)' })));
  const edge = at({ inset: 0, boxShadow: `inset 0 0 0 14px ${RED}`, opacity: 0 });
  const askText = h('span'), askBar = at({ left: 0, bottom: 0, height: 6, width: 0, background: INK }), ask = at({ padding: '6px 16px', background: AMBER, color: INK, fontFamily: "'Jersey 10','Trebuchet MS',sans-serif", fontSize: 32, lineHeight: 1.1, whiteSpace: 'nowrap', transform: 'translate(-50%,-50%)', display: 'none' }, askText, askBar);
  const flag = at({ padding: '4px 12px', background: INK, color: RED, fontSize: 28, lineHeight: 1, whiteSpace: 'nowrap', transform: 'translate(-50%,-50%)', display: 'none' });
  const big = title('', 64, { position: 'absolute', left: 0, width: 1440, top: 250, textAlign: 'center', textShadow: SHADOW }), small = mono('', 30, { position: 'absolute', left: 0, width: 1440, top: 322, textAlign: 'center', textShadow: SHADOW });
  const tip = mono('', 28, { position: 'absolute', left: 0, width: 1440, top: 470, textAlign: 'center', textShadow: SHADOW });
  root.append(edge, cross, ...from, health, extra, ammo, flag, ask, big, small, tip);
  const hits: { yaw: number; t: number }[] = [], v = new Vector3(), set = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };
  let marked = 0, killed = false, red = 0, told = 0;
  /** Pin a box to a place in the world, kept inside the picture. */
  const pin = (el: HTMLElement, p: Vector3, cam: PerspectiveCamera) => {
    v.copy(p).project(cam); const back = v.z > 1, k = Math.min(innerWidth / 1440, innerHeight / 810) || 1;
    const x = 720 + (v.x * innerWidth) / 2 / k, y = 405 - (v.y * innerHeight) / 2 / k;
    el.style.left = `${Math.max(140, Math.min(1300, back ? 1440 - x : x))}px`; el.style.top = `${back ? 560 : Math.max(200, Math.min(600, y))}px`;
  };
  return {
    root,
    mark(head: boolean, down = false) { marked = down ? 0.32 : 0.16; killed = down; for (const e of mark.children) (e as HTMLElement).style.background = down ? RED : head ? AMBER : CREAM; },
    hurt(yaw: number, dmg: number) { hits.unshift({ yaw, t: 1.1 }); hits.length = Math.min(4, hits.length); red = Math.min(1, red + 0.25 + dmg / 60); },
    note(text: string) { set(tip, text); told = 1.6; },
    frame(dt: number, cam: PerspectiveCamera, i: HudIn) {
      const { s } = i, up = s.alive, touch = document.documentElement.dataset.input === 'touch';
      // On a phone the bottom corners belong to the thumbs.
      Object.assign(health.style, touch ? { top: '134px', bottom: '', left: '40px' } : { top: '', bottom: '28px', left: '32px' }); extra.style.display = ammo.style.display = touch ? 'none' : 'flex';
      fill.style.width = `${Math.max(0, s.health)}%`; fill.style.background = s.health < 35 ? RED : MINT;
      set(n, String(s.ammo)); n.style.color = i.gun && s.ammo <= 6 ? RED : CREAM;
      set(rest, i.gun ? `/ ${s.spare}` : s.weapon === 'grenade' ? 'GRENADES' : 'CHARGE');
      set(name, s.reload > 0 ? 'RELOADING' : s.weapon.toUpperCase()); name.style.color = AMBER; set(nades, `GRENADES ${s.grenades}`); set(bang, `CHARGE ${s.charges}`);
      const gap = 6 + (Math.tan(i.spread) / Math.tan((cam.fov * Math.PI) / 360)) * 405, aim = i.zoom > 0.6;
      for (const a of arms) { a.el.style.transform = `translate(${a.x * gap}px,${a.y * gap}px)`; a.el.style.display = up && !aim && i.gun ? '' : 'none'; }
      dot.style.display = up && (aim || !i.gun) ? '' : 'none';
      marked = Math.max(0, marked - dt); mark.style.display = marked ? '' : 'none'; mark.style.transform = `scale(${1 + marked * (killed ? 2.2 : 1.5)})`;
      from.forEach((el, k) => { const x = hits[k]; if (!x || (x.t -= dt) <= 0) { el.style.opacity = '0'; return; } el.style.opacity = String(Math.min(1, x.t * 2)); el.style.transform = `rotate(${-(x.yaw - i.yaw)}rad)`; });
      red = Math.max(0, red - dt * 1.4); edge.style.opacity = String(Math.max(red * 0.7, up && s.health < 35 ? 0.35 : 0));
      ask.style.display = i.prompt && up ? '' : 'none';
      if (i.prompt) { set(askText, `${i.key ? `${i.prompt.hold ? 'Hold ' : ''}${i.key}  ` : ''}${i.prompt.text}`); askBar.style.width = `${i.prompt.part * 100}%`; pin(ask, i.prompt.at, cam); }
      flag.style.display = i.mate && !i.prompt && up ? '' : 'none';
      if (i.mate) { set(flag, `PARTNER DOWN ${Math.ceil(Math.max(0, 20 - i.mate.down))}`); pin(flag, v.copy(i.mate.pos).setY(i.mate.pos.y + 1).clone(), cam); }
      const left = Math.ceil(20 - s.down);
      set(big, up ? '' : left > 0 ? `DOWN ${left}` : 'OUT'); set(small, up || left <= 0 ? '' : 'Your partner can pick you up');
      told -= dt; if (told <= 0) set(tip, '');
    },
  };
}
