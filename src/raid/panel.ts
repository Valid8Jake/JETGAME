/** The raid's own words on the picture, laid out from design/screens/Raid1 to Raid6. Health and ammo belong to src/foot. */
import { Vector3, type PerspectiveCamera } from 'three';
import { AMBER, at, CREAM, css, h, INK, MINT, mono, RED, SHADOW, title } from '@/ui/kit';

export interface Tag { pos: Vector3; text: string; colour?: string }
export interface PanelModel { goal: string; steps?: string; clock?: string; clockSub?: string; late?: boolean; /** Radio line, and whether it sits above the read-outs you have on foot. */ say?: string; high?: boolean; big?: string; bigSub?: string; bigColour?: string; prompt?: string; mate?: { name: string; value: string; bad: boolean } | null; tags: Tag[] }
const v = new Vector3();
export function createPanel() {
  const root = at({ inset: 0, pointerEvents: 'none', overflow: 'hidden' });
  root.dataset.raid = '';
  const goal = at({ left: 32, top: 28, padding: '8px 16px', background: INK, color: AMBER, fontSize: 30, lineHeight: 1, whiteSpace: 'nowrap' });
  const steps = mono('', 26, { position: 'absolute', left: 34, top: 84, textShadow: SHADOW, whiteSpace: 'pre' });
  const clock = title('', 84, { position: 'absolute', left: 0, top: 28, width: 1440, textAlign: 'center', textShadow: `5px 5px 0 ${INK}` });
  const clockSub = mono('', 28, { position: 'absolute', left: 0, top: 112, width: 1440, textAlign: 'center', textShadow: SHADOW });
  const big = title('', 72, { position: 'absolute', left: 0, top: 210, width: 1440, textAlign: 'center', textShadow: `5px 5px 0 ${INK}` });
  const bigSub = mono('', 32, { position: 'absolute', left: 0, top: 290, width: 1440, textAlign: 'center', textShadow: SHADOW });
  const label = { padding: '6px 16px', background: AMBER, color: INK, fontFamily: "'Jersey 10','Trebuchet MS',sans-serif", fontSize: 32, lineHeight: 1.1, whiteSpace: 'nowrap' };
  const prompt = at({ left: 720, top: 520, transform: 'translateX(-50%)', ...label });
  const mate = at({ right: 32, top: 28, padding: '8px 16px', background: INK, fontSize: 28, lineHeight: 1, whiteSpace: 'nowrap' });
  const tags = at({ left: 0, top: 0 }), pool: HTMLElement[] = [];
  const say = mono('', 28, { position: 'absolute', left: '50%', transform: 'translateX(-50%)', padding: '4px 14px', background: INK, whiteSpace: 'nowrap' });
  root.append(tags, goal, steps, clock, clockSub, big, bigSub, prompt, mate, say);
  const set = (el: HTMLElement, text: string | undefined, colour?: string) => { const t = text ?? ''; if (el.textContent !== t) el.textContent = t; const show = t ? '' : 'none'; if (el.style.display !== show) el.style.display = show; if (colour && el.dataset.c !== colour) { el.dataset.c = colour; el.style.color = colour; } };
  return {
    root,
    draw(m: PanelModel, cam: PerspectiveCamera) {
      // On a phone the top row and the bottom corners belong to the touch buttons.
      const touch = document.documentElement.dataset.input === 'touch';
      css(goal, { left: touch ? 40 : 32, top: touch ? 214 : 28 }); css(steps, { left: touch ? 42 : 34, top: touch ? 268 : 84 }); css(mate, { right: touch ? 48 : 32, top: touch ? 134 : 28 });
      css(say, touch ? { left: 344, transform: '', maxWidth: 420, whiteSpace: 'normal', boxSizing: 'border-box' } : { left: '50%', transform: 'translateX(-50%)', maxWidth: '', whiteSpace: 'nowrap' });
      set(goal, m.goal); set(steps, m.steps); set(clock, m.clock, m.late ? RED : CREAM); set(clockSub, m.clockSub); set(big, m.big, m.bigColour ?? AMBER); set(bigSub, m.bigSub); set(prompt, m.prompt);
      set(say, m.say); css(say, { bottom: touch ? 24 : m.high ? 150 : 36 });
      set(mate, m.mate ? `${m.mate.name}  ${m.mate.value}` : '', m.mate?.bad ? RED : MINT);
      m.tags.forEach((t, i) => {
        let el = pool[i];
        if (!el) { el = pool[i] = h('div', { position: 'absolute', ...label }); tags.append(el); }
        v.copy(t.pos).project(cam);
        const behind = v.z > 1;
        // Off the picture, it waits at the nearest edge.
        let x = v.x, y = v.y;
        if (behind) { x = x > 0 ? -1 : 1; y = -0.2; }
        x = Math.max(-0.86, Math.min(0.86, x)); y = Math.max(-0.55, Math.min(0.72, y));
        set(el, t.text); css(el, { left: Math.round(touch && y < -0.1 ? Math.max(460, Math.min(840, 720 + x * 720)) : 720 + x * 720), top: Math.round(405 - y * 405), transform: 'translate(-50%,-100%)', background: t.colour ?? AMBER });
      });
      for (let i = m.tags.length; i < pool.length; i++) set(pool[i], '');
    },
    dispose() { root.remove(); },
  };
}
