import type { Binding, DeviceId } from '@/contracts';
import { allPads, kindOf, readPad } from './pads';
const HOLD_MS = 600;
/**
 * Waits for one key, button or stick push on a device, for the binding screens.
 * Left clicks on buttons stay ordinary clicks, so cancelling and the other controls still work; a left click anywhere else counts.
 * Escape comes back as a binding on mouse and keys (the screen decides if it means cancel), and cancels on a controller.
 */
export function listenFor(device: DeviceId, signal: AbortSignal, hush: (on: boolean) => void): Promise<Binding> {
  return new Promise((ok, no) => {
    if (signal.aborted) { no(new DOMException('Cancelled', 'AbortError')); return; }
    const off: (() => void)[] = [];
    let raf = 0;
    const end = () => { off.forEach((f) => f()); cancelAnimationFrame(raf); signal.removeEventListener('abort', stop); hush(false); };
    const stop = () => { end(); no(new DOMException('Cancelled', 'AbortError')); };
    const got = (b: Binding) => { end(); ok(b); };
    const on = <K extends keyof WindowEventMap>(k: K, f: (e: WindowEventMap[K]) => void) => { const o = { capture: true, passive: false }; addEventListener(k, f, o); off.push(() => removeEventListener(k, f, o)); };
    signal.addEventListener('abort', stop);
    hush(true);
    const eat = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (device === 'mouse') {
      on('keydown', (e) => { eat(e); if (!e.repeat) got({ code: e.code }); });
      on('mousedown', (e) => { if (e.button === 0 && (e.target as Element)?.closest?.('button,a')) return; eat(e); got({ code: `Mouse${e.button}` }); });
      on('wheel', (e) => { if (!e.deltaY) return; eat(e); got({ code: e.deltaY > 0 ? 'WheelDown' : 'WheelUp' }); });
      return;
    }
    on('keydown', (e) => { if (e.code === 'Escape') { eat(e); stop(); } });
    const seen = new Map<number, { rest: number[]; held: Set<string>; down: Map<string, number> }>();
    const look = (now: number) => {
      raf = requestAnimationFrame(look);
      for (const p of allPads()) {
        const k = kindOf(p);
        if (device === 'dji' ? k !== 'dji' : k === 'dji') continue;
        const s = readPad(p);
        let was = seen.get(p.index);
        // Whatever is down already, such as the button that opened this, has to be let go first.
        if (!was) { seen.set(p.index, (was = { rest: s.raw, held: new Set(s.down), down: new Map() })); continue; }
        for (const c of was.held) if (!s.down.has(c)) was.held.delete(c);
        for (const c of s.down) {
          if (was.held.has(c)) continue;
          if (!was.down.has(c)) was.down.set(c, now);
          else if (now - was.down.get(c)! > HOLD_MS) { got({ code: c, hold: true }); return; }
        }
        for (const c of was.down.keys()) if (!s.down.has(c)) { got({ code: c }); return; }
        for (let i = 0; i < s.raw.length; i++) if (Math.abs(s.raw[i] - (was.rest[i] ?? 0)) > 0.6) { got({ code: `Axis${i}${s.raw[i] > (was.rest[i] ?? 0) ? '+' : '-'}` }); return; }
      }
    };
    raf = requestAnimationFrame(look);
  });
}
