import { CanvasTexture, LinearFilter, NoColorSpace, Vector3 } from 'three';
import type { Game, JetState, MapId, WeaponId } from '@/contracts';
import { fmtFt, toFt, toKt } from '@/core/units';
import type { Family } from './families';
import { text, textWidth } from './font';
import { contact, heading, horizon, inMirror, needle, rpmFor } from './readings';

/** Every live screen shares one canvas and one texture. One canvas pixel is one design pixel. */
export interface Area { x: number; y: number; w: number; h: number }
export const SHEET = { w: 1024, h: 512 };
export const AREAS = {
  radar: { x: 0, y: 0, w: 160, h: 166 }, stores: { x: 168, y: 0, w: 160, h: 166 }, map: { x: 336, y: 0, w: 148, h: 158 }, bars: { x: 492, y: 0, w: 140, h: 60 }, com: { x: 492, y: 68, w: 144, h: 22 },
  kt: { x: 640, y: 0, w: 116, h: 34 }, alt: { x: 764, y: 0, w: 132, h: 34 }, lights: { x: 640, y: 40, w: 132, h: 50 },
  mirrorL: { x: 0, y: 176, w: 124, h: 40 }, mirrorC: { x: 132, y: 176, w: 128, h: 44 }, mirrorR: { x: 268, y: 176, w: 124, h: 40 },
  ball: { x: 0, y: 232, w: 76, h: 76 }, speed: { x: 84, y: 232, w: 76, h: 76 }, height: { x: 168, y: 232, w: 76, h: 76 }, g: { x: 252, y: 232, w: 76, h: 76 }, climb: { x: 336, y: 232, w: 76, h: 76 }, oil: { x: 420, y: 232, w: 76, h: 76 },
  compass: { x: 504, y: 232, w: 44, h: 44 }, clock: { x: 556, y: 232, w: 44, h: 44 },
} satisfies Record<string, Area>;
export type AreaId = keyof typeof AREAS;

const BLACK = '#0a1020', INK = '#1c1730', AMBER = '#ffb23e', MINT = '#8df5bd', RED = '#ff5a3c', CREAM = '#fff3d0', CYAN = '#4fd8f0', DIM = '#26304a';
const SHORT: Record<WeaponId, string> = { heat: 'HEAT', radar: 'RADAR', long: 'LONG', swarm: 'SWARM', rocket: 'ROCKET', tank: 'TANK', antirad: 'ANTIRAD', cruise: 'CRUISE', laser: 'LASER', bunker: 'BUNKER' };
/** Map colours by height above the water, or above the lowest ground in sight where there is none: [below this many metres, colour]. */
const LAND: Record<MapId, [number, string][]> = {
  islands: [[-34, '#1d3f78'], [0, '#2b5c9c'], [9, '#e0b87c'], [55, '#4f9a55'], [130, '#e07a3c'], [Infinity, '#9a78b4']],
  canyon: [[8, '#4a2f52'], [40, '#a8483c'], [90, '#d9713e'], [150, '#eda35a'], [Infinity, '#f5cf8e']],
  snow: [[-1, '#2b5c9c'], [12, '#9cc4dc'], [90, '#c9d6ea'], [220, '#a99cc8'], [Infinity, '#f4f0fa']],
  strait: [[-1, '#174a5c'], [12, '#8fb3a8'], [90, '#5d7a5a'], [220, '#7a7568'], [Infinity, '#dfe6e6']],
  compound: [[8, '#c98f5a'], [40, '#dcae74'], [120, '#b06c4c'], [Infinity, '#7d5470']],
};
const MAP_M = 5000, COLS = 74, ROWS = 68, CELL_M = MAP_M / COLS, WRAP = 128;
const SWEEP = 0.9;

export interface Screens { texture: CanvasTexture; draw(g: Game, dt: number): void; warning: boolean; rpm: number; dispose(): void }

