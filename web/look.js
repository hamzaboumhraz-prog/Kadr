/* كادر — looks: the shot is rendered off-screen, then graded like a film image (or drawn like a pencil storyboard). */
const LOOKS = {
  none: { ar: 'طبيعي' }, pencil: { ar: 'رسم رصاص (ستوري بورد)' }, bw: { ar: 'أبيض وأسود' }, noir: { ar: 'نوار قاسٍ' },
  tealorange: { ar: 'برتقالي وتركوازي' }, warm: { ar: 'دافئ ذهبي' }, cool: { ar: 'بارد ليلي' }, bleach: { ar: 'باهت (بليتش)' }, vintage: { ar: 'فيلم قديم' }
};
const LOOK_ID = { none: 0, pencil: 1, bw: 2, noir: 3, tealorange: 4, warm: 5, cool: 6, bleach: 7, vintage: 8 };
const LK = { rts: new Map(), mat: null, sc: null, cam: null, t0: performance.now() };
function lookMat() {
  if (LK.mat) return LK.mat;
  LK.mat = new THREE.ShaderMaterial({
    uniforms: { tD: { value: null }, res: { value: new THREE.Vector2(1, 1) }, mode: { value: 0 }, grain: { value: 0 }, vig: { value: 0 }, seed: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tD; uniform vec2 res; uniform float mode, grain, vig, seed; varying vec2 vUv;
      #include <common>
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
      float lumL(vec2 uv){ vec3 c = texture2D(tD, uv).rgb; return 1.0 - exp(-dot(c, vec3(.299, .587, .114)) * 1.6); }
      vec3 sat(vec3 c, float s){ float l = dot(c, vec3(.299, .587, .114)); return mix(vec3(l), c, s); }
      void main(){
        vec4 src = texture2D(tD, vUv); gl_FragColor = vec4(src.rgb, 1.0);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
        vec3 c = gl_FragColor.rgb; float l = dot(c, vec3(.299, .587, .114)); int m = int(mode + .5);
        if (m == 1) {
          vec2 px = 1.0 / res; float tl = lumL(vUv + px * vec2(-1., 1.)), t = lumL(vUv + px * vec2(0., 1.)), tr = lumL(vUv + px * vec2(1., 1.)), ml = lumL(vUv + px * vec2(-1., 0.)), mr = lumL(vUv + px * vec2(1., 0.)), bl = lumL(vUv + px * vec2(-1., -1.)), b = lumL(vUv + px * vec2(0., -1.)), br = lumL(vUv + px * vec2(1., -1.));
          float gx = -tl - 2.*ml - bl + tr + 2.*mr + br, gy = -tl - 2.*t - tr + bl + 2.*b + br, e = smoothstep(.05, .32, length(vec2(gx, gy)));
          float tone = l < .22 ? .55 : l < .45 ? .74 : l < .7 ? .88 : 1.0; float hatch = (l < .45 && mod(gl_FragCoord.x + gl_FragCoord.y, 6.0) < 1.2) ? .82 : 1.0;
          vec3 paper = vec3(.965, .945, .9) * (0.97 + .03 * hash(floor(gl_FragCoord.xy / 2.)));
          c = paper * tone * hatch * (1.0 - e * .85);
        }
        else if (m == 2) c = vec3(l);
        else if (m == 3) { float k = smoothstep(.12, .82, l); c = vec3(k * k * (3. - 2. * k)); }
        else if (m == 4) { c = sat(c, 1.12); c = mix(c, c * vec3(.86, 1.02, 1.12), 1. - smoothstep(.15, .6, l)); c = mix(c, c * vec3(1.14, 1.0, .82), smoothstep(.45, .95, l)); }
        else if (m == 5) { c = sat(c, 1.05) * vec3(1.08, 1.0, .84); c = pow(c, vec3(.96)); }
        else if (m == 6) { c = sat(c, .8) * vec3(.82, .95, 1.15); c = pow(c, vec3(1.08)); }
        else if (m == 7) { c = mix(c, vec3(l), .55); c = (c - .5) * 1.22 + .5; }
        else if (m == 8) { c = sat(c, .55) * vec3(1.08, .98, .82) * .92 + vec3(.05, .04, .02); }
        if (vig > 0.0) { vec2 d = vUv - .5; c *= 1.0 - vig * smoothstep(.25, .8, length(d * vec2(res.x / res.y, 1.0)) ); }
        if (grain > 0.0) c += (hash(gl_FragCoord.xy * .7 + seed) - .5) * grain * (m == 1 ? .25 : 1.0);
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }`,
    depthTest: false, depthWrite: false
  });
  LK.sc = new THREE.Scene(); LK.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); LK.sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), LK.mat));
  return LK.mat;
}
function lookRT(rend, W, H) {
  let rt = LK.rts.get(rend);
  if (!rt) {
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true };
    rt = rend.capabilities.isWebGL2 && THREE.WebGLMultisampleRenderTarget ? new THREE.WebGLMultisampleRenderTarget(W, H, o) : new THREE.WebGLRenderTarget(W, H, o);
    if (rt.samples != null) rt.samples = 4; LK.rts.set(rend, rt);
  }
  if (rt.width !== W || rt.height !== H) rt.setSize(W, H);
  return rt;
}
function lookOn(S) { S = S || ST; const v = S.vis || {}; return (S.look && S.look !== 'none') || v.grain > 0 || v.vig > 0; }
/* render the shot, graded; restore() puts the on-screen viewport back */
function renderShot(rend, cam, w, h, restore, S) {
  S = S || ST; if (!lookOn(S)) { rend.render(scene, cam); return; }
  const pr = rend.getPixelRatio(), W = Math.max(2, Math.round(w * pr)), H = Math.max(2, Math.round(h * pr)), rt = lookRT(rend, W, H), M = lookMat(), v = S.vis || {};
  rend.setRenderTarget(rt); rend.clear(); rend.render(scene, cam); rend.setRenderTarget(null); if (restore) restore();
  M.uniforms.tD.value = rt.texture; M.uniforms.res.value.set(W, H); M.uniforms.mode.value = LOOK_ID[S.look] || 0; M.uniforms.grain.value = (v.grain || 0) * .12; M.uniforms.vig.value = v.vig || 0;
  M.uniforms.seed.value = RT.exporting ? (RT.t * 24 % 97) : ((performance.now() - LK.t0) / 41 | 0) % 97;
  rend.render(LK.sc, LK.cam);
}
function lookSection() {
  const v = ST.vis || {};
  return `<section><h3>شكل الصورة</h3><div class="chips">${Object.entries(LOOKS).map(([k, l]) => chip(l.ar, (ST.look || 'none') === k, `data-act="look" data-v="${k}"`)).join('')}</div>
  ${rng('حبيبات الفيلم', 'grain', 0, 1, .05, v.grain || 0, 'vis')}${rng('تعتيم الأطراف', 'vig', 0, 1, .05, v.vig || 0, 'vis')}
  <p class="note">يظهر في الكاميرا وفي الفيديو المصدَّر. «رسم رصاص» يحوّل اللقطات إلى ستوري بورد مرسوم.</p></section>`;
}
