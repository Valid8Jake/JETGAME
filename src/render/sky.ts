import { Color, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import type { MapLook } from '@/contracts';
import { light, NOISE } from './toon';
/** Banded sunset sky, sun disc with stepped halo, wisps overhead and a cloud bank on the horizon. */
export function createSky() {
  const u = {
    uInv: { value: new Matrix4() }, uS0: { value: new Color() }, uS1: { value: new Color() }, uS2: { value: new Color() }, uS3: { value: new Color() },
    uLight: { value: new Color() }, uDark: { value: new Color() }, uCover: { value: new Vector3(0.5, 0.5, 0.05) }, uEye: { value: new Vector3() },
    uSun: light.uSun, uSunCol: { value: new Color() }, uTime: light.uTime, uNight: light.uNight, uFog: light.uFog,
  };
  const mat = new ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: u,
    vertexShader: `varying vec3 vD; uniform mat4 uInv; void main(){ vec4 a = uInv * vec4(position.xy, 1., 1.); vD = a.xyz / a.w; gl_Position = vec4(position.xy, 1., 1.); }`,
    fragmentShader: /* glsl */ `varying vec3 vD; uniform vec3 uS0,uS1,uS2,uS3,uLight,uDark,uSun,uSunCol,uCover,uEye,uFog; uniform float uTime,uNight;
      ${NOISE}
      void main(){
        vec3 d = normalize(vD - uEye); float y = max(d.y, 0.);
        float ang = acos(clamp(dot(d, uSun), -1., 1.));
        // Gentle bands in the gradient, stepped rings round the sun.
        float g = y + .05 * (vnoise(d.xz * 2.) - .5); float t = mix(g, floor(g * 22.) / 22., .75);
        vec3 c = t < .16 ? mix(uS0, uS1, t / .16) : t < .42 ? mix(uS1, uS2, (t - .16) / .26) : mix(uS2, uS3, min(1., (t - .42) / .4));
        float halo = floor(clamp(1. - ang / .85, 0., 1.) * 9.) / 9.;
        c = mix(c, uSunCol, halo * halo * .85 * (1. - uNight));
        c = mix(c, vec3(1., .93, .78), smoothstep(uCover.z * 1.55, uCover.z * 1.5, ang) * .55);
        c = mix(c, vec3(1., .97, .86), smoothstep(uCover.z * 1.02, uCover.z, ang));
        // Long wisps overhead.
        vec2 p = d.xz / (y + .22); vec2 w = vec2(p.x * .55 + p.y * .8, -p.x * .8 + p.y * .55);
        float s = fbm(vec2(w.x * .7 + uTime * .002, w.y * 7.) + fbm(w * 1.1) * .9);
        float gate = smoothstep(.42, .66, fbm(vec2(w.x * .8, w.y * 1.7) + 7.)) * smoothstep(.12, .3, y);
        float wisp = smoothstep(1. - uCover.x * .62, 1.04 - uCover.x * .5, s * .55 + gate * .42);
        c = mix(c, uLight, floor(wisp * 4. + .5) / 4. * .82);
        // Cloud bank on the horizon: bright tops, dark bellies.
        // Noise on a ring round the eye, so the bank has no seam.
        vec2 ring = normalize(d.xz); 
        float top = .05 + .17 * fbm(ring * 3.4 + uTime * .001 + 5.) * uCover.y * 1.6;
        float body = fbm(ring * 7. + vec2(0., y * 26.) + uTime * .004);
        float in1 = step(y + (body - .5) * .06, top);
        float lit = step(.5, (fbm(ring * 6. + vec2(y * 9., y * 30.) + 2.) * .7 + vnoise(ring * 34. + vec2(0., y * 60.)) * .3) + (y / top - .55) * .35);
        c = mix(c, mix(uDark, uLight, lit), in1 * step(.01, uCover.y) * .96);
        c = mix(c, uFog, smoothstep(.035, .0, d.y) * .75);
        if (uNight > .5) { vec2 st = floor(d.xz / (y + .3) * 90.); c += step(.996, hash(st)) * smoothstep(.06, .3, y) * .7; }
        gl_FragColor = vec4(c, 0.);
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  return {
    mesh, u,
    set(l: MapLook) {
      u.uS0.value.set(l.sky[0]); u.uS1.value.set(l.sky[1]); u.uS2.value.set(l.sky[2]); u.uS3.value.set(l.sky[3]);
      u.uLight.value.set(l.cloudLight); u.uDark.value.set(l.cloudDark); u.uSunCol.value.set(l.sun); u.uCover.value.set(l.wisps, l.bank, l.sunSize);
    },
  };
}
