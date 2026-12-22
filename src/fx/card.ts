import { PerspectiveCamera, Vector3 } from 'three';
import { AMBER, at, brackets, CREAM, css, INK, mono, SHADOW, title } from '@/ui/kit';

/** Where a point in the world falls on the 1440 x 810 stage, or null when it is behind the camera. */
const v = new Vector3();
export function onStage(p: Vector3, cam: PerspectiveCamera): { x: number; y: number } | null {
  v.copy(p).applyMatrix4(cam.matrixWorldInverse);
  if (v.z > 0) return null;
  v.applyMatrix4(cam.projectionMatrix);
  const box = document.querySelector('#view') ?? document.documentElement, k = Math.min(box.clientWidth / 1440, box.clientHeight / 810);
  return { x: 720 + v.x * (box.clientWidth / k / 2), y: 405 - v.y * (box.clientHeight / k / 2) };
}
/** Bracket and label that follow something in the world. Sizes from the design. */
export function pin(size: number, colour: string) {
  const label = at({ left: size / 2 + 18, top: -9, padding: '2px 8px', background: INK, color: colour, fontSize: 26, lineHeight: 1, whiteSpace: 'nowrap' }), el = at({ left: 0, top: 0, display: 'none' }, label);
  el.prepend(brackets(size, colour));
  return { el, show(p: Vector3 | null, cam: PerspectiveCamera, text = '') {
    const s = p && onStage(p, cam);
    el.style.display = s ? '' : 'none';
    if (s) { el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px)`; if (label.textContent !== text) label.textContent = text; }
  } };
}

/** Everything the kill and the cobra write on the screen, from the design's Kill and Cobra screens. */
export function createCard() {
  const stage = document.querySelector<HTMLElement>('#stage');
  const root = at({ inset: 0, pointerEvents: 'none', overflow: 'visible' }); root.dataset.moments = '';
  const word = title('KILL', 120, { position: 'absolute', left: 0, top: 24, width: 1440, textAlign: 'center', whiteSpace: 'nowrap', color: CREAM, textShadow: SHADOW });
  const plate = mono('', 30, { padding: '5px 16px', background: INK, color: CREAM }), side = at({ right: 40, top: 230, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 });
  const kill = at({ inset: 0, display: 'none' }, word, at({ left: 0, width: 1440, top: 148, display: 'flex', justifyContent: 'center' }, plate), side);
  const hint = mono('HOLD BRAKE, PULL HARD BACK', 28, { position: 'absolute', left: 650, top: 118, padding: '4px 12px', background: INK, whiteSpace: 'nowrap' });
  const cobra = at({ inset: 0, display: 'none' }, title('COBRA', 84, { position: 'absolute', left: 650, top: 30, color: AMBER, whiteSpace: 'nowrap', textShadow: SHADOW }), hint);
  const past = pin(190, '#ff7a4d');
  // Whole window, not the stage, so nothing shows at the edges of a wide screen.
  const flash = css(document.createElement('div'), { position: 'fixed', inset: 0, pointerEvents: 'none', display: 'none', zIndex: 5 });
  const soot = document.createElement('canvas'); soot.width = 360; soot.height = 203;
  css(soot, { position: 'fixed', inset: 0, width: '100%', height: '100%', imageRendering: 'pixelated', pointerEvents: 'none', display: 'none' });
  root.append(cobra, past.el, kill); stage?.append(root); document.body.append(flash);
  stage?.before(soot);
  let killLeft = 0, killAge = 0, cobraLeft = 0, sootLeft = 0, sootStep = -1;
  const mark = () => { if (!stage) return; const on = killLeft > 0 || cobraLeft > 0; if (on) stage.dataset.moment = killLeft > 0 ? 'kill' : 'cobra'; else delete stage.dataset.moment; };
  /** Greasy smears, thickest at the rim, thinning out by dots. */
  const drawSoot = (k: number) => {
    const c = soot.getContext('2d')!, img = c.createImageData(360, 203), bm = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = 0; y < 203; y++) for (let x = 0; x < 360; x++) {
      const dx = (x - 180) / 180, dy = (y - 101) / 101, n = Math.sin(x * 0.09 + Math.sin(y * 0.13) * 2) * Math.sin(y * 0.11 + Math.sin(x * 0.05) * 3), d = Math.hypot(dx, dy) * 0.75 + n * 0.28;
      if ((d - 0.7) * 1.5 * k > (bm[(y & 3) * 4 + (x & 3)] + 0.5) / 16) img.data.set([36, 28, 58, 255], (y * 360 + x) * 4);
    }
    c.putImageData(img, 0, 0);
  };
  return {
    root,
    kill(line: string, streak: number, extras: string[], hold: number) {
      plate.textContent = line; killLeft = hold; killAge = 0; kill.style.display = '';
      side.replaceChildren(...[...(streak >= 2 ? [`${streak} in a row`] : []), ...extras].map((t, i) => title(t, 44, { padding: '12px 20px', background: i === 0 ? AMBER : INK, color: i === 0 ? INK : CREAM })));
      mark();
    },
    cobra(showHint: boolean) { cobraLeft = 1.9; cobra.style.display = ''; hint.style.display = showHint ? '' : 'none'; mark(); },
    overshot(p: Vector3 | null, cam: PerspectiveCamera) { past.show(p, cam, 'OVERSHOT'); },
    screen(kind: 'white' | 'flip' | null) { flash.style.display = kind ? '' : 'none'; flash.style.background = kind === 'white' ? 'rgba(255,250,235,.92)' : 'transparent'; flash.style.backdropFilter = kind === 'flip' ? 'invert(1)' : ''; },
    soot() { sootLeft = 3; sootStep = -1; },
    /** True only while the player looks through the canopy. */
    update(real: number, inside: boolean) {
      if (killLeft > 0) {
        killAge += real; killLeft -= real;
        // Stamps down from big to right size in under a tenth of a second.
        word.style.transform = `scale(${1 + 0.9 * Math.max(0, 1 - killAge / 0.085) ** 2})`;
        if (killLeft <= 0) { kill.style.display = 'none'; mark(); }
      }
      if (cobraLeft > 0 && (cobraLeft -= real) <= 0) { cobra.style.display = 'none'; mark(); }
      if (sootLeft > 0) sootLeft = Math.max(0, sootLeft - real);
      const step = Math.ceil((sootLeft / 3) * 10);
      if (step !== sootStep) { sootStep = step; if (step) drawSoot(step / 10); }
      soot.style.display = inside && step ? '' : 'none';
    },
    clear() { killLeft = cobraLeft = 0; kill.style.display = cobra.style.display = 'none'; mark(); },
    dispose() { killLeft = cobraLeft = 0; mark(); root.remove(); flash.remove(); soot.remove(); },
  };
}
export type Card = ReturnType<typeof createCard>;
