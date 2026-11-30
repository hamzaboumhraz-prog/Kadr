'use strict';
/* كادر — الجسم الواقعي.
   مكتبة أساس واحدة (جسم MakeHuman، رخصة CC0) تُعاد تشكيلها بالقياسات: الجنس، البنية، الكتفان، الخصر، الورك، البطن، طول الساقين، شكل الرأس.
   ثم تُلبس ملابس وشعرًا ولحية من طبقات تلتصق بالجسم وتتبع حركته، وتُربط عظامها بنفس مفاصل شخصيات كادر،
   فتمشي وتجلس وتشير وتتكلم بكل حركات التطبيق دون أي ملف حركة. */
const REAL = { ready: false, loading: null, H: null, B: null, base: (() => { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : ''; })() };
function realLoad() {
  if (REAL.ready) return Promise.resolve(true);
  return REAL.loading || (REAL.loading = Promise.all([fetch(REAL.base + 'real/mh.json').then(r => r.json()), fetch(REAL.base + 'real/mh.bin').then(r => r.arrayBuffer())])
    .then(([H, B]) => { REAL.H = H; REAL.B = B; REAL.ready = true; REAL.T = {}; H.targets.forEach(t => REAL.T[t.k] = t); return true; })
    .catch(e => { console.warn('real body', e); REAL.loading = null; return false; }));
}
/* the shape: MakeHuman's macro mix (sex × muscle × weight) plus measurement targets */
function realShape(s) {
  const g = s.sex === 'f' ? 0 : s.sex === 'm' ? 1 : (typeof FEM !== 'undefined' && FEM[s.type] ? 0 : 1), m = s.mh || {};
  const mus = Math.max(0, Math.min(1, m.muscle != null ? m.muscle : .5)), wt = Math.max(0, Math.min(1, m.weight != null ? m.weight : .5 + ((s.build || 1) - 1) * 1.15));
  const tri = v => v < .5 ? { min: 1 - v / .5, average: v / .5, max: 0 } : { min: 0, average: 1 - (v - .5) / .5, max: (v - .5) / .5 };
  const M = tri(mus), Wt = tri(wt), w = {};
  [['female', 1 - g], ['male', g]].forEach(([sx, sw]) => { for (const a in M) for (const b in Wt) { const k = sw * M[a] * Wt[b]; if (k > 1e-4) w[`u-${sx}-${a}m-${b}w`] = k; } });
  const pm = (name, v) => { if (!v) return; w[name + (v > 0 ? '-incr' : '-decr')] = Math.min(1, Math.abs(v)); };
  pm('shoulder-dist', m.shoulders); pm('waist-circ', m.waist); pm('hips-circ', m.hips); pm('bust-circ', m.bust); pm('upperarm-circ', m.arms); pm('thigh-circ', m.thighs);
  pm('neck-circ', m.neck); pm('upperleg-height', m.legs); pm('lowerleg-height', m.legs); pm('napetowaist-dist', m.torso); pm('belly', m.belly); pm('headfat', m.face);
  if (m.head && REAL.T['head-' + m.head]) w['head-' + m.head] = .8;
  return w;
}
function realMix(w) {
  const H = REAL.H, B = REAL.B, n = H.n, P = new Float32Array(B, H.pos, n * 3).slice();
  for (const k in w) { const t = REAL.T[k]; if (!t || !t.n) continue; const I = new Uint16Array(B, t.i, t.n), Dd = new Int16Array(B, t.d, t.n * 3), f = w[k] * H.q;
    for (let j = 0; j < t.n; j++) { const v = I[j] * 3; P[v] += Dd[j * 3] * f; P[v + 1] += Dd[j * 3 + 1] * f; P[v + 2] += Dd[j * 3 + 2] * f; } }
  return P;
}
const _rv = new THREE.Vector3();
function realJoint(P, name) { const L = REAL.H.joints[name]; let x = 0, y = 0, z = 0; for (const i of L) { x += P[i * 3]; y += P[i * 3 + 1]; z += P[i * 3 + 2]; } return new THREE.Vector3(x / L.length, y / L.length, z / L.length); }

