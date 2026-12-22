/** The wall of the shrinking ring: a tall fence of light, stippled so that you see the fight through it. */
import { CylinderGeometry, Mesh } from 'three';
import { makeToon } from '@/render/toon';
import { MINT, RED } from '@/ui/kit';
const TALL = 1800;
export function createWall() {
  const geometry = new CylinderGeometry(1, 1, TALL, 128, 1, true);
  const uniforms = { uR: { value: 4000 }, uHot: { value: 0 } };
  const material = makeToon({
    color: MINT, glow: 1, doubleSide: true, shadow: false, uniforms,
    // Posts every 60 m or so, rails every 90 m, and a thin mesh between. The posts keep their spacing as it closes.
    surface: /* glsl */ `
      float around = atan(lp.z, lp.x) / 6.2831853, posts = exp2(floor(log2(uR * .105)));
      float a = fract(around * posts), b = fract(wp.y / 90.), px = 6. * distance(wp, cameraPosition) / 1000.;
      bool bar = a * 6.2831853 * uR / posts < 2.5 + px * .5 || b * 90. < 2. + px * .5;
      vec2 f = floor(gl_FragCoord.xy);
      if (!bar && mod(f.x + f.y * 2., 5.) > .5) discard;
      if (bar && mod(f.x + f.y, 2.) > .5 && wp.y > 700.) discard;
      col = mix(col, vec3(${[1, 3, 5].map((i) => (parseInt(RED.slice(i, i + 2), 16) / 255).toFixed(3)).join(', ')}), uHot);`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false; mesh.position.y = TALL / 2 - 60;
  return {
    root: mesh,
    set(radius: number, hot: boolean) { mesh.scale.set(radius, 1, radius); uniforms.uR.value = radius; uniforms.uHot.value = hot ? 1 : 0; },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
