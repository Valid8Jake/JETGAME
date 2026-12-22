/** The one line a player sees when the other side is late, gone or back. */
import { at, CREAM, INK, MINT, RED } from '@/ui/kit';
import type { NetSession } from './session';

export function watch(s: NetSession, stage: HTMLElement): void {
  let box: HTMLElement | null = null, was = '', told = '', until = 0, back = 0, timer = 0;
  const text = (): [string, string] | null => {
    const b = s.bridge, name = s.mate?.callsign ?? 'Your friend', t = performance.now();
    if (s.trouble && s.trouble !== told) { told = s.trouble; until = t + 12000; setTimeout(show, 12100); }
    if (!s.trouble) told = '';
    if (t < until && told) return [told, RED];
    if (!b) return null;
    if (s.state === 'lost') {
      was = 'lost';
      const left = Math.max(0, Math.ceil((s.until - t) / 1000));
      return [s.role === 'host' ? `${name} dropped out. ${left} s to come back` : `Connection lost. Trying again, ${left} s`, RED];
    }
    if (b.alone) { if (was !== 'alone') { was = 'alone'; back = t + 5000; } return t < back ? ['Your friend has gone. A bot has their jet', RED] : null; }
    if (!b.together) return [`Waiting for ${name}`, CREAM];
    if (was) { if (was === 'lost') { was = 'back'; back = t + 2500; } if (t < back) return [`${name} is back`, MINT]; was = ''; }
    return null;
  };
  const show = () => {
    const v = text();
    if (!v) { box?.remove(); box = null; return; }
    if (!box) {
      box = at({ left: 0, width: 1440, top: 150, display: 'flex', justifyContent: 'center', pointerEvents: 'none', zIndex: 5 }, at({ position: 'static', padding: '6px 18px', background: INK, fontSize: 30, lineHeight: 1 }));
      box.setAttribute('role', 'status');
      stage.append(box);
    }
    const line = box.firstElementChild as HTMLElement;
    if (line.textContent !== v[0]) line.textContent = v[0];
    line.style.color = v[1];
  };
  s.onChange(() => {
    if (s.bridge && !timer) timer = window.setInterval(show, 200);
    else if (!s.bridge && timer) { clearInterval(timer); timer = 0; was = ''; }
    show();
  });
}