function makeRealHuman(s) {
  const H = REAL.H, B = REAL.B, n = H.n, GR = H.groups, gi = k => GR.indexOf(k);
  const P = realMix(realShape(s));
  const BI = new Uint8Array(B, H.bi, n * 4), BW = new Uint8Array(B, H.bw, n * 4);
  const fq = name => { const f = H.faces[name]; return new Uint16Array(B, f.off, f.n * 4); }, fuv = name => { const f = H.faces[name]; return new Uint16Array(B, f.uv, f.n * 4); }, VT = new Float32Array(B, H.vt, H.nvt * 2);
  const BODY = fq('body');
  /* real height, feet on the floor */
  let y0 = 1e9, y1 = -1e9; for (let i = 0; i < BODY.length; i++) { const y = P[BODY[i] * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const k = (s.h || 175) / 100 / (y1 - y0); for (let i = 0; i < n; i++) { P[i * 3] *= k; P[i * 3 + 1] = (P[i * 3 + 1] - y0) * k; P[i * 3 + 2] *= k; }
  const J = {}; ['hipL', 'hipR', 'spine', 'neck', 'head', 'jaw', 'lidL', 'lidR', 'browL', 'browR', 'cornerL', 'cornerR', 'eyeL', 'eyeR', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR', 'kneeL', 'kneeR', 'ankL', 'ankR', 'headTop'].forEach(q => J[q] = realJoint(P, q));
  const fem = s.sex === 'f', acc = s.acc || {}, dom = i => GR[BI[i * 4]];
  /* vertex normals of the body, for the layers that sit on it */
  const NR = new Float32Array(n * 3), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  const addN = (a, b, c) => { va.fromArray(P, a * 3); vb.fromArray(P, b * 3).sub(va); vc.fromArray(P, c * 3).sub(va); vb.cross(vc); for (const q of [a, b, c]) { NR[q * 3] += vb.x; NR[q * 3 + 1] += vb.y; NR[q * 3 + 2] += vb.z; } };
  for (const name of ['body', 'helper-skirt']) { const F = fq(name); for (let i = 0; i < F.length; i += 4) { addN(F[i], F[i + 1], F[i + 2]); addN(F[i], F[i + 2], F[i + 3]); } }
  for (let i = 0; i < n; i++) { va.fromArray(NR, i * 3).normalize(); va.toArray(NR, i * 3); }

  /* ---- skeleton: Kadr's joints, each a bone with no rest rotation, so Kadr's pose numbers drive it unchanged ---- */
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const bone = (par, at, from, name) => { const b = new THREE.Bone(); b.name = name || ''; b.position.copy(at).sub(from); par.add(b); return b; };
  const O = new THREE.Vector3(), hipC = J.hipL.clone().add(J.hipR).multiplyScalar(.5); hipC.x = 0;
  const pelvis = bone(body, hipC, O, 'pelvis'), spine = bone(pelvis, J.spine, hipC, 'spine'), neck = bone(spine, J.neck, J.spine, 'neck'), head = bone(neck, J.head, J.neck, 'head');
  const jaw = bone(head, J.jaw, J.head, 'jaw'), lidL = bone(head, J.lidL, J.head), lidR = bone(head, J.lidR, J.head), browL = bone(head, J.browL, J.head), browR = bone(head, J.browR, J.head), cornerL = bone(head, J.cornerL, J.head), cornerR = bone(head, J.cornerR, J.head);
  const arm = (sd) => { const sh = bone(spine, J['sh' + sd], J.spine, 'shoulder' + sd), ua = bone(sh, J['sh' + sd], J['sh' + sd], 'upperarm' + sd), fix = bone(ua, J['el' + sd], J['sh' + sd]), el = bone(fix, J['el' + sd], J['el' + sd], 'elbow' + sd), fa = bone(el, J['el' + sd], J['el' + sd], 'forearm' + sd); const hand = new THREE.Object3D(); hand.position.copy(J['wr' + sd]).sub(J['el' + sd]); fa.add(hand); return { sh, ua, fix, el, fa, hand }; };
  const leg = (sd) => { const th = bone(pelvis, J['hip' + sd], hipC, 'thigh' + sd), sh = bone(th, J['knee' + sd], J['hip' + sd], 'shin' + sd); return { th, sh }; };
  const AL = arm('L'), AR = arm('R'), LL = leg('L'), LR = leg('R');
  const map = { pelvis, spine, neck, head, jaw, lidL, lidR, browL, browR, cornerL, cornerR, uaL: AL.ua, faL: AL.fa, uaR: AR.ua, faR: AR.fa, thL: LL.th, shL: LL.sh, thR: LR.th, shR: LR.sh };
  const bones = GR.map(g => map[g]);
  root.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones);

  /* ---- geometry builders ---- */
  const geo = (fname, off, keep, jitter, taper) => {
    const faces = fq(fname), fT = fuv(fname), used = new Map(), pos = [], nor = [], si = [], sw = [], idx = [], uv = [];
    const vid = (v, t) => { const key = v * 65536 + t; let j = used.get(key); if (j !== undefined) return j; j = used.size; used.set(key, j); uv.push(VT[t * 2], VT[t * 2 + 1]); let d = typeof off === 'function' ? off(v) : off; if (jitter) d += (Math.sin(v * 12.9898) * 43758.5453 % 1) * jitter; if (taper && !taper(v)) d *= .12;
      pos.push(P[v * 3] + NR[v * 3] * d, P[v * 3 + 1] + NR[v * 3 + 1] * d, P[v * 3 + 2] + NR[v * 3 + 2] * d); nor.push(NR[v * 3], NR[v * 3 + 1], NR[v * 3 + 2]);
      for (let c = 0; c < 4; c++) { si.push(BI[v * 4 + c]); sw.push(BW[v * 4 + c] / 255); } return j; };
    for (let i = 0; i < faces.length; i += 4) { const q = [faces[i], faces[i + 1], faces[i + 2], faces[i + 3]]; if (keep && !keep(q)) continue; const a = vid(q[0], fT[i]), b = vid(q[1], fT[i + 1]), c = vid(q[2], fT[i + 2]), d = vid(q[3], fT[i + 3]); idx.push(a, b, c, a, c, d); }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const skinned = (g, m, name) => { if (!g) return null; m.skinning = true; /* three r128 needs this for bones to move the mesh */ const sm = new THREE.SkinnedMesh(g, m); sm.name = name; sm.castShadow = sm.receiveShadow = true; sm.frustumCulled = false; root.add(sm); sm.bind(skel, sm.matrixWorld); return sm; };
  const all = f => q => q.every(f), any = f => q => q.some(f);
  const soft = (f, d, jit, mat, name) => skinned(geo('body', d, any(f), jit, f), mat, name);
  /* paint in the body's UV space: every pixel learns the 3D point it covers, so masks drawn in 3D come out smooth */
  const paint = (size, fname, keep, fn, fill) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const g2 = cv.getContext('2d'); if (fill) { g2.fillStyle = fill; g2.fillRect(0, 0, size, size); }
    const img = g2.getImageData(0, 0, size, size), d = img.data, F = fq(fname), T = fuv(fname), out = [0, 0, 0, 0];
    const tri = (a, b, c, ta, tb, tc) => {
      const x0 = VT[ta * 2] * size, y0 = (1 - VT[ta * 2 + 1]) * size, x1 = VT[tb * 2] * size, y1 = (1 - VT[tb * 2 + 1]) * size, x2 = VT[tc * 2] * size, y2 = (1 - VT[tc * 2 + 1]) * size;
      const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(den) < 1e-9) return;
      const mnx = Math.max(0, Math.floor(Math.min(x0, x1, x2) - 1)), mxx = Math.min(size - 1, Math.ceil(Math.max(x0, x1, x2) + 1)), mny = Math.max(0, Math.floor(Math.min(y0, y1, y2) - 1)), mxy = Math.min(size - 1, Math.ceil(Math.max(y0, y1, y2) + 1));
      for (let py = mny; py <= mxy; py++) for (let px = mnx; px <= mxx; px++) {
        const X0 = px + .5, Y0 = py + .5, w0 = ((y1 - y2) * (X0 - x2) + (x2 - x1) * (Y0 - y2)) / den, w1 = ((y2 - y0) * (X0 - x2) + (x0 - x2) * (Y0 - y2)) / den, w2 = 1 - w0 - w1, e = -1.2 / Math.sqrt(Math.abs(den));
        if (w0 < e || w1 < e || w2 < e) continue;
        const x = P[a * 3] * w0 + P[b * 3] * w1 + P[c * 3] * w2, y = P[a * 3 + 1] * w0 + P[b * 3 + 1] * w1 + P[c * 3 + 1] * w2, z = P[a * 3 + 2] * w0 + P[b * 3 + 2] * w1 + P[c * 3 + 2] * w2;
        if (!fn(x, y, z, out)) continue; const o = (py * size + px) * 4; d[o] = out[0]; d[o + 1] = out[1]; d[o + 2] = out[2]; d[o + 3] = out[3];
      }
    };
    for (let i = 0; i < F.length; i += 4) { const q = [F[i], F[i + 1], F[i + 2], F[i + 3]]; if (keep && !keep(q)) continue; tri(F[i], F[i + 1], F[i + 2], T[i], T[i + 1], T[i + 2]); tri(F[i], F[i + 2], F[i + 3], T[i], T[i + 2], T[i + 3]); }
    g2.putImageData(img, 0, 0); const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding; tx.anisotropy = 4; return tx;
  }; /* hair: soft edges that melt into the skin */
  const Y = v => P[v * 3 + 1], X = v => P[v * 3], Z = v => P[v * 3 + 2];

  /* landmarks */
  let mouthY = J.cornerL.y; const eyeY = (J.eyeL.y + J.eyeR.y) / 2, browY = (J.browL.y + J.browR.y) / 2, headZ = J.head.z, faceZ = (J.eyeL.z + J.eyeR.z) / 2;
  const shirtBot = hipC.y + .05 * (s.h || 175) / 175, ankY = (J.ankL.y + J.ankR.y) / 2, kneeY = (J.kneeL.y + J.kneeR.y) / 2, shY = (J.shL.y + J.shR.y) / 2;
  /* the chin tip and the mouth line, read from the face's own profile */
  let chinY = 1e9; for (let i = 0; i < BODY.length; i++) { const v = BODY[i]; if (Math.abs(X(v)) < .006 && Z(v) > faceZ - .015 && Y(v) < eyeY - .05 && Y(v) > J.neck.y - .03) chinY = Math.min(chinY, Y(v)); }
  if (chinY > 1e8) chinY = J.jaw.y - .07; mouthY = eyeY - .58 * (eyeY - chinY);

  /* ---- skin, lips and eyebrows painted on the body ---- */
  const skinC = new THREE.Color(s.skin || '#c99a74'), lipC = skinC.clone().lerp(new THREE.Color('#a8463f'), fem ? .45 : .28), browC = new THREE.Color(s.hairC || '#2b1d14');
  const bodyG = geo('body', 0);
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, cc = new THREE.Color(), sC = skinC.clone().convertLinearToSRGB(), lC = lipC.clone().convertLinearToSRGB(), hC = browC.clone().convertLinearToSRGB();
  const headFace = q => q.some(v => Y(v) > J.neck.y - .02);
  const skinTex = paint(1024, 'body', headFace, (x, y, z, o) => {
    cc.copy(sC); const ax = Math.abs(x), front = z > faceZ - .03, dy = y - mouthY;
    if (front && Math.abs(dy) < .009 && ax < .026) cc.lerp(lC, (1 - sm(.0055, .009, Math.abs(dy + (ax * ax * 3)))) * (1 - sm(.019, .026, ax)));
    if (z > faceZ - .025) { const by = browY + .007 - (ax - .036) * (ax - .036) * 3.2; cc.lerp(hC, .85 * (1 - sm(.0016 + (ax < .03 ? .0012 : 0), .0042, Math.abs(y - by))) * sm(.011, .017, ax) * (1 - sm(.05, .059, ax))); }
    if (acc.beard && z > headZ - .055 && y > chinY - .04) { const top = mouthY - .003 + (eyeY - mouthY) * .34 * sm(.028, .055, ax); const k = (1 - sm(top - .004, top + .002, y)) * sm(chinY - .04, chinY - .024, y) * (1 - sm(.074, .082, ax)) * (ax < .024 && dy > -.013 && dy < .009 ? 0 : 1); cc.lerp(hC, .9 * k); }
    if (acc.mustache && front && dy > .004 && dy < .019) cc.lerp(hC, .88 * (1 - sm(.024 - dy * .4, .03, ax)) * sm(.0045, .0075, dy) * (1 - sm(.013, .018, dy)));
    if (s.hair !== 'bald' && s.hair !== 'hijab' && y > browY + .03 && !(front && y < browY + .05)) cc.lerp(hC, .55 * sm(browY + .03, browY + .06, y)); /* scalp under the hair */
    o[0] = cc.r * 255; o[1] = cc.g * 255; o[2] = cc.b * 255; o[3] = 255; return true;
  }, '#' + sC.getHexString());
  skinned(bodyG, new THREE.MeshStandardMaterial({ map: skinTex, roughness: .6 }), 'body');

  /* eyes: the base mesh's eye spheres, white with an iris facing forward */
  ['helper-l-eye', 'helper-r-eye'].forEach((nm, e) => { const g = geo(nm, 0); if (!g) return; const c = new Float32Array(g.attributes.position.count * 3), ctr = e ? J.eyeR : J.eyeL, pp = g.attributes.position;
    for (let i = 0; i < pp.count; i++) { va.fromBufferAttribute(pp, i).sub(ctr).normalize(); const d = va.z; (d > .94 ? new THREE.Color('#0c0807') : d > .8 ? new THREE.Color(s.eyeC || '#4a2e1c') : new THREE.Color('#ece6dc')).toArray(c, i * 3); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); skinned(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .2 }), 'eye'); });

  /* ---- clothes: layers that follow the body ---- */
  const cloth = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .9 }, o || {}));
  const isG = (v, ...L) => L.includes(dom(v));
  const sleeveLen = (v, sd, frac) => { const a = J['sh' + sd], b = J['el' + sd], c = J['wr' + sd]; if (isG(v, 'ua' + sd)) { va.fromArray(P, v * 3).sub(a); vb.copy(b).sub(a); return va.dot(vb) / vb.lengthSq() <= frac + 1; } if (isG(v, 'fa' + sd)) { va.fromArray(P, v * 3).sub(b); vb.copy(c).sub(b); return va.dot(vb) / vb.lengthSq() <= frac; } return true; };
  const outer = s.outer && s.outer !== 'none' ? s.outer : null, long = !!s.sleeves, bt = s.btype || 'pants';
  let chestZ = -1; { const ty = J.spine.y + (J.neck.y - J.spine.y) * .55; for (let i = 0; i < BODY.length; i++) { const v = BODY[i]; if (isG(v, 'spine') && Math.abs(X(v)) < .02 && Math.abs(Y(v) - ty) < .03) chestZ = Math.max(chestZ, Z(v)); } }
  const torsoV = v => (isG(v, 'spine', 'pelvis') || (isG(v, 'neck') && Y(v) < J.neck.y + .012)) && Y(v) > shirtBot - .012;
  const armV = (v, full) => (isG(v, 'uaL', 'uaR') && (full || sleeveLen(v, X(v) > 0 ? 'L' : 'R', -.45))) || (full && isG(v, 'faL', 'faR') && sleeveLen(v, X(v) > 0 ? 'L' : 'R', .93));
  const vNeck = (v, deep) => { const top = J.neck.y + .01, bot = J.spine.y + (J.neck.y - J.spine.y) * (deep ? .42 : .6); return Z(v) > chestZ - .05 && Y(v) > bot && Math.abs(X(v)) < .004 + (Y(v) - bot) / (top - bot) * .07; };
  if (bt !== 'djellaba') skinned(geo('body', .0045, all(v => torsoV(v) || armV(v, long))), cloth(s.top || '#ece5d6'), 'top');
  /* vest and jacket: a smooth V opening and arm holes cut by a painted mask, not by the mesh's squares */
  const vTop = J.neck.y + .01, vBot = J.spine.y + (J.neck.y - J.spine.y) * .4, shX = Math.abs(J.shL.x);
  const openV = (x, y, z) => z > chestZ - .055 && y > vBot && Math.abs(x) < .004 + (y - vBot) / (vTop - vBot) * .075;
  const cutMat = (col, keepFn) => { const m = cloth(col); m.alphaMap = paint(1024, 'body', null, (x, y, z, o) => { const k = keepFn(x, y, z) ? 255 : 0; o[0] = o[1] = o[2] = k; o[3] = 255; return true; }, '#000'); m.alphaTest = .5; m.side = THREE.DoubleSide; return m; };
  if (outer === 'vest') skinned(geo('body', .009, any(v => torsoV(v) && !isG(v, 'neck'))), cutMat(s.outerC || '#222', (x, y, z) => y > shirtBot - .006 && y < J.neck.y - .005 && !openV(x, y, z) && !(Math.abs(x) > shX * .74 && y > J.shL.y - .13) && !(Math.abs(x) > shX * .9)), 'vest');
  if (outer === 'jacket' || outer === 'coat') skinned(geo('body', .012, any(v => (torsoV(v) && !isG(v, 'neck')) || armV(v, true))), cutMat(s.outerC || '#2f3b52', (x, y, z) => y > shirtBot - .03 && !openV(x, y, z) && !(y > J.neck.y - .004 && Math.abs(x) < shX * .5)), outer);
  const legV = (v, low) => isG(v, 'spine', 'pelvis', 'thL', 'thR', 'shL', 'shR') && Y(v) < shirtBot + .03 && Y(v) > low;
  const loose = v => .004 + Math.max(0, Math.min(.016, (kneeY + .08 - Y(v)) * .035)) + (isG(v, 'thL', 'thR') ? .003 : 0); /* trousers fall straight from the knee instead of hugging the calf */
  if (bt === 'pants' || bt === 'djellaba') skinned(geo('body', loose, all(v => legV(v, ankY + .015))), cloth(bt === 'djellaba' ? s.top : s.bot || '#44502f'), 'pants');
  if (bt === 'shorts') skinned(geo('body', .0035, all(v => legV(v, kneeY + (hipC.y - kneeY) * .25))), cloth(s.bot || '#44502f'), 'shorts');
  const skirt = (len, col, d, name) => { /* the base mesh's skirt, lengthened down to the knee or the ankle */
    const g = geo('helper-skirt', d); if (!g) return; const pp = g.attributes.position, top = hipC.y + .02; let lo = 1e9; for (let i = 0; i < pp.count; i++) lo = Math.min(lo, pp.getY(i));
    const to = len === 'ankle' ? ankY + .02 : len === 'calf' ? kneeY - (kneeY - ankY) * .45 : kneeY - .03;
    for (let i = 0; i < pp.count; i++) { const y = pp.getY(i); if (y < top) { const t = (top - y) / Math.max(.01, top - lo); pp.setY(i, top - t * (top - to)); pp.setX(i, pp.getX(i) * (1 + t * (len === 'ankle' ? .18 : .08))); pp.setZ(i, pp.getZ(i) * (1 + t * .1)); } }
    g.computeVertexNormals(); const m = skinned(g, cloth(col, { side: THREE.DoubleSide }), name);
    /* a skirt hangs between the legs: give its lower half to both thighs and shins evenly */
    if (m) { const si = g.attributes.skinIndex, sw = g.attributes.skinWeight; for (let i = 0; i < pp.count; i++) { const y = pp.getY(i); if (y < hipC.y - .05) { const kk = Math.min(1, (hipC.y - .05 - y) / .25); si.setXYZW(i, gi('pelvis'), gi('thL'), gi('thR'), 0); sw.setXYZW(i, 1 - kk, kk / 2, kk / 2, 0); } } si.needsUpdate = sw.needsUpdate = true; }
  };
  if (bt === 'skirt') { skinned(geo('body', .0035, all(v => legV(v, hipC.y - .08))), cloth(s.bot), 'skirt-top'); skirt(fem ? 'knee' : 'knee', s.bot || '#2f3b52', .006, 'skirt'); }
  if (bt === 'djellaba') { skinned(geo('body', .0045, all(v => torsoV(v) || armV(v, true))), cloth(s.top), 'djellaba-top'); skirt('ankle', s.top, .012, 'djellaba'); }
  if (outer === 'coat') skirt('calf', s.outerC || '#2f3b52', .016, 'coat-skirt');
  /* shoes: a shaped shoe around each foot, carried by the shin */
  [['L', LL], ['R', LR]].forEach(([sd, Lg]) => {
    const bb = new THREE.Box3(); for (let i = 0; i < BODY.length; i++) { const v = BODY[i]; if (isG(v, 'sh' + sd) && Y(v) < ankY + .01) bb.expandByPoint(va.fromArray(P, v * 3)); }
    if (bb.isEmpty()) return; const c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3()), sm2 = cloth(s.shoe || '#2a211c', { roughness: .42 });
    const up = new THREE.Mesh(new THREE.SphereGeometry(.5, 20, 14), sm2); up.scale.set(sz.x * 1.18, sz.y * 1.25, sz.z * 1.1); up.position.copy(c).sub(J['knee' + sd]); up.position.y += sz.y * .08;
    const sole = new THREE.Mesh(new THREE.BoxGeometry(sz.x * 1.12, .018, sz.z * 1.1), cloth(new THREE.Color(s.shoe || '#2a211c').clone().convertLinearToSRGB().multiplyScalar(.55).getStyle(), { roughness: .8 })); sole.position.copy(c).sub(J['knee' + sd]); sole.position.y = bb.min.y - J['knee' + sd].y + .009;
    [up, sole].forEach(m => { m.castShadow = m.receiveShadow = true; Lg.sh.add(m); }); });

  /* ---- hair, head cloth and facial hair ---- */
  const hc = s.hairC || '#2b1d14', hm = (o) => cloth(hc, Object.assign({ roughness: .72 }, o)), hair = s.hair || 'short';
  const hairline = browY + (fem ? .05 : .056), scalp = (lowBack) => v => isG(v, 'head', 'browL', 'browR', 'neck', 'lidL', 'lidR') && Y(v) > (Z(v) < headZ - .015 ? lowBack : Z(v) < faceZ - .045 ? eyeY + .012 : hairline - Math.abs(X(v)) * .12);
  const hm2 = o => { const m = hm(o); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; return m; };
  if (hair === 'short') soft(scalp(J.neck.y + .035), .007, 0, hm2(), 'hair');
  if (hair === 'curly') soft(scalp(J.neck.y + .045), .021, .009, hm2({ roughness: 1 }), 'hair');
  if (hair === 'long' || hair === 'ponytail' || hair === 'bun') soft(scalp(hair === 'long' ? shY + .02 : J.neck.y + .03), .01, 0, hm2(), 'hair');
  if (hair === 'long') soft(v => isG(v, 'spine', 'neck') && Z(v) < J.spine.z - .02 && Y(v) > shY - .14, .028, 0, hm2(), 'hair-back');
  if (hair === 'ponytail' || hair === 'bun') { const g = hair === 'bun' ? new THREE.SphereGeometry(.045, 16, 12) : new THREE.CylinderGeometry(.03, .012, .26, 12); const m = new THREE.Mesh(g, hm()); m.position.set(0, hair === 'bun' ? .1 : -.02, -.11); if (hair === 'ponytail') m.rotation.x = .25; head.add(m); }
  if (hair === 'hijab') skinned(geo('body', .012, all(v => (isG(v, 'head', 'browL', 'browR', 'neck', 'lidL', 'lidR') && !(Z(v) > headZ - .005 && Y(v) < browY + .025 && Y(v) > chinY - .012 && Math.abs(X(v)) < .062)) || (isG(v, 'spine') && Y(v) > shY - .02 && Math.abs(X(v)) < Math.abs(J.shL.x) * .8))), hm({ roughness: .9 }), 'hijab');

  /* accessories carried by the head */
  const hr = J.headTop.y - J.head.y;
  if (acc.glasses) { const gm = new THREE.MeshStandardMaterial({ color: '#141414', roughness: .3 }); [-1, 1].forEach(sd => { const r = new THREE.Mesh(new THREE.TorusGeometry(.019, .0022, 6, 20), gm); r.position.set(sd * .032, J.eyeL.y - J.head.y, faceZ - J.head.z + .016); head.add(r); }); const br = new THREE.Mesh(new THREE.BoxGeometry(.026, .003, .003), gm); br.position.set(0, J.eyeL.y - J.head.y + .004, faceZ - J.head.z + .017); head.add(br); }
  if (acc.cap) { const c = new THREE.Mesh(new THREE.SphereGeometry(hr * .62, 20, 12, 0, Math.PI * 2, 0, 1.6), cloth(s.capC || '#2f3b52')); c.position.set(0, hr * .45, -.005); c.scale.set(1.02, .85, 1.08); head.add(c); const v = new THREE.Mesh(new THREE.CylinderGeometry(.075, .075, .006, 20, 1, false, -1.1, 2.2), cloth(s.capC || '#2f3b52')); v.position.set(0, hr * .42, .07); head.add(v); }
  if (acc.fez) { const f = new THREE.Mesh(new THREE.CylinderGeometry(hr * .42, hr * .5, hr * .55, 20), cloth('#a3242a')); f.position.set(0, hr * .85, -.01); head.add(f); }
  if (acc.strawhat) { const h1 = new THREE.Mesh(new THREE.CylinderGeometry(hr * .55, hr * .6, hr * .45, 20), cloth('#d9b56a')); h1.position.set(0, hr * .85, 0); head.add(h1); const h2 = new THREE.Mesh(new THREE.CylinderGeometry(hr * 1.4, hr * 1.4, .008, 24), cloth('#d9b56a')); h2.position.set(0, hr * .66, 0); head.add(h2); }
  if (acc.tie) { let cz = -1, ty = J.spine.y + (J.neck.y - J.spine.y) * .62; for (let i = 0; i < BODY.length; i++) { const v = BODY[i]; if (isG(v, 'spine') && Math.abs(X(v)) < .015 && Math.abs(Y(v) - ty) < .03) cz = Math.max(cz, Z(v)); }
    const t = new THREE.Mesh(new THREE.BoxGeometry(.045, (J.neck.y - J.spine.y) * .75, .005), cloth('#7a1f24')); t.position.set(0, ty - J.spine.y - .02, cz - J.spine.z + .014); t.rotation.x = -.12; spine.add(t); }

  /* the arms hang down like Kadr's own people: the base mesh stands in an A pose */
  const C = (a, b) => new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), new THREE.Vector3(0, -1, 0));
  [['L', AL], ['R', AR]].forEach(([sd, A]) => { const q1 = C(J['el' + sd].clone().sub(J['sh' + sd])), q2 = C(J['wr' + sd].clone().sub(J['el' + sd])); A.ua.quaternion.copy(q1); A.fix.quaternion.copy(q1.clone().invert()); A.fa.quaternion.copy(q2); A.hand.quaternion.copy(q2.clone().invert()); });

  /* things held in the hand (Kadr shows them for phone, reading, binoculars) */
  const dark = new THREE.MeshStandardMaterial({ color: '#1b1b1f', roughness: .35 });
  const phone = new THREE.Mesh(new THREE.BoxGeometry(.075, .15, .009), dark); phone.position.set(-.02, -.06, .035); phone.rotation.set(0, .3, .2); AR.hand.add(phone);
  const tphone = new THREE.Mesh(new THREE.BoxGeometry(.075, .15, .009), dark); tphone.position.set(-.01, -.07, .05); tphone.rotation.set(-1.1, 0, 0); AR.hand.add(tphone);
  const binoc = new THREE.Group(); [-1, 1].forEach(q => { const c = new THREE.Mesh(new THREE.CylinderGeometry(.022, .026, .11, 12), dark); c.position.set(q * .03, 0, 0); binoc.add(c); }); binoc.position.set(-.05, -.07, .07); AR.hand.add(binoc);
  const book = new THREE.Mesh(new THREE.BoxGeometry(.3, .02, .21), cloth('#7a3b2a')); book.position.set(-.12, -.05, .12); AR.hand.add(book);
  [phone, tphone, binoc, book].forEach(o => o.visible = false);

  /* points the camera frames on */
  const mk = {}, mark = (par, nme, at) => { const o = new THREE.Object3D(); o.position.copy(at); par.add(o); mk[nme] = o; };
  mark(head, 'top', new THREE.Vector3(0, J.headTop.y - J.head.y, 0)); mark(head, 'eye', new THREE.Vector3(0, eyeY - J.head.y, faceZ - J.head.z)); mark(head, 'chin', new THREE.Vector3(0, chinY - J.head.y, faceZ - J.head.z - .01));
  mark(spine, 'chest', new THREE.Vector3(0, (J.neck.y - J.spine.y) * .55, 0)); mark(pelvis, 'hip', new THREE.Vector3()); mark(LR.sh, 'knee', new THREE.Vector3()); mark(AR.hand, 'hand', new THREE.Vector3());

  /* the face: jaw, eyelids, mouth corners and brows move the bones the base mesh was weighted to */
  const rest = new Map([jaw, lidL, lidR, browL, browR, cornerL, cornerR].map(b => [b, b.position.clone()]));
  const face = (open, blink, X2, cn) => {
    jaw.rotation.x = Math.min(1.2, open) * .2;
    [lidL, lidR].forEach(b => { b.position.copy(rest.get(b)); b.position.y -= blink * .0075 + Math.max(0, X2.lid || 0) * .002; });
    [browL, browR].forEach((b, i) => { b.position.copy(rest.get(b)); b.position.y += (X2.browY || 0) * .06 + Math.max(0, X2.browIn || 0) * .003 - Math.max(0, -(X2.browIn || 0)) * .003; b.position.x += (i ? 1 : -1) * Math.min(0, X2.browIn || 0) * .002; });
    [cornerL, cornerR].forEach((b, i) => { b.position.copy(rest.get(b)); b.position.y += cn * .0045; b.position.x += (i ? -1 : 1) * (cn * .002 + (X2.mouthW || 0) * .004); });
  };
  const uLeg = J.hipL.distanceTo(J.kneeL);
  return { root, kind: 'human', sc: 1, seed: (s.seed != null ? s.seed : ((s.id || '').length * 7 + 3)) % 13, elder: s.age === 'elder', real: true,
    rig: { body, pelvis, spine, neck, head, lSh: AL.sh, rSh: AR.sh, lEl: AL.el, rEl: AR.el, lHip: LL.th, rHip: LR.th, lKnee: LL.sh, rKnee: LR.sh, P: { uLeg }, hipH: hipC.y, eyes: [], brows: [], mouthG: null, r: hr / 2, face }, mk, hold: { binoc, phone, tphone, book } };
}
