'use strict';
/* كادر — رأس من صورة.
   رأس GNM Head من Google (رخصة Apache 2.0): شكل الوجه مطابَق مع صورة الممثل في «مصنع الشخصيات»، وخامته من الصورة نفسها،
   وفيه عينان وأسنان ولسان، و17 تعبيرًا جاهزًا (ابتسامة، عبوس، رفع الحاجبين، رمش كل عين، فتح الفك...) يحرّكها كادر أثناء الكلام والتمثيل.
   ومعه مكتبة شعر تُنبت على فروة الرأس نفسها. */
const GHEAD = { ready: false, loading: null, H: null, B: null };
function headLoad() {
  if (GHEAD.ready) return Promise.resolve(true);
  const base = typeof REAL !== 'undefined' ? REAL.base : '';
  return GHEAD.loading || (GHEAD.loading = Promise.all([fetch(base + 'real/gnm.json').then(r => r.json()), fetch(base + 'real/gnm.bin').then(r => r.arrayBuffer())])
    .then(([H, B]) => { GHEAD.H = H; GHEAD.B = B; GHEAD.ready = true; return true; }).catch(e => { console.warn('head', e); GHEAD.loading = null; return false; }));
}
const gA = (C, off, n) => new C(GHEAD.B, off, n);
function b64ToBytes(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
function bytesToB64(u) { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
/* model-vertex positions of a fitted head (GNM metres, y up, face towards +z) */
function headPositions(face) {
  const H = GHEAD.H, P = gA(Float32Array, H.template, H.n * 3).slice();
  if (face && face.v) { const d = new Int16Array(b64ToBytes(face.v).buffer), q = face.q || 1e-5; for (let i = 0; i < P.length && i < d.length; i++) P[i] += d[i] * q; }
  return P;
}
function headJoints(face) { const H = GHEAD.H, j = face && face.j ? face.j : Array.from(gA(Float32Array, H.joints, 12)); return [0, 1, 2, 3].map(i => new THREE.Vector3(j[i * 3], j[i * 3 + 1], j[i * 3 + 2])); }
const HEAD_MORPHS = ['smile', 'smileWide', 'frown', 'browUp', 'browDown', 'squint', 'blinkL', 'blinkR', 'pucker', 'funnel', 'stretch', 'sneer', 'disgust', 'mouthL', 'mouthR', 'rollIn', 'jawOpen'];
/* ARKit names for export and for other apps */
const HEAD_ARKIT = { jawOpen: 'jawOpen', smile: 'mouthSmile', frown: 'mouthFrown', browUp: 'browInnerUp', browDown: 'browDown', squint: 'eyeSquint', blinkL: 'eyeBlinkLeft', blinkR: 'eyeBlinkRight', pucker: 'mouthPucker', funnel: 'mouthFunnel', stretch: 'mouthStretch', sneer: 'noseSneer', mouthL: 'mouthLeft', mouthR: 'mouthRight', rollIn: 'mouthRollLower', smileWide: 'mouthSmileWide', disgust: 'mouthShrugUpper' };

/* The head as a mesh, already placed: `place(p)` maps a GNM point into the body; `skin(v)` gives [bones…, weights…] for a model vertex */
function makeHeadMesh(face, place, skin, opts) {
  const H = GHEAD.H, n = H.n, nr = H.nr, P = headPositions(face), src = gA(Uint16Array, H.uvSrc, nr), uv = gA(Float32Array, H.uv, nr * 2), tris = gA(Uint16Array, H.tris, H.ntris * 3), mat = gA(Uint8Array, H.material, n);
  const W = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); place(v, i); v.toArray(W, i * 3); }
  /* normals on the shared vertices, so UV seams do not show */
  const NM = new Float32Array(n * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < tris.length; t += 3) { const i0 = src[tris[t]], i1 = src[tris[t + 1]], i2 = src[tris[t + 2]]; a.fromArray(W, i0 * 3); b.fromArray(W, i1 * 3).sub(a); c.fromArray(W, i2 * 3).sub(a); b.cross(c); for (const q of [i0, i1, i2]) { NM[q * 3] += b.x; NM[q * 3 + 1] += b.y; NM[q * 3 + 2] += b.z; } }
  for (let i = 0; i < n; i++) { a.fromArray(NM, i * 3).normalize(); a.toArray(NM, i * 3); }
  const pos = new Float32Array(nr * 3), nor = new Float32Array(nr * 3), si = new Uint16Array(nr * 4), sw = new Float32Array(nr * 4);
  for (let r = 0; r < nr; r++) { const s = src[r]; for (let k = 0; k < 3; k++) { pos[r * 3 + k] = W[s * 3 + k]; nor[r * 3 + k] = NM[s * 3 + k]; } const w = skin(s); for (let k = 0; k < 4; k++) { si[r * 4 + k] = w[k]; sw[r * 4 + k] = w[4 + k]; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv.slice(), 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  /* triangles grouped by material: skin, teeth, gums, tongue, sclera, iris, pupil */
  const byM = [[], [], [], [], [], [], []]; for (let t = 0; t < tris.length; t += 3) byM[Math.min(6, mat[src[tris[t]]])].push(tris[t], tris[t + 1], tris[t + 2]);
  const idx = []; byM.forEach((L, m) => { if (L.length) { g.addGroup(idx.length, L.length, m); for (const q of L) idx.push(q); } }); g.setIndex(idx);
  /* expressions, scaled like the head */
  const k = opts && opts.scale || 1; g.morphAttributes.position = []; g.morphTargetsRelative = true; /* the shapes are differences, not whole heads */
  const names = [];
  for (const name of HEAD_MORPHS) { const m = H.morphs[name]; if (!m) continue; const I = gA(Uint16Array, m.i, m.n), D = gA(Int16Array, m.d, m.n * 3), full = new Float32Array(n * 3);
    for (let j = 0; j < m.n; j++) { const q = I[j] * 3; full[q] = D[j * 3] * H.q * k; full[q + 1] = D[j * 3 + 1] * H.q * k; full[q + 2] = D[j * 3 + 2] * H.q * k; }
    const out = new Float32Array(nr * 3); for (let r = 0; r < nr; r++) { const s = src[r] * 3; out[r * 3] = full[s]; out[r * 3 + 1] = full[s + 1]; out[r * 3 + 2] = full[s + 2]; }
    const at = new THREE.BufferAttribute(out, 3); at.name = name; g.morphAttributes.position.push(at); names.push(name); }
  g.computeBoundingSphere();
  const tex = face && face.tex ? new THREE.TextureLoader().load(face.tex) : null; if (tex) { tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4; }
  const M = (o) => new THREE.MeshStandardMaterial(Object.assign({ skinning: true, morphTargets: true }, o));
  const mats = [M(tex ? { map: tex, roughness: .55 } : { color: (opts && opts.skin) || '#c99a7e', roughness: .55 }), M({ color: '#e9e2d2', roughness: .3 }), M({ color: '#b5605d', roughness: .5 }), M({ color: '#a54a4a', roughness: .5 }),
    M({ color: '#f2ede6', roughness: .12 }), M({ color: (face && face.iris) || '#4a2e1c', roughness: .2 }), M({ color: '#050505', roughness: .1 })];
  const mesh = new THREE.SkinnedMesh(g, mats); mesh.name = 'head'; mesh.castShadow = true; mesh.receiveShadow = false; /* a fine face under a coarse shadow map gets striped */ mesh.frustumCulled = false;
  mesh.morphTargetDictionary = {}; names.forEach((nm, i) => mesh.morphTargetDictionary[nm] = i); mesh.morphTargetInfluences = new Array(names.length).fill(0);
  return { mesh, W, NM, P };
}

/* ---------- hair: cards grown from the scalp ---------- */
const HAIR_STYLES = {
  buzz: { ar: 'قصير جدًا', shells: 3, thick: .004, tex: 'strand' },
  short: { ar: 'قصير', shells: 10, thick: .013, tex: 'strand' },
  side: { ar: 'مفروق جانبًا', shells: 10, thick: .016, tex: 'strand', lean: 'side' },
  slick: { ar: 'مسرّح للخلف', shells: 8, thick: .009, tex: 'strand', lean: 'back' },
  curly: { ar: 'مجعّد قصير', shells: 26, thick: .028, tex: 'curl', rep: 13 },
  curlyMid: { ar: 'مجعّد متوسط', shells: 24, thick: .04, tex: 'curl', rep: 9 },
  afro: { ar: 'أفرو', shells: 28, thick: .075, tex: 'curl', rep: 8 },
  wavy: { ar: 'مموّج', shells: 8, thick: .012, tex: 'strand', len: .13, flow: 'down', lift: .25, curl: .01, freq: 1.2, cards: 2600, w: .024, grav: .6 },
  bob: { ar: 'قصّة بوب', shells: 8, thick: .012, tex: 'strand', len: .17, flow: 'down', lift: .2, curl: 0, cards: 2800, w: .026, grav: .8 },
  long: { ar: 'طويل ناعم', shells: 8, thick: .011, tex: 'strand', len: .36, flow: 'down', lift: .15, curl: 0, cards: 3000, w: .028, grav: 1 },
  longWavy: { ar: 'طويل مموّج', shells: 8, thick: .012, tex: 'strand', len: .36, flow: 'down', lift: .2, curl: .014, freq: 1.4, cards: 3000, w: .028, grav: 1 },
  ponytail: { ar: 'ذيل حصان', shells: 6, thick: .007, tex: 'strand', lean: 'back', tail: .3 },
  bun: { ar: 'كعكة', shells: 6, thick: .007, tex: 'strand', lean: 'back', bun: 1 },
  bald: { ar: 'أصلع', none: 1 },
  hijab: { ar: 'حجاب', cloth: 1 }
};
/* grey-scale masks for the shells: curls are small rings, straight hair short streaks */
function hairMask(kind) {
  hairMask.c = hairMask.c || {}; if (hairMask.c[kind]) return hairMask.c[kind];
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
  let sd = kind === 'curl' ? 11 : 5; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < (kind === 'curl' ? 1400 : 2600); i++) {
    const x = r() * 256, y = r() * 256, v = Math.round(120 + r() * 135); g.strokeStyle = `rgb(${v},${v},${v})`;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { g.beginPath(); if (kind === 'curl') { g.lineWidth = 1.4 + r() * 1.6; g.arc(x + ox, y + oy, 2 + r() * 3.5, r() * 6.28, r() * 6.28 + 4.5); } else { g.lineWidth = .8 + r() * 1.2; const a = 1.57 + (r() - .5) * .5, l = 5 + r() * 10; g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); } g.stroke(); }
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return hairMask.c[kind] = t;
}
/* scalp: {pos, nor, uv, edge (0 at the hairline … 1 inside), idx} in head-bone space */
function makeHairShells(scalp, S, color) {
  const grp = new THREE.Group(), col = new THREE.Color(color || '#20160f'), n = scalp.pos.length / 3, mask = hairMask(S.tex || 'strand').clone(); mask.needsUpdate = true; mask.repeat.set(S.rep || 12, S.rep || 12);
  for (let k = 0; k < S.shells; k++) {
    const f = k / Math.max(1, S.shells - 1), off = S.thick * (k === 0 ? .08 : Math.pow(f, .8)), P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const e = scalp.edge[i], d = off * (.25 + .75 * e) + .0012; let lx = 0, ly = 0, lz = 0;
      if (S.lean === 'back') { lz = -off * .5 * e; ly = -off * .15 * e; } else if (S.lean === 'side') { lx = off * .45 * e; }
      P[i * 3] = scalp.pos[i * 3] + scalp.nor[i * 3] * d + lx; P[i * 3 + 1] = scalp.pos[i * 3 + 1] + scalp.nor[i * 3 + 1] * d + ly; P[i * 3 + 2] = scalp.pos[i * 3 + 2] + scalp.nor[i * 3 + 2] * d + lz; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(scalp.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(scalp.uv, 2)); g.setIndex(scalp.idx);
    const m = new THREE.MeshStandardMaterial({ color: col.clone().multiplyScalar(.5 + .5 * f), roughness: .62, metalness: 0 });
    if (k > 0) { m.alphaMap = mask; m.alphaTest = .12 + .75 * f; } else { m.polygonOffset = true; m.polygonOffsetFactor = -1; }
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = k === 0 || k === S.shells - 1; grp.add(mesh);
  }
  return grp;
}

function strandTexture() {
  if (strandTexture.t) return strandTexture.t;
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const g = cv.getContext('2d'); g.clearRect(0, 0, 128, 256);
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 150; i++) { const x = r() * 128, w = .6 + r() * 1.4, l = .55 + r() * .45, sh = Math.round(150 + r() * 105); g.strokeStyle = `rgba(${sh},${sh},${sh},${.55 + r() * .45})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - .5) * 8, 90, x + (r() - .5) * 10, 170, x + (r() - .5) * 12, 256 * l); g.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return strandTexture.t = t;
}
/* scalp: triangles {a,b,c (Vector3), n (Vector3)} in head-bone space; frame: {c: head centre, r: ellipsoid radii, eyeY, neckY, faceZ} */
function makeHairCards(style, color, scalp, frame, seed) {
  const S = HAIR_STYLES[style] || HAIR_STYLES.short, grp = new THREE.Group(); grp.name = 'hair'; if (S.none || S.cloth) return grp;
  const col = new THREE.Color(color || '#20160f');
  if (S.shells && scalp.mesh) grp.add(makeHairShells(scalp.mesh, S, color));
  if (!S.cards && !S.tail && !S.bun) return grp;
  scalp = scalp.tris; const vol = S.vol || S.thick || .01;
  /* a dark cap under the hair so no skin shows between cards */
  const capP = [], capN = []; if (!S.shells) scalp.forEach(t => { const d = Math.max(.0015, (S.vol || .004) * .45); for (const p of [t.a, t.b, t.c]) { capP.push(p.x + t.n.x * d, p.y + t.n.y * d, p.z + t.n.z * d); capN.push(t.n.x, t.n.y, t.n.z); } });
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(capP, 3)); cg.computeVertexNormals();
  if (capP.length) { const cap = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: col.clone().multiplyScalar(.7), roughness: .85, polygonOffset: true, polygonOffsetFactor: -1 })); cap.castShadow = true; grp.add(cap); }
  /* area-weighted roots */
  const area = scalp.map(t => new THREE.Vector3().subVectors(t.b, t.a).cross(new THREE.Vector3().subVectors(t.c, t.a)).length() / 2), tot = area.reduce((x, y) => x + y, 0), cum = []; let acc = 0; area.forEach(a => cum.push(acc += a / tot));
  let s = (seed || 1) * 9301 + 49297; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const seg = S.len > .2 ? 12 : S.len > .08 ? 8 : 5, pos = [], nrm = [], uvs = [], idx = [], c = frame.c, rr = frame.r;
  const inside = (p, pad) => { const x = (p.x - c.x) / (rr.x + pad), y = (p.y - c.y) / (rr.y + pad), z = (p.z - c.z) / (rr.z + pad); return x * x + y * y + z * z; };
  const pushOut = (p, pad) => { const k = inside(p, pad); if (k < 1) { const d = p.clone().sub(c); d.multiplyScalar(1 / Math.sqrt(Math.max(k, 1e-6))); p.copy(c).add(d); } };
  const tie = new THREE.Vector3(c.x, c.y + rr.y * .15, c.z - rr.z * 1.02);
  for (let k = 0; k < (S.cards || 0); k++) {
    const u = R(); let ti = cum.findIndex(x => x >= u); if (ti < 0) ti = cum.length - 1; const t = scalp[ti]; let a1 = R(), a2 = R(); if (a1 + a2 > 1) { a1 = 1 - a1; a2 = 1 - a2; }
    const root = t.a.clone().addScaledVector(new THREE.Vector3().subVectors(t.b, t.a), a1).addScaledVector(new THREE.Vector3().subVectors(t.c, t.a), a2), nn = t.n.clone();
    if (S.flow === 'down' && root.z > c.z + rr.z * .55 && root.y < c.y + rr.y * .45) continue; /* no fringe over the eyes */
    let flow = new THREE.Vector3(0, -1, 0);
    if (S.flow === 'down') { const sx = root.x >= c.x ? 1 : -1; if (root.z > c.z - rr.z * .15) flow.set(sx * .9, -.7, -.7); else flow.set((root.x - c.x) * 3, -1, (root.z - c.z) * 2); } /* parted at the crown: the front falls to the sides, behind the ears */
    if (S.flow === 'back') flow.set(0, .15, -1); else if (S.flow === 'side') flow.set(root.x > c.x + .01 ? 1 : -.4, -.2, -.5); else if (S.flow === 'up') flow.set(0, 1, -.2); else if (S.flow === 'out') flow.copy(nn); else if (S.flow === 'tie') flow.subVectors(tie, root);
    flow.addScaledVector(nn, -flow.dot(nn)).normalize(); const d = nn.clone().multiplyScalar(S.lift || .3).addScaledVector(flow, 1 - (S.lift || .3)).normalize();
    const L = S.len * (.75 + R() * .5) * (S.cut === 'chin' && root.z > c.z ? .8 : 1), side = new THREE.Vector3().crossVectors(d, nn).normalize(), w = (S.w || .018) * (.7 + R() * .6), ph = R() * 6.28;
    const pts = [], p = root.clone().addScaledVector(nn, vol * .5), dir = d.clone(), g = new THREE.Vector3(0, -1, 0);
    for (let i = 0; i <= seg; i++) {
      const tt = i / seg; pts.push(p.clone());
      if (S.curl) { const q = tt * S.freq * 6.28 + ph; pts[i].addScaledVector(side, Math.cos(q) * S.curl).addScaledVector(nn, Math.sin(q) * S.curl * .6); }
      if (S.flow === 'tie' && p.distanceTo(tie) < .02) { /* gathered at the tie: the rest becomes the tail */ }
      dir.lerp(g, (S.grav || .15) * .18).normalize(); if (S.flow === 'tie') dir.lerp(new THREE.Vector3().subVectors(tie, p).normalize(), .35).normalize();
      p.addScaledVector(dir, L / seg); pushOut(p, vol + .004 + tt * .004);
      if (p.z > c.z + rr.z * .15 && p.y < c.y + rr.y * .5 && Math.abs(p.x - c.x) < rr.x + vol + .006) p.x = c.x + Math.sign(p.x - c.x || 1) * (rr.x + vol + .006); /* keep the face clear */
      if (p.y < frame.neckY - .02 && S.len > .2) { const dz = p.z - c.z; if (dz > -.03) p.z = c.z - .03 - vol; } /* long hair falls behind the shoulders */
    }
    const base = pos.length / 3;
    for (let i = 0; i <= seg; i++) { const tt = i / seg, q = pts[i], ww = w * (1 - .55 * tt), nr = q.clone().sub(c).normalize();
      pos.push(q.x - side.x * ww / 2, q.y - side.y * ww / 2, q.z - side.z * ww / 2, q.x + side.x * ww / 2, q.y + side.y * ww / 2, q.z + side.z * ww / 2); nrm.push(nr.x, nr.y, nr.z, nr.x, nr.y, nr.z); uvs.push(0, 1 - tt, 1, 1 - tt);
      if (i) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  }
  if (S.tail || S.bun) { /* the tail or the bun, made of the same cards around the tie */
    for (let k = 0; k < 500; k++) { const ang = R() * 6.28, rad = (S.bun ? .035 : .018) * Math.sqrt(R()), base = pos.length / 3, L = S.bun ? .06 : S.tail * (.8 + R() * .3), segs = 8;
      const o = new THREE.Vector3(Math.cos(ang) * rad, Math.sin(ang) * rad, 0), side = new THREE.Vector3(Math.cos(ang + 1.57), Math.sin(ang + 1.57), 0);
      for (let i = 0; i <= segs; i++) { const tt = i / segs, q = tie.clone().add(o); if (S.bun) { const a = ang + tt * 5; q.set(tie.x + Math.cos(a) * .035, tie.y + .03 + Math.sin(a) * .03, tie.z - .025 - Math.sin(tt * 3.14) * .02); } else q.add(new THREE.Vector3(0, -L * tt, -.02 - .05 * Math.sin(tt * 1.4))).addScaledVector(o, -tt * .6);
        const ww = (.02) * (1 - .6 * tt), nr = q.clone().sub(c).normalize(); pos.push(q.x - side.x * ww / 2, q.y - side.y * ww / 2, q.z - side.z * ww / 2, q.x + side.x * ww / 2, q.y + side.y * ww / 2, q.z + side.z * ww / 2); nrm.push(nr.x, nr.y, nr.z, nr.x, nr.y, nr.z); uvs.push(0, 1 - tt, 1, 1 - tt);
        if (i) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } }
  }
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); hg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); hg.setIndex(idx);
  const cm = new THREE.MeshStandardMaterial({ color: col, map: strandTexture(), alphaTest: .42, side: THREE.DoubleSide, roughness: .62, metalness: 0 });
  cm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace(/normal\s*=\s*normal\s*\*\s*faceDirection\s*;/g, '').replace('#include <map_fragment>', '#include <map_fragment>\n  if (!gl_FrontFacing) diffuseColor.rgb *= .35;'); }; /* the inner face of a lock sits in the hair's own shade */
  const hm = new THREE.Mesh(hg, cm); hm.castShadow = true; grp.add(hm);
  return grp;
}
