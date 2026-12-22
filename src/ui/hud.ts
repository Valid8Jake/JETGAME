import { Vector3 } from 'three';
import type { Game, Hud } from '@/contracts';
import { combatRules, nothingToHear } from '@/combat';
import { WEAPONS } from '@/combat/weapons';
import { fmtFt, toKt } from '@/core/units';
import { AMBER, at, bar, brackets, CREAM, h, INK, MINT, mono, PLATE, SHADOW, title } from './kit';
import { createSight, onStage } from './sight';
/** The flying HUD, laid out from the design's Dogfight and Canyon screens. Screens draw nothing else over the flight. */
export function createHud(stage: HTMLElement): Hud {
  const root = at({ inset: 0, pointerEvents: 'none', overflow: 'hidden' });
  root.dataset.hud = '';
  const line = (el: HTMLElement, s: Record<string, string | number>) => { Object.assign(el.style, { position: 'absolute', textShadow: SHADOW, whiteSpace: 'nowrap' }); for (const [k, v] of Object.entries(s)) (el.style as unknown as Record<string, string>)[k] = typeof v === 'number' ? `${v}px` : v; return el; };
  const big = line(title('', 64), { left: 0, top: 30, width: 1440, textAlign: 'center' }), sub = line(mono('', 28), { left: 0, top: 96, width: 1440, textAlign: 'center' });
  const alert = line(title('', 52), { left: 0, top: 168, width: 1440, textAlign: 'center' }), hint = line(mono('', 28), { left: '50%', transform: 'translateX(-50%)', bottom: 36, padding: '4px 14px', background: INK, whiteSpace: 'pre' });
  const left = h('div', {}), parts = at({ right: 40, top: 32, display: 'flex', gap: 6 }), marks = at({ left: 0, top: 0 }), meter = at({ left: 610, top: 136, width: 220 });
  const kt = mono('', 64, { lineHeight: 0.8 }), boost = bar(1, AMBER), hull = bar(1, MINT), weapon = mono('', 24), pips = h('div', { display: 'flex', gap: 6 }), alt = mono('', 28);
  const plate = (s: Record<string, string | number>, ...k: Node[]) => at({ bottom: 28, display: 'flex', flexDirection: 'column', gap: 6, padding: '14px 18px', background: PLATE, ...s }, ...k);
  const p1 = plate({ left: 32 }, h('div', { display: 'flex', alignItems: 'baseline', gap: 8 }, kt, mono('KT', 24)), mono('BOOST', 24), boost);
  const p2 = plate({ right: 32, alignItems: 'flex-end' }, h('div', { display: 'flex', alignItems: 'flex-end', gap: 16 }, weapon, pips), mono('HULL', 24), hull, alt);
  // The touch controls hide these and show their own.
  p1.dataset.plate = p2.dataset.plate = '';
  // Touch hides the two plates, so height, hull and boost go under the top left lines instead. See style.css.
  const vital = mono('', 30, { textShadow: SHADOW, whiteSpace: 'nowrap' }), corner = at({ left: 40, top: 36 }, left, vital);
  // Markers are pinned to the picture, so only the panel is resized by the HUD size setting and the goggles.
  const panel = at({ inset: 0 }, big, sub, alert, corner, parts, meter, hint, p1, p2);
  panel.dataset.panel = vital.dataset.vital = hint.dataset.hint = '';
  corner.dataset.corner = 'left'; parts.dataset.corner = 'right';
  let game: Game | null = null;
  const sight = createSight(() => game);
  root.append(marks, sight.root, panel);
  stage.prepend(root);
  const set = (el: HTMLElement, t: string | undefined, colour: string) => { if (el.textContent !== (t ?? '')) el.textContent = t ?? ''; if (el.style.color !== colour) el.style.color = colour; };
  const v = new Vector3();
  let pipKey = '', leftKey = '', partKey = '', meterKey = '';
  interface Mark { el: HTMLElement; label: HTMLElement; svg: SVGSVGElement; key: string }
  const pool: Mark[] = [];
  return {
    update(dt, g, m, rig) {
      const me = g.me;
      game = g;
      root.style.display = rig.missile?.full ? 'none' : '';
      const busy = stage.dataset.moment ? 'none' : ''; big.style.display = sub.style.display = alert.style.display = busy;
      panel.style.zoom = String([0.85, 1, 1.15][g.settings.hudSize] / 1);
      panel.style.width = panel.style.height = `${100 / [0.85, 1, 1.15][g.settings.hudSize]}%`;
      // Height above whatever is below: every rule in the game that mentions feet means this.
      kt.textContent = String(toKt(me.speed)); alt.textContent = `ALT ${fmtFt(me.pos.y - g.world.height(me.pos.x, me.pos.z))} FT`;
      (boost.firstChild as HTMLElement).style.width = `${me.boost}%`; (hull.firstChild as HTMLElement).style.width = `${Math.max(0, me.hull)}%`;
      const vt = `${alt.textContent}  HULL ${Math.ceil(Math.max(0, me.hull))}  BOOST ${Math.round(me.boost)}`;
      if (vital.textContent !== vt) vital.textContent = vt;
      vital.style.visibility = m.hideFlight ? 'hidden' : '';
      stage.toggleAttribute('data-missile-on', !!rig.missile);
      const w = WEAPONS[me.loadout.stations[me.station]], full = Math.max(1, me.ammo[me.station]);
      // Some 1v1 rules take the missiles away, or the gun too.
      const bare = !!g.rule && g.rule !== 'classic' && me.ammo.every((n) => !n);
      const deaf = nothingToHear(g, me);
      const key = bare ? `bare:${combatRules(g).noGun.has(me.id)}` : `${w.id}:${me.station}:${me.ammo[me.station]}:${deaf}`;
      if (bare) { if (key !== pipKey) { pipKey = key; weapon.textContent = combatRules(g).noGun.has(me.id) ? 'NO WEAPONS' : 'GUN ONLY'; pips.replaceChildren(); } }
      else if (key !== pipKey) {
        const total = pipKey.startsWith(`${w.id}:${me.station}:`) ? Math.max(pips.childElementCount, full) : Math.max(4, full);
        pipKey = key; weapon.textContent = deaf ? 'NO RADARS HERE' : w.name.toUpperCase();
        pips.replaceChildren(...Array.from({ length: Math.min(8, total) }, (_, i) => h('div', { width: 12, height: 34, boxSizing: 'content-box', border: `2px solid ${CREAM}`, background: i < me.ammo[me.station] ? AMBER : 'transparent' })));
      }
      // The cockpit's own panel shows speed, boost, stores and hull, so the plates make way for it.
      const inside = rig.view === 'cockpit';
      // The missile cam's small picture takes the top right corner, down to 380.
      parts.style.top = rig.missile ? '432px' : '32px';
      stage.dataset.view = rig.missile?.full ? 'missile' : rig.view;
      p1.style.display = inside || m.hideFlight ? 'none' : 'flex'; p2.style.display = inside || m.hideWeapons || m.hideFlight ? 'none' : 'flex';
      hint.style.top = inside ? '600px' : ''; hint.style.bottom = inside ? '' : '36px'; hint.style.visibility = hint.textContent ? '' : 'hidden';
      set(big, m.title, m.titleColour ?? CREAM); set(sub, m.sub, m.subColour ?? CREAM); set(alert, m.alert, '#ff7a4d'); alert.style.top = m.meter ? '204px' : '168px'; set(hint, g.settings.hints && !(g.goggles?.on && Math.abs(g.goggles.pose.yaw) > 0.5) ? m.hint : '', CREAM);
      const lk = (m.topLeft ?? []).join('|');
      if (lk !== leftKey) { leftKey = lk; left.replaceChildren(...(m.topLeft ?? []).map((t, i) => mono(t, i ? 30 : 44, { marginBottom: 8, textShadow: SHADOW, whiteSpace: 'nowrap' }))); }
      const pk = JSON.stringify(m.parts ?? []);
      if (pk !== partKey) { partKey = pk; parts.replaceChildren(...(m.parts ?? []).map((p) => h('div', { minWidth: 118, whiteSpace: 'nowrap', boxSizing: 'border-box', padding: '8px 12px', background: p.colour ?? INK, color: p.colour && p.colour !== INK ? INK : CREAM, border: `3px solid ${CREAM}` }, mono(p.name, 24), mono(p.value, 32, { marginTop: 2 })))); }
      const mk = m.meter ? `${m.meter.label}${m.meter.value.toFixed(2)}${m.meter.colour}` : '';
      if (mk !== meterKey) { meterKey = mk; meter.replaceChildren(...(m.meter ? [mono(m.meter.label, 24, { textAlign: 'center', marginBottom: 4, textShadow: SHADOW }), bar(m.meter.value, m.meter.colour)] : [])); }
      sight.update(dt, m, rig, !!stage.dataset.moment);
      // Brackets and labels pinned to things in the world. Off-screen ones slide along the edge.
      const cam = rig.missile?.full ? rig.missile.camera : rig.camera;
      m.markers.forEach((k, i) => {
        let q = pool[i];
        if (!q) { const svg = brackets(46, CREAM), label = at({ padding: '2px 8px', background: INK, fontSize: 26, lineHeight: 1, whiteSpace: 'nowrap', top: -13 }); q = pool[i] = { el: at({}, label), label, svg, key: '' }; q.el.prepend(svg); marks.append(q.el); }
        const size = k.size ?? 46, sk = `${size}${k.colour}`;
        if (q.key !== sk) { const svg = brackets(size, k.colour); q.svg.replaceWith(svg); q.svg = svg; q.key = sk; q.label.style.color = k.colour; q.label.style.left = `${size / 2 + 14}px`; }
        if (q.label.textContent !== k.label) q.label.textContent = k.label;
        q.label.style.display = k.label ? '' : 'none';
        const { behind } = onStage(k.pos, cam, v);
        let x = v.x, y = v.y, edge = false;
        const rim = g.goggles?.on ? 0.84 : 1;
        if (behind || Math.abs(x) > 0.94 * rim || Math.abs(y) > 0.86 * rim) { if (behind) { x = -x; y = -y; } const e = Math.max(Math.abs(x) / (0.92 * rim), Math.abs(y) / (0.82 * rim), 1e-6); if (behind || e > 1) { x /= e; y /= e; edge = true; } }
        // On touch the top row, the stick and the buttons cover the edges, so off-screen markers stop short of them.
        if (edge && document.documentElement.dataset.input === 'touch') { x = Math.max(-0.85, Math.min(0.7, x)); y = Math.max(x > -0.5 && x < 0.25 ? -0.55 : 0.16, Math.min(0.5, y)); }
        // Near the right side the label goes on the left of its brackets, so it never runs under a button.
        q.label.style.transform = edge && x > 0 ? `translateX(calc(-100% - ${size + 28}px))` : '';
        q.el.style.display = ''; q.el.style.transform = `translate(${Math.round(720 + x * 720)}px, ${Math.round(405 - y * 405)}px)`;
      });
      for (let i = m.markers.length; i < pool.length; i++) pool[i].el.style.display = 'none';
    },
    dispose() { sight.dispose(); root.remove(); },
  };
}
