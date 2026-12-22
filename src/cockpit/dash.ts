import { nothingToHear } from '@/combat';
import { CanvasTexture, LinearFilter, NoColorSpace, Vector3 } from 'three';
import type { Game } from '@/contracts';
import { toFt, toKt } from '@/core/units';
import { P, Pile } from './build';
import type { Family } from './families';
import { text, textWidth } from './font';
import { BLACK as SOOT, mix, type Part } from './model';
import { contact } from './readings';
import { AMBER, BLACK, contacts, CREAM, CYAN, DIM, MINT, RED, SHORT } from './screens';

/**
 * The dashboard on a normal screen: one slim strip along the bottom, nothing else in the way.
 * Three screens: how fast and high, who is around you, and what you have left.
 */
const W = 232, H = 88, TOP = 714, LEFTS = [356, 604, 852];
const SHEET = { w: 3 * (W + 8), h: H };
/** Top edge of the strip: nearly flat over the screens, then falling away to both sides. */
const edge = (x: number) => { const k = Math.abs(x - 720); return 684 + 6 * (k / 375) ** 2 + (k > 375 ? 116 * ((k - 375) / 185) ** 1.6 : 0); };

/** `radar` is the middle screen alone: touch has its own read-outs for the rest. */
export function buildDash(f: Family): { strip: Part[]; radar: Part[] } {
  const hood = new Pile(), face = new Pile(), xs = Array.from({ length: 33 }, (_, i) => 160 + i * 35);
  const back = xs.map((x) => P(x, edge(x), 1.1)), near = xs.map((x) => P(x, edge(x) + 13, 0.96)), low = xs.map((x) => P(x, edge(x) + 19, 0.96));
  hood.strip(back, near, mix(f.hood, f.trim, 0.3)).strip(near, low, mix(f.hood, SOOT, 0.4));
  // Goes on well below the picture, so tall windows never see under it.
  face.strip(xs.map((x) => P(x, edge(x) + 10, 1.02)), xs.map((x) => P(x, 1500, 1.02)), mix(f.panel, SOOT, 0.45));
  const strip: Part[] = [], radar: Part[] = [];
  LEFTS.forEach((x, i) => {
    const rims = new Pile(), live = new Pile();
    rims.slab(x - 6, TOP - 5, x + W + 6, TOP + H + 6, 1, 0.02, mix(f.panel, f.trim, 0.3));
    const a = P(x, TOP, 0.995), b = P(x + W, TOP + H, 0.995);
    live.face(a, P(x + W, TOP, 0.995), b, P(x, TOP + H, 0.995), (p) => ({ u: (i * (W + 8) + ((p.x - a.x) / (b.x - a.x)) * W) / SHEET.w, v: 1 - (p.y - a.y) / (b.y - a.y) }));
    (i === 1 ? radar : strip).push({ geo: rims.build(), id: 209 }, { geo: live.build(), id: 209, screens: true });
  });
  strip.push({ geo: face.build(), id: 208 }, { geo: hood.build(), id: 206 });
  return { strip, radar };
}

