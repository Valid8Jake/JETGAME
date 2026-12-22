import { Color, DoubleSide, FrontSide, Matrix4, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import type { ToonOptions } from '@/contracts';

/** One set of light values shared by every toon material, so setting the map's look is one write. */
export const light = {
  uSun: { value: new Vector3(0, 1, 0) }, uSunCol: { value: new Color(1, 1, 1) }, uShade: { value: new Color(0.3, 0.25, 0.5) },
  uFog: { value: new Color(1, 1, 1) }, uFogR: { value: new Vector2(1500, 9000) }, uTime: { value: 0 }, uNight: { value: 0 },
  uShadow0: { value: null as unknown }, uShadow1: { value: null as unknown }, uShadowM0: { value: new Matrix4() }, uShadowM1: { value: new Matrix4() }, uShadowOn: { value: 1 },
  uLampP: { value: Array.from({ length: 8 }, () => new Vector4()) }, uLampC: { value: Array.from({ length: 8 }, () => new Vector3()) }, uLampN: { value: 0 },
};
export const NOISE = /* glsl */ `
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=mat2(1.6,-1.2,1.2,1.6)*p; a*=.5; } return s/.9375; }
`;
/** Shadow lookups and lamps. Used by toon and terrain. */
export const LIGHT = /* glsl */ `
uniform vec3 uSun, uSunCol, uShade, uFog; uniform vec2 uFogR; uniform float uTime, uNight, uShadowOn;
uniform sampler2D uShadow0, uShadow1; uniform mat4 uShadowM0, uShadowM1;
uniform vec4 uLampP[8]; uniform vec3 uLampC[8]; uniform int uLampN;
float shadowIn(sampler2D m, vec3 p, float bias){ return step(p.z - bias, texture2D(m, p.xy).r); }
float sunlit(vec3 wp, vec3 n){
  if (uShadowOn < .5) return 1.;
  float slope = 1. - clamp(dot(n, uSun), 0., 1.);
  vec3 p = (uShadowM0 * vec4(wp + n * (.1 + .6 * slope), 1.)).xyz;
  if (all(greaterThan(p, vec3(.01))) && all(lessThan(p, vec3(.99)))) return shadowIn(uShadow0, p, .0006 + .0012 * slope);
  p = (uShadowM1 * vec4(wp + n * (2. + 7. * slope), 1.)).xyz;
  if (all(greaterThan(p, vec3(.01))) && all(lessThan(p, vec3(.99)))) return shadowIn(uShadow1, p, .003 + .006 * slope);
  return 1.;
}
/** Four hard steps of light, then shade in the map's purple or blue. Never black. */
vec3 toonLight(vec3 col, vec3 n, vec3 wp, float glow, float rim){
  float d = dot(n, uSun) * sunlit(wp, n);
  float s = d > .72 ? 1. : d > .38 ? .8 : d > .08 ? .5 : 0.;
  vec3 dark = col * (uShade * (1.02 + .22 * n.y) + .06);
  vec3 lit = min(col * uSunCol, vec3(1.));
  vec3 c = mix(dark, lit, s);
  vec3 v = normalize(cameraPosition - wp);
  float edge = 1. - max(dot(n, v), 0.);
  c += rim * step(.72, edge) * uSunCol * .22 * (.4 + s);
  for (int i = 0; i < 8; i++) { if (i >= uLampN) break;
    vec3 l = uLampP[i].xyz - wp; float r = length(l) / uLampP[i].w;
    float k = max(0., 1. - r) * max(0., dot(n, normalize(l))); c += col * uLampC[i] * (floor(k * 5. + .5) / 5.); }
  return mix(c, col * 1.15, glow);
}
vec3 addFog(vec3 c, vec3 wp){
  float d = distance(wp, cameraPosition);
  float f = smoothstep(uFogR.x, uFogR.y, d); f = 1. - (1. - f) * (1. - f * .35);
  return mix(c, uFog, clamp(f, 0., 1.) * .93);
}
`;
/** The one material for everything solid that is not ground: jets, trees, buildings, gates. */
export function makeToon(o: ToonOptions): ShaderMaterial {
  const m = new ShaderMaterial({
    side: o.doubleSide ? DoubleSide : FrontSide,
    vertexColors: !!o.vertexColors,
    uniforms: { ...light, uColor: { value: new Color(o.color ?? '#ffffff') }, uId: { value: (o.id ?? 0) / 255 }, uGlow: { value: o.glow ?? 0 }, uRim: { value: o.rim ?? 0 }, ...o.uniforms },
    vertexShader: /* glsl */ `
      varying vec3 vN, vW, vL, vC; uniform float uTime;
      ${o.uniforms ? Object.keys(o.uniforms).map((k) => declare(k, o.uniforms![k].value)).join('\n') : ''}
      void main(){
        vC = vec3(1.);
        #ifdef USE_COLOR
          vC *= color;
        #endif
        vec4 p = vec4(position, 1.); vec3 nn = normal; vec3 origin = vec3(0.);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; mat3 im = mat3(instanceMatrix);
          nn = im * (nn / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]))); origin = instanceMatrix[3].xyz;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vC *= instanceColor;
        #endif
        vL = position; origin = (modelMatrix * vec4(origin, 1.)).xyz;
        vec3 wp = (modelMatrix * p).xyz;
        ${o.vertex ?? ''}
        vW = wp; vN = mat3(modelMatrix) * nn;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN, vW, vL, vC; uniform vec3 uColor; uniform float uId, uGlow, uRim;
      ${o.uniforms ? Object.keys(o.uniforms).map((k) => declare(k, o.uniforms![k].value)).join('\n') : ''}
      ${NOISE} ${LIGHT}
      void main(){
        vec3 n = ${o.flat ? 'normalize(cross(dFdx(vW), dFdy(vW)))' : 'normalize(vN) * (gl_FrontFacing ? 1. : -1.)'};
        vec3 col = uColor * vC, lp = vL, wp = vW; float glow = uGlow;
        ${o.surface ?? ''}
        gl_FragColor = vec4(addFog(toonLight(col, n, wp, glow, uRim), wp), uId);
      }`,
  });
  m.userData.shadow = o.shadow ?? true;
  m.userData.vertex = o.vertex;
  return m;
}
function declare(k: string, v: unknown): string {
  if (k in light) return '';
  const t = typeof v === 'number' ? 'float' : v instanceof Color || v instanceof Vector3 ? 'vec3' : v instanceof Vector2 ? 'vec2' : v instanceof Vector4 ? 'vec4' : v instanceof Matrix4 ? 'mat4' : 'sampler2D';
  return `uniform ${t} ${k};`;
}
