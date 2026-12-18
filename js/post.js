'use strict';
/* Cinematic post-processing: two-level bloom, chromatic aberration, vignette, film grain, flash.
   The scene is rendered (tone-mapped, sRGB-encoded) into an off-screen target, then composited.
   If any shader fails to compile, post-processing switches itself off and the game renders directly. */

const Post = (function () {
  const T = THREE;
  let renderer = null, ok = false, W = 1, H = 1, pr = 1;
  let rtScene = null, rtA = null, rtB = null, rtC = null, rtD = null;
  let quadScene = null, quadCam = null, quad = null, mBright = null, mBlur = null, mComp = null, checked = false;

  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  function mat(frag, uniforms) {
    return new T.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
  }

  function init(r) {
    renderer = r;
    try {
      const isGL2 = r.capabilities.isWebGL2;
      const opts = { minFilter: T.LinearFilter, magFilter: T.LinearFilter, format: T.RGBAFormat, depthBuffer: true, stencilBuffer: false };
      rtScene = isGL2 && T.WebGLMultisampleRenderTarget ? new T.WebGLMultisampleRenderTarget(4, 4, opts) : new T.WebGLRenderTarget(4, 4, opts);
      if (isGL2 && rtScene.samples !== undefined) rtScene.samples = 4;
      rtScene.texture.encoding = T.sRGBEncoding;
      const small = { minFilter: T.LinearFilter, magFilter: T.LinearFilter, format: T.RGBAFormat, depthBuffer: false, stencilBuffer: false };
      rtA = new T.WebGLRenderTarget(4, 4, small); rtB = new T.WebGLRenderTarget(4, 4, small);
      rtC = new T.WebGLRenderTarget(4, 4, small); rtD = new T.WebGLRenderTarget(4, 4, small);

      mBright = mat(`
        uniform sampler2D tDiffuse; uniform float threshold; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float l = max(c.r, max(c.g, c.b));
          float k = smoothstep(threshold, threshold + 0.22, l);
          gl_FragColor = vec4(c * k, 1.0);
        }`, { tDiffuse: { value: null }, threshold: { value: 0.62 } });

      mBlur = mat(`
        uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
        void main(){
          vec3 s = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
          s += texture2D(tDiffuse, vUv + dir * 1.3846153846).rgb * 0.3162162162;
          s += texture2D(tDiffuse, vUv - dir * 1.3846153846).rgb * 0.3162162162;
          s += texture2D(tDiffuse, vUv + dir * 3.2307692308).rgb * 0.0702702703;
          s += texture2D(tDiffuse, vUv - dir * 3.2307692308).rgb * 0.0702702703;
          gl_FragColor = vec4(s, 1.0);
        }`, { tDiffuse: { value: null }, dir: { value: new T.Vector2() } });

      mComp = mat(`
        uniform sampler2D tScene; uniform sampler2D tBloom1; uniform sampler2D tBloom2;
        uniform float bloom; uniform float ca; uniform float ca2; uniform float grain; uniform float vig;
        uniform float time; uniform float split; uniform vec2 res; uniform vec3 flash; uniform float flashA;
        varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 uv = vUv;
          vec2 ctr = vec2(0.5);
          vec2 sc = vec2(1.0);
          if (split > 0.5) { ctr = vec2(uv.x < 0.5 ? 0.25 : 0.75, 0.5); sc = vec2(2.0, 1.0); }
          vec2 d = (uv - ctr) * sc;
          float rr = dot(d, d);
          float a = ca * (0.35 + rr * 2.2) + (uv.x < 0.5 ? ca2 : ca2);
          vec2 off = (uv - ctr) * a;
          vec3 col;
          col.r = texture2D(tScene, uv + off).r;
          col.g = texture2D(tScene, uv).g;
          col.b = texture2D(tScene, uv - off).b;
          vec3 b = texture2D(tBloom1, uv).rgb * 0.85 + texture2D(tBloom2, uv).rgb * 1.25;
          col += b * bloom;
          col = mix(col, flash, flashA);
          col *= clamp(1.0 - vig * rr * 1.35, 0.0, 1.0);
          col += (hash(uv * res + fract(time) * 97.0) - 0.5) * grain;
          float scan = 0.985 + 0.015 * sin(uv.y * res.y * 1.5);
          gl_FragColor = vec4(col * scan, 1.0);
        }`, {
        tScene: { value: null }, tBloom1: { value: null }, tBloom2: { value: null },
        bloom: { value: 1.0 }, ca: { value: 0.003 }, ca2: { value: 0.0 }, grain: { value: 0.045 }, vig: { value: 1.0 },
        time: { value: 0 }, split: { value: 0 }, res: { value: new T.Vector2(1, 1) },
        flash: { value: new T.Color(1, 1, 1) }, flashA: { value: 0 }
      });

      quadScene = new T.Scene();
      quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      quad = new T.Mesh(new T.PlaneGeometry(2, 2), mBright);
      quad.frustumCulled = false;
      quadScene.add(quad);
      ok = true;
    } catch (e) { ok = false; }
  }

  function resize(w, h, pixelRatio) {
    W = w; H = h; pr = pixelRatio;
    if (!ok) return;
    const fw = Math.max(4, Math.round(w * pr)), fh = Math.max(4, Math.round(h * pr));
    rtScene.setSize(fw, fh);
    rtA.setSize(Math.max(2, fw >> 1), Math.max(2, fh >> 1)); rtB.setSize(Math.max(2, fw >> 1), Math.max(2, fh >> 1));
    rtC.setSize(Math.max(2, fw >> 2), Math.max(2, fh >> 2)); rtD.setSize(Math.max(2, fw >> 2), Math.max(2, fh >> 2));
    mComp.uniforms.res.value.set(fw, fh);
  }

  function pass(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
  }

  /* Where the 3D views should render. null = straight to the screen. */
  function target() { return ok ? rtScene : null; }

  function finish(fx) {
    if (!ok) return;
    renderer.setScissorTest(false);
    // bright pass -> half res, blur; then quarter res, blur wider
    mBright.uniforms.tDiffuse.value = rtScene.texture;
    pass(mBright, rtA);
    mBlur.uniforms.tDiffuse.value = rtA.texture; mBlur.uniforms.dir.value.set(1 / rtA.width, 0); pass(mBlur, rtB);
    mBlur.uniforms.tDiffuse.value = rtB.texture; mBlur.uniforms.dir.value.set(0, 1 / rtA.height); pass(mBlur, rtA);
    mBlur.uniforms.tDiffuse.value = rtA.texture; mBlur.uniforms.dir.value.set(2 / rtA.width, 0); pass(mBlur, rtC);
    mBlur.uniforms.tDiffuse.value = rtC.texture; mBlur.uniforms.dir.value.set(0, 1 / rtC.height); pass(mBlur, rtD);
    mBlur.uniforms.tDiffuse.value = rtD.texture; mBlur.uniforms.dir.value.set(1.5 / rtC.width, 0); pass(mBlur, rtC);
    mBlur.uniforms.tDiffuse.value = rtC.texture; mBlur.uniforms.dir.value.set(0, 1.5 / rtC.height); pass(mBlur, rtD);
    const u = mComp.uniforms;
    u.tScene.value = rtScene.texture; u.tBloom1.value = rtA.texture; u.tBloom2.value = rtD.texture;
    u.bloom.value = fx.bloom; u.ca.value = fx.ca; u.grain.value = fx.grain; u.vig.value = fx.vig;
    u.time.value = fx.time; u.split.value = fx.split ? 1 : 0;
    u.flash.value.set(fx.flashColor || '#ffffff'); u.flashA.value = fx.flash || 0;
    renderer.setViewport(0, 0, W, H);
    pass(mComp, null);
    if (!checked) {
      checked = true;
      const progs = renderer.info.programs || [];
      if (progs.some(p => p.diagnostics && p.diagnostics.runnable === false)) {
        ok = false;
        if (window.console) console.warn('Post-processing disabled: shader failed to compile.');
      }
    }
  }

  return { init, resize, target, finish, enabled: () => ok };
})();
