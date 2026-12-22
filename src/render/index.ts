import {
  BasicDepthPacking, Camera, ColorManagement, DepthTexture, LinearSRGBColorSpace, Material, Matrix4, Mesh, MeshDepthMaterial, NearestFilter, NoToneMapping, Object3D, OrthographicCamera,
  PerspectiveCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, UnsignedIntType, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import type { GameRenderer, Settings } from '@/contracts';
import { createSky } from './sky';
import { light } from './toon';
export { makeToon } from './toon';

// Colours are used exactly as written in the design, with no conversion.
ColorManagement.enabled = false;
const NEAR_R = 260, FAR_R = 2600, SHADOW = 2048;

/** Low-resolution toon picture: shadows, sky, scene, then ink edges, dither and colour steps. The page scales it up with hard pixels. */
export function createRenderer(canvas: HTMLCanvasElement): GameRenderer {
  const gl = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  gl.outputColorSpace = LinearSRGBColorSpace; gl.toneMapping = NoToneMapping; gl.autoClear = false; gl.info.autoReset = false;
  const target = (w: number, h: number) => {
    const t = new WebGLRenderTarget(w, h, { minFilter: NearestFilter, magFilter: NearestFilter, format: RGBAFormat, type: UnsignedByteType });
    t.depthTexture = new DepthTexture(w, h, UnsignedIntType);
    return t;
  };
  const main = target(720, 405), small = target(210, 118), shadows = [target(SHADOW, SHADOW), target(SHADOW, SHADOW)];
  const cams = [new OrthographicCamera(-NEAR_R, NEAR_R, NEAR_R, -NEAR_R, 1, 3000), new OrthographicCamera(-FAR_R, FAR_R, FAR_R, -FAR_R, 1, 9000)];
  for (const c of cams) { c.layers.set(1); c.matrixAutoUpdate = true; }
  const depthMat = new MeshDepthMaterial({ depthPacking: BasicDepthPacking });
  depthMat.colorWrite = false;
  if (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0) for (const m of shadows) m.setSize(SHADOW / 2, SHADOW / 2);
  light.uShadow0.value = shadows[0].depthTexture; light.uShadow1.value = shadows[1].depthTexture;
  const sky = createSky(), skyScene = new Scene(), flat = new Camera();
  skyScene.add(sky.mesh);
  const post = new ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tC: { value: null as unknown }, tD: { value: null as unknown }, uPx: { value: new Vector2() }, uNF: { value: new Vector2(0.3, 16000) }, uFlash: { value: 0 }, uLevels: { value: 15 }, uFrame: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D tC, tD; uniform vec2 uPx, uNF; uniform float uFlash, uLevels, uFrame;
      float z(vec2 u){ float d = texture2D(tD, u).r; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
      float bayer(ivec2 p){ int x = p.x & 3, y = p.y & 3; int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[y * 4 + x]) + .5) / 16.; }
      void main(){
        vec4 c = texture2D(tC, vUv); float me = z(vUv); vec3 col = c.rgb;
        float ink = 0., crease = 0.;
        for (int i = 0; i < 4; i++) {
          vec2 o = i == 0 ? vec2(1,0) : i == 1 ? vec2(-1,0) : i == 2 ? vec2(0,1) : vec2(0,-1);
          vec4 k = texture2D(tC, vUv + o * uPx); float d = z(vUv + o * uPx);
          // The line sits just outside the nearer shape, so small far jets keep all their pixels.
          if (abs(k.a - c.a) > .002 && k.a > .002 && d < me) ink = 1.;
          if (c.a > .002 && abs(k.a - c.a) < .002 && me - d > .9 + me * .02 && me < 400.) ink = max(ink, .75);
          if (c.a < .002 && k.a < .002 && me < 3000. && me - d > 6. + me * .09) crease = 1.;
        }
        col = mix(col, col * vec3(.62, .56, .72), crease * .6);
        col = mix(col, vec3(.110, .090, .188), ink);
        float l = dot(col, vec3(.3, .59, .11)); col = mix(vec3(l), col, 1.04);
        col = mix(col, vec3(1., .95, .82), uFlash);
        float b = bayer(ivec2(gl_FragCoord.xy));
        col = floor(clamp(col, 0., 1.) * uLevels + b) / uLevels;
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const quad = new Scene(); { const m = new Mesh(new PlaneGeometry(2, 2), post); m.frustumCulled = false; quad.add(m); }

  let size: Settings['pixels'] = 'fine', css = { w: 1440, h: 810 }, flash = 0, soft = false, frame = 0, ms = 16, then = performance.now(), shadowsOn = true, slow = 0, steady = 0, before = 0, capped = false, last = 0, fpsCap = 0, inset = { x: 0, y: 0 }, goggles = false, shed = false;
  /** Phones draw fewer pixels and smaller shadows, and give shadows up sooner. */
  const phone = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
  let touched = false;
  const layout = () => {
    const portrait = css.h > css.w, ht = phone ? (size === 'fine' && !shed ? 240 : 195) : size === 'fine' && !shed ? 405 : 270, w = Math.max(2, Math.round((ht * css.w) / Math.max(1, css.h)));
    let W = portrait ? ht : w, H = portrait ? Math.round((ht * css.h) / css.w) : ht;
    if (goggles) { W = 960; H = 540; }
    gl.setPixelRatio(1); gl.setSize(W, H, false);
    main.setSize(W, H); // The missile cam is 512 x 288 at 32, 32 from the top right of the 1440 x 810 stage, which is centred in the window.
    const k = Math.min(css.w / 1440, css.h / 810), px = W / css.w, stageR = (css.w + 1440 * k) / 2, stageT = (css.h - 810 * k) / 2;
    // On touch it is smaller and sits below the buttons: 384 x 216, 128 down. missile.ts and touch.ts use the same numbers.
    const [iw, ih, top] = touched ? [384, 216, 128] : [512, 288, 32];
    small.setSize(Math.round(iw * k * px), Math.round(ih * k * px));
    inset = { x: Math.round((stageR - (iw + 32) * k) * px), y: H - Math.round((stageT + top * k) * px) - small.height };
    post.uniforms.uLevels.value = 15;
  };
  const dir = new Vector3(), at = new Vector3(), fwd = new Vector3(), bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const castFrom = (scene: Scene, i: number, eye: Vector3, r: number) => {
    const c = cams[i], back = i ? 5000 : 1500, texel = (2 * r) / shadows[i].width;
    c.position.copy(eye).addScaledVector(dir, back); c.up.set(0, 1, 0); c.lookAt(eye); c.updateMatrixWorld();
    // Snap to whole shadow pixels so edges do not crawl as you fly.
    at.set(0, 0, 0).applyMatrix4(c.matrixWorldInverse);
    const dx = at.x - Math.round(at.x / texel) * texel, dy = at.y - Math.round(at.y / texel) * texel;
    c.translateX(dx); c.translateY(dy); c.updateMatrixWorld();
    scene.overrideMaterial = depthMat;
    gl.setRenderTarget(shadows[i]); gl.clear(true, true, false); gl.render(scene, c);
    scene.overrideMaterial = null;
    light[i ? 'uShadowM1' : 'uShadowM0'].value.copy(bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  };
  /** Anything with a toon material casts a shadow unless it says not to. */
  const mark = (scene: Scene) => scene.traverse((o: Object3D) => {
    const m = (o as Mesh).material as Material | undefined;
    if (!m || o.userData.marked) return;
    o.userData.marked = true;
    if (!Array.isArray(m) && m.userData.shadow) o.layers.enable(1);
  });
  const draw = (scene: Scene, cam: PerspectiveCamera, to: WebGLRenderTarget) => {
    cam.aspect = to.width / to.height; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    gl.setRenderTarget(to); gl.clear(true, true, false);
    sky.u.uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); sky.u.uEye.value.setFromMatrixPosition(cam.matrixWorld);
    gl.render(skyScene, flat);
    gl.render(scene, cam);
  };
  const finish = (from: WebGLRenderTarget, cam: PerspectiveCamera, x: number, y: number) => {
    post.uniforms.tC.value = from.texture; post.uniforms.tD.value = from.depthTexture;
    post.uniforms.uPx.value.set(1 / from.width, 1 / from.height); post.uniforms.uNF.value.set(cam.near, cam.far);
    gl.setRenderTarget(null); gl.setViewport(x, y, from.width, from.height); gl.render(quad, flat);
  };
  return {
    render(a, cam2) {
      const now = performance.now();
      if (fpsCap && now - last < 1000 / fpsCap - 2) return;
      last = now;
      const dt = Math.min(100, now - then);
      then = now; ms += (dt - ms) * 0.05; frame++;
      light.uTime.value = (light.uTime.value + dt / 1000) % 4096;
      flash *= Math.exp(-dt / 70); if (flash < 0.01) flash = 0;
      post.uniforms.uFlash.value = flash;
      const touch = document.documentElement.dataset.input === 'touch';
      if (touch !== touched) { touched = touch; layout(); }
      // Late frames for two seconds turn shadows off, two more draw fewer pixels. It stays that way until the settings change.
      slow = !capped && ms > (fpsCap && fpsCap < 60 ? 40 : 24) ? slow + dt : 0;
      // Phones saving battery hold the page at 30 frames a second. If drawing less changes nothing, that is why: put it all back.
      if (shed && !capped && (steady += dt) > 2000) { capped = true; if (ms > before * 0.88 && before < 36) { shadowsOn = true; shed = false; slow = 0; layout(); } }
      if (slow > 2000 && !(globalThis as { keepQuality?: boolean }).keepQuality) { slow = 0; if (shadowsOn) { shadowsOn = false; before = ms; } else if (!shed && !goggles) { shed = true; steady = 0; layout(); } }
      light.uShadowOn.value = shadowsOn ? 1 : 0;
      gl.info.reset();
      if (frame % 15 === 1 || frame < 4) mark(a.scene);
      if (shadowsOn) {
        a.camera.updateMatrixWorld(); a.camera.getWorldDirection(fwd);
        dir.copy(light.uSun.value);
        castFrom(a.scene, 0, at.clone().setFromMatrixPosition(a.camera.matrixWorld).addScaledVector(fwd, NEAR_R * 0.7), NEAR_R);
        if (frame % (phone ? 15 : 6) === 1) castFrom(a.scene, 1, at.clone().setFromMatrixPosition(a.camera.matrixWorld).addScaledVector(fwd, FAR_R * 0.6), FAR_R);
      }
      draw(a.scene, a.camera, main);
      if (cam2) draw(cam2.scene, cam2.camera, small);
      finish(main, a.camera, 0, 0);
      if (cam2) finish(small, cam2.camera, inset.x, inset.y);
      gl.setViewport(0, 0, main.width, main.height);
    },
    resize(w, h) { css = { w, h }; layout(); },
    apply(s) { size = s.pixels; soft = s.flash === 'soft'; fpsCap = s.fps; shadowsOn = true; shed = capped = false; slow = 0; layout(); },
    setGoggles(on) { goggles = on; layout(); },
    setLook(l, night) {
      sky.set(l);
      light.uSun.value.set(...l.sunDir).normalize(); light.uSunCol.value.set(l.sun).multiplyScalar(l.sunPower);
      light.uShade.value.set(l.shade); light.uFog.value.set(l.fog); light.uFogR.value.set(l.fogNear, l.fogFar); light.uNight.value = night ? 1 : 0;
      frame = 0;
    },
    setLamps(l) {
      light.uLampN.value = Math.min(8, l.length);
      l.slice(0, 8).forEach((p, i) => { light.uLampP.value[i].set(p.pos.x, p.pos.y, p.pos.z, p.range); const n = parseInt(p.colour.slice(1), 16); light.uLampC.value[i].set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255).multiplyScalar(p.power); });
    },
    flash(a) { flash = Math.min(soft ? 0.25 : 0.8, Math.max(flash, a)); },
    stats: () => ({ ms, w: main.width, h: main.height, calls: gl.info.render.calls, triangles: gl.info.render.triangles }),
    dispose() { gl.dispose(); },
  };
}