export function createDash() {
  const canvas = document.createElement('canvas'); canvas.width = SHEET.w; canvas.height = SHEET.h;
  const c = canvas.getContext('2d')!, texture = new CanvasTexture(canvas), at = new Vector3();
  texture.colorSpace = NoColorSpace; texture.generateMipmaps = false; texture.minFilter = texture.magFilter = LinearFilter;
  const on = (i: number, f: () => void) => { c.save(); c.beginPath(); c.rect(i * (W + 8), 0, W, H); c.clip(); c.translate(i * (W + 8), 0); c.fillStyle = BLACK; c.fillRect(0, 0, W, H); f(); c.restore(); };
  const bar = (name: string, v: number, colour: string) => { text(c, name, 10, 62, colour); c.fillStyle = DIM; c.fillRect(70, 60, W - 80, 18); c.fillStyle = colour; c.fillRect(70, 60, Math.round((Math.max(0, Math.min(1, v)) * (W - 80)) / 2) * 2, 18); };
  return {
    texture,
    draw(g: Game) {
      const s = g.me, blink = g.time % 0.4 < 0.24, agl = Math.max(0, s.viewPos.y - g.world.height(s.viewPos.x, s.viewPos.z)), tooLow = !s.onDeck && agl < 25;
      on(0, () => {
        const kt = String(toKt(s.speed)), ft = String(toFt(agl)), k = 4, x = W - 34 - textWidth(ft, k);
        text(c, kt, 10, 14, CREAM, k); text(c, 'KT', 14 + textWidth(kt, k), 28, MINT); text(c, ft, x, 14, tooLow ? RED : CREAM, k); text(c, 'FT', W - 28, 28, MINT);
        bar('BOOST', s.boost / 100, s.boost < 20 ? RED : CYAN);
      });
      on(1, () => {
        // All round you, nose up, so a jet on your tail shows below the middle. Close range gets more room than far.
        const list = contacts(g), x = W / 2, y = H / 2, R = 40, km = list.some((o) => o.foe && at.copy(o.pos).sub(s.viewPos).length() < 2500) ? 2.5 : list.some((o) => o.foe && at.copy(o.pos).sub(s.viewPos).length() < 5000) ? 5 : 10;
        c.strokeStyle = '#8a6a34'; c.lineWidth = 2;
        for (const r of [R / 2, R]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); }
        c.fillStyle = '#4a3a22'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, R - 1, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); c.fill();
        c.fillStyle = CREAM; c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x + 5, y + 5); c.lineTo(x - 5, y + 5); c.fill();
        for (const o of list) {
          const p = contact(s.viewPos, s.viewQuat, o.pos), r = Math.sqrt(Math.min(1, p.range / (km * 1000))) * R, bx = Math.round((x + Math.sin(p.bearing) * r) / 2) * 2, by = Math.round((y - Math.cos(p.bearing) * r) / 2) * 2, q = o.jet ? 4 : 3;
          if (!o.jet && p.range > km * 1000) continue;
          c.fillStyle = o.foe ? (o.jet ? RED : AMBER) : MINT; c.fillRect(bx - q, by - q, q * 2, q * 2);
          if (o.id === s.lock.targetId) { c.strokeStyle = CREAM; c.lineWidth = 2; c.strokeRect(bx - 7, by - 7, 14, 14); }
        }
        text(c, `${km}`, 10, 10, AMBER); text(c, 'KM', 10, 28, AMBER);
        const [a, b, tone] = tooLow ? ['TOO', 'LOW', AMBER] : s.lock.progress >= 1 ? ['LOCK', '', AMBER] : ['', '', MINT];
        text(c, a, W - 10 - textWidth(a), 10, tone); text(c, b, W - 10 - textWidth(b), 28, tone);
        // The mode writes MISSILE across the top, so here only the frame flashes.
        if (s.threat && blink) { c.strokeStyle = RED; c.lineWidth = 6; c.strokeRect(3, 3, W - 6, H - 6); }
      });
      on(2, () => {
        const deaf = nothingToHear(g, s), n = s.ammo[s.station], name = deaf ? 'NO RADAR' : SHORT[s.loadout.stations[s.station]], tone = n && !deaf ? AMBER : RED, count = String(n);
        text(c, name, 10, 17, tone, 3); text(c, count, W - 10 - textWidth(count, 4), 14, tone, 4);
        const fl = `FL ${s.flares}`; text(c, fl, W - 40 - textWidth(count, 4) - textWidth(fl), 28, s.flares ? MINT : RED);
        bar('HULL', s.hull / 100, s.hull < 35 ? RED : MINT);
      });
      texture.needsUpdate = true;
    },
    dispose() { texture.dispose(); },
  };
}