export function createScreens(family: Family): Screens {
  const canvas = document.createElement('canvas'); canvas.width = SHEET.w; canvas.height = SHEET.h;
  const c = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas); texture.colorSpace = NoColorSpace; texture.generateMipmaps = false; texture.minFilter = texture.magFilter = LinearFilter;
  const land = document.createElement('canvas'); land.width = COLS; land.height = ROWS;
  const lc = land.getContext('2d')!, pixels = lc.createImageData(COLS, ROWS);
  const cellH = new Float32Array(WRAP * WRAP), cellId = new Float64Array(WRAP * WRAP).fill(NaN);
  /** Map cells, nearest first, so the ground around you fills in before the edges. */
  const order = Array.from({ length: COLS * ROWS }, (_, i) => i).sort((a, b) => far(a) - far(b));
  function far(i: number) { return Math.hypot((i % COLS) - COLS / 2, Math.floor(i / COLS) - ROWS / 2); }
  let drawn = 0, low = 0, egt = 0.4, bands: [number, number, number, number][] = [], bandsFor = '';

  /** Draw inside one screen, with its corner as 0,0. */
  const on = (id: AreaId, back: string | null, f: (w: number, h: number) => void) => {
    const a = AREAS[id]; c.save(); c.beginPath(); c.rect(a.x, a.y, a.w, a.h); c.clip(); c.translate(a.x, a.y);
    if (back) { c.fillStyle = back; c.fillRect(0, 0, a.w, a.h); }
    f(a.w, a.h); c.restore();
  };
  const line = (colour: string, w: number, ...p: number[]) => { c.strokeStyle = colour; c.lineWidth = w; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  const square = (x: number, y: number, r: number, colour: string) => { c.fillStyle = colour; c.fillRect(Math.round(x / 2) * 2 - r, Math.round(y / 2) * 2 - r, r * 2, r * 2); };
  /** Everything another player could see on the scope. */
  const contacts = (g: Game) => {
    const list: { pos: Vector3; foe: boolean; id: string; jet: boolean }[] = [];
    for (const j of g.jets.values()) if (j !== g.me && j.alive) list.push({ pos: j.viewPos, foe: j.team !== g.me.team, id: j.id, jet: true });
    for (const t of g.targets.values()) if (t.hull > 0 && t.kind !== 'jet') list.push({ pos: t.pos, foe: t.team !== g.me.team, id: t.id, jet: false });
    return list;
  };

  function radar(g: Game, list: ReturnType<typeof contacts>) {
    on('radar', BLACK, (w) => {
      const near = list.filter((k) => k.foe && k.jet).every((k) => contact(g.me.viewPos, g.me.viewQuat, k.pos).range < 4500), km = near && list.some((k) => k.foe && k.jet) ? 5 : 10;
      const x = w / 2 - 4, y = 150, R = 130, sweep = Math.asin(Math.sin(g.time * 1.6)) / (Math.PI / 2) * (SWEEP - 0.2);
      c.fillStyle = '#4a3a22'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, R, sweep - 0.2 - Math.PI / 2, sweep + 0.2 - Math.PI / 2); c.fill();
      c.strokeStyle = AMBER; c.lineWidth = 2.5;
      for (const r of [R * 0.36, R * 0.68, R]) { c.beginPath(); c.arc(x, y, r, -SWEEP - Math.PI / 2, SWEEP - Math.PI / 2); c.stroke(); }
      for (const s of [-1, 1]) line(AMBER, 2.5, x, y, x + s * Math.sin(SWEEP) * R * 0.75, y - Math.cos(SWEEP) * R * 0.75);
      for (const k of list) {
        const p = contact(g.me.viewPos, g.me.viewQuat, k.pos);
        if (Math.abs(p.bearing) > SWEEP || p.range > km * 1000) continue;
        const r = (p.range / (km * 1000)) * R, bx = x + Math.sin(p.bearing) * r, by = y - Math.cos(p.bearing) * r;
        square(bx, by, k.jet ? 4 : 3, k.foe ? (k.jet ? RED : AMBER) : MINT);
        if (k.id === g.me.lock.targetId && (g.me.lock.progress >= 1 || g.time % 0.4 < 0.2)) { c.strokeStyle = CREAM; c.lineWidth = 2; c.strokeRect(Math.round(bx / 2) * 2 - 8, Math.round(by / 2) * 2 - 8, 16, 16); }
      }
      text(c, 'RDR', 10, 12, AMBER); text(c, String(km), w - 10 - textWidth(String(km)), 12, AMBER);
    });
  }
  function stores(s: JetState, delta: boolean) {
    on('stores', BLACK, (w, h) => {
      const m = w / 2;
      const half = delta ? [0, 18, 9, 56, 24, 56, 24, 62, 12, 64, 58, 112, 58, 120, 14, 122, 12, 136, 0, 130] : [0, 18, 10, 62, 62, 96, 62, 112, 16, 106, 26, 132, 10, 128, 0, 136];
      const shape: number[] = [];
      for (let i = 0; i < half.length; i += 2) shape.push(m + half[i], half[i + 1]);
      for (let i = half.length - 4; i >= 0; i -= 2) shape.push(m - half[i], half[i + 1]);
      line(MINT, 2.5, ...shape);
      const x = [56, 38, 22, 6], y = [78, 74, 70, 94];
      for (let i = 0; i < 4; i++) {
        const left = Math.ceil(s.ammo[i] / 2), right = Math.floor(s.ammo[i] / 2);
        for (const [side, n] of [[-1, left], [1, right]]) {
          c.fillStyle = n > 0 ? AMBER : '#3a4766';
          c.fillRect(m + side * x[i] - 4, y[i], 8, 24);
          if (i === s.station) { c.fillStyle = CREAM; c.fillRect(m + side * x[i] - 4, y[i] + 28, 8, 4); }
        }
      }
      text(c, 'STORES', 6, 10, MINT);
      text(c, `${SHORT[s.loadout.stations[s.station]]} ${s.ammo[s.station]}`, 10, h - 22, s.ammo[s.station] ? AMBER : RED);
      const f = `FL ${s.flares}`; text(c, f, w - 8 - textWidth(f), h - 22, s.flares ? MINT : RED);
    });
  }
  function map(g: Game, list: ReturnType<typeof contacts>) {
    const w = g.world, me = g.me.viewPos;
    if (bandsFor !== w.map) { bandsFor = w.map; bands = LAND[w.map].map(([t, h]) => { const n = parseInt(h.slice(1), 16); return [t, n >> 16, (n >> 8) & 255, n & 255]; }); }
    const cx = Math.round(me.x / CELL_M), cz = Math.round(me.z / CELL_M);
    let budget = drawn++ < 8 ? 900 : 260, least = Infinity;
    for (const i of order) {
      const ix = cx + (i % COLS) - COLS / 2, iz = cz + Math.floor(i / COLS) - ROWS / 2, slot = (ix & (WRAP - 1)) + (iz & (WRAP - 1)) * WRAP, id = ix * 65536 + iz, o = i * 4;
      if (cellId[slot] !== id && budget-- > 0) { cellId[slot] = id; cellH[slot] = w.ground(ix * CELL_M, iz * CELL_M); }
      let r = 16, gr = 28, b = 48;
      if (cellId[slot] === id) { const h = cellH[slot]; if (h < least) least = h; const k = bands.find((q) => h - (w.water ?? low) < q[0])!; r = k[1]; gr = k[2]; b = k[3]; }
      pixels.data[o] = r; pixels.data[o + 1] = gr; pixels.data[o + 2] = b; pixels.data[o + 3] = 255;
    }
    if (Number.isFinite(least)) low = least;
    lc.putImageData(pixels, 0, 0);
    on('map', BLACK, (W, H) => {
      c.imageSmoothingEnabled = false; c.drawImage(land, 0, 0, W, ROWS * 2); c.imageSmoothingEnabled = true;
      const k = W / MAP_M, mx = W / 2, my = ROWS, X = (x: number) => mx + (x - me.x) * k, Z = (z: number) => my + (z - me.z) * k;
      c.save(); c.beginPath(); c.rect(0, 0, W, ROWS * 2); c.clip();
      if (w.route.length > 1) { c.setLineDash([6, 4]); line(CREAM, 2, ...w.route.flatMap((p) => [X(p.x), Z(p.z)])); c.setLineDash([]); }
      for (const t of list) square(X(t.pos.x), Z(t.pos.z), t.jet ? 4 : 3, t.foe ? RED : MINT);
      c.translate(mx, my); c.rotate(heading(g.me.viewQuat));
      c.fillStyle = INK; c.beginPath(); c.moveTo(0, -14); c.lineTo(11, 13); c.lineTo(0, 7); c.lineTo(-11, 13); c.fill();
      c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(0, -10); c.lineTo(8, 10); c.lineTo(0, 5); c.lineTo(-8, 10); c.fill();
      c.restore();
      c.fillStyle = BLACK; c.fillRect(0, ROWS * 2, W, H); text(c, 'MAP 5KM', 8, ROWS * 2 + 4, MINT);
    });
  }
  /** Sky and ground split along the real horizon. */
  const halves = (w: number, h: number, half: number, k: { nx: number; ny: number; off: number }, sky: [string, string], ground: string) => {
    c.save(); c.translate(w / 2, h / 2); c.rotate(Math.atan2(k.nx, k.ny)); c.translate(0, -k.off * half);
    const r = 400; c.fillStyle = sky[0]; c.fillRect(-r, -r * 2, r * 2, r * 2); c.fillStyle = sky[1]; c.fillRect(-r, -half * 0.35, r * 2, half * 0.35); c.fillStyle = ground; c.fillRect(-r, 0, r * 2, r * 2);
    c.restore();
  };
  function mirror(g: Game, id: 'mirrorL' | 'mirrorC' | 'mirrorR', turn: number) {
    const s = g.me, look = g.world.look, spread = 0.55;
    on(id, '#000000', (w, h) => {
      const half = w / 2;
      halves(w, h, half, horizon(s.viewQuat, true, turn, spread), [look.sky[2], look.sky[0]], g.world.water !== null ? look.water.mid : look.shade);
      // Your own tail.
      c.fillStyle = '#4a5674';
      if (family.fins === 2) for (const e of [-1, 1]) { const x = half + e * 34 - turn * 40; c.beginPath(); c.moveTo(x - 7, h); c.lineTo(x - 5 + e * 3, 9); c.lineTo(x + 5 + e * 3, 9); c.lineTo(x + 7, h); c.fill(); }
      else { const x = half - turn * 110; c.beginPath(); c.moveTo(x - 8, h); c.lineTo(x - 4, 5); c.lineTo(x + 4, 5); c.lineTo(x + 8, h); c.fill(); }
      const mark = (p: Vector3, size: number, colour: string, wings: boolean) => {
        const m = inMirror(s.viewPos, s.viewQuat, p, turn, spread);
        if (!m || m.dist > 4000) return;
        const r = Math.min(26, Math.max(4, (size / m.dist / spread) * half)), x = Math.round((half + m.x * half) / 2) * 2, y = Math.round((h / 2 - m.y * half) / 2) * 2;
        c.fillStyle = colour;
        if (wings) { c.fillRect(x - r, y - 1, r * 2, 2); c.fillRect(x - r * 0.3, y - r * 0.35, r * 0.6, Math.max(4, r * 0.6)); } else c.fillRect(x - r / 2, y - r / 2, r, r);
      };
      for (const j of g.jets.values()) if (j !== s && j.alive) mark(j.viewPos, 14, j.team === s.team ? '#1d6b52' : INK, true);
      for (const m of g.shots.values()) if (m.by !== s.id && g.time % 0.2 < 0.14) mark(m.pos, 12, RED, false);
    });
  }
  function dial(id: AreaId, label: string, turn: number, ticks: number, colour = AMBER, pale = false) {
    on(id, null, (w) => {
      const r = w / 2; c.clearRect(0, 0, w, w); c.fillStyle = BLACK; c.beginPath(); c.arc(r, r, r, 0, 7); c.fill();
      c.save(); c.translate(r, r);
      for (let i = 0; i < ticks; i++) { c.save(); c.rotate(pale ? (i / ticks) * Math.PI * 2 : needle(i, 0, ticks - 1)); c.fillStyle = CREAM; c.fillRect(-1, -r + 3, 2, i % 2 ? r * 0.15 : r * 0.24); c.restore(); }
      if (label) text(c, label, -textWidth(label) / 2, r * 0.32, CREAM);
      c.rotate(turn); c.fillStyle = colour; c.fillRect(-1.5, -r * 0.76, 3, r * 0.92); c.restore();
      c.fillStyle = colour; c.fillRect(r - 3, r - 3, 6, 6);
    });
  }
  const big = (id: 'kt' | 'alt', t: string) => on(id, null, (w, h) => {
    c.clearRect(0, 0, w, h); c.font = "32px VT323, 'Courier New', monospace"; c.textBaseline = 'alphabetic';
    const tw = Math.ceil(c.measureText(t).width / 2) * 2; c.fillStyle = INK; c.fillRect(0, 0, tw + 16, h); c.fillStyle = MINT; c.fillText(t, 8, 26);
  });

  const out: Screens = {
    texture, warning: false, rpm: 0.5,
    draw(g, dt) {
      const s = g.me, list = contacts(g), agl = s.viewPos.y - g.world.height(s.viewPos.x, s.viewPos.z), blink = g.time % 0.4 < 0.24;
      out.rpm += (rpmFor(s) - out.rpm) * (1 - Math.exp(-3 * dt)); egt += ((out.rpm > 0.93 ? 1 : out.rpm * 0.75) - egt) * (1 - Math.exp(-1.1 * dt));
      const tooLow = !s.onDeck && agl < 25, hurt = s.hull < 35;
      out.warning = blink && (s.threat || hurt);
      radar(g, list); stores(s, s.loadout.jet === 'typhoon'); map(g, list);
      on('bars', BLACK, (w) => ([['RPM', out.rpm, MINT], ['EGT', egt, egt > 0.9 ? RED : AMBER], ['FUEL', s.boost / 100, s.boost < 20 && blink ? RED : CYAN]] as const).forEach(([n, v, k], i) => {
        const y = 4 + i * 19; text(c, n, 4, y, MINT); c.fillStyle = DIM; c.fillRect(48, y, w - 54, 14); c.fillStyle = k; c.fillRect(48, y, Math.round((v * (w - 54)) / 2) * 2, 14);
      }));
      const [msg, tone] = s.threat ? ['MISSILE', RED] : tooLow ? ['TOO LOW', AMBER] : s.lock.progress >= 1 ? ['LOCKED', AMBER] : s.cobra > 0 ? ['COBRA', AMBER] : ['COM 1 243.0', MINT];
      on('com', BLACK, () => { if (msg.startsWith('COM') || blink) text(c, msg, 6, 4, tone); });
      // Missile, too low, hook, all well / low hull, low boost, wheels, gun range.
      const lamps: [boolean, string][] = [[s.threat && blink, RED], [tooLow, AMBER], [s.hook && s.onDeck, AMBER], [!s.threat && !hurt && !tooLow, MINT], [hurt && blink, RED], [s.boost < 20, AMBER], [!!s.gear, MINT], [s.lock.progress > 0, AMBER]];
      on('lights', '#2b2742', () => lamps.forEach(([lit, k], i) => { c.fillStyle = lit ? k : '#4a4562'; c.fillRect((i % 4) * 33 + 1, i < 4 ? 1 : 26, 31, 23); if (lit) { c.fillStyle = CREAM; c.fillRect((i % 4) * 33 + 3, i < 4 ? 3 : 28, 10, 2); } }));
      big('kt', `${toKt(s.speed)} KT`); big('alt', `${fmtFt(agl).replace(',', '')} FT`);
      mirror(g, 'mirrorL', -0.45); mirror(g, 'mirrorC', 0); mirror(g, 'mirrorR', 0.45);
      on('ball', null, (w, h) => {
        c.clearRect(0, 0, w, h); c.beginPath(); c.arc(w / 2, h / 2, w / 2, 0, 7); c.clip();
        halves(w, h, w / 2, horizon(s.viewQuat, false, 0, 0.8), ['#3f9ad6', '#8fd0ee'], '#8a5a3a');
        c.fillStyle = CREAM; c.fillRect(w / 2 - 24, h / 2 - 1, 16, 3); c.fillRect(w / 2 + 8, h / 2 - 1, 16, 3); c.fillRect(w / 2 - 2, h / 2 - 2, 4, 4);
      });
      dial('speed', 'KT', needle(toKt(s.speed), 0, 900), 11, toKt(s.speed) > 640 ? RED : AMBER);
      dial('height', 'ALT', needle(toFt(agl), 0, 5000), 11, tooLow ? RED : AMBER);
      dial('g', 'G', needle(s.g, 0, 10), 11, s.g > 7 ? RED : AMBER);
      dial('climb', '', needle(s.vel.y, -120, 120) + -Math.PI / 2, 12, CREAM, true);
      dial('oil', 'OIL', needle(s.hull, 0, 100), 9, hurt ? RED : AMBER);
      dial('compass', '', heading(s.viewQuat), 8, AMBER, true);
      dial('clock', '', ((g.time % 60) / 60) * Math.PI * 2, 12, AMBER, true);
      texture.needsUpdate = true;
    },
    dispose() { texture.dispose(); },
  };
  return out;
}
