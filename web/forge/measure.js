'use strict';
/* مصنع الشخصيات — محرك القياسات.
   يقرأ صورة كاملة لشخص واقف: نقاط الجسم والوجه (MediaPipe Pose، رخصة Apache 2.0، تعمل على الجهاز بلا إنترنت)
   وقناع الشخص، ثم يقيس النِّسب ويأخذ الألوان من مواضعها، ويحوّل ذلك إلى إعدادات شخصية كادر. */
const MEAS = { pose: null };

async function poseReady() {
  if (MEAS.pose) return MEAS.pose;
  const { FilesetResolver, PoseLandmarker } = await import('./vendor/mediapipe/vision_bundle.mjs');
  const base = new URL('vendor/mediapipe/', document.baseURI).href, fs = await FilesetResolver.forVisionTasks(base.replace(/\/$/, ''));
  MEAS.pose = await PoseLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: base + 'pose_landmarker_full.task', delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true, minPoseDetectionConfidence: .4 });
  return MEAS.pose;
}
/* image → a working canvas no larger than 1400 px, its pixels, the landmarks and the person mask at the same size */
async function readPhoto(img) {
  const k = Math.min(1, 1400 / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.round((img.naturalWidth || img.width) * k / 4) * 4, h = Math.round((img.naturalHeight || img.height) * k / 4) * 4; /* MediaPipe's mask wants widths in steps of 4 */
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
  const p = await poseReady(), bmp = await createImageBitmap(cv), r = p.detect(bmp), px = g.getImageData(0, 0, w, h).data; bmp.close && bmp.close();
  if (!r || !r.landmarks || !r.landmarks.length) return { w, h, cv, px, lm: null };
  let mk = null; const M = r.segmentationMasks && r.segmentationMasks[0];
  if (M) { const f = M.getAsFloat32Array(), mw = M.width, mh = M.height; mk = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mk[y * w + x] = Math.round(255 * f[Math.min(mh - 1, Math.floor(y * mh / h)) * mw + Math.min(mw - 1, Math.floor(x * mw / w))]); M.close(); }
  return { w, h, cv, px, lm: r.landmarks[0].map(q => ({ x: q.x * w, y: q.y * h, v: q.visibility == null ? 1 : q.visibility })), mk };
}

/* ---------- colour helpers ---------- */
const lum = c => (.2126 * c[0] + .7152 * c[1] + .0722 * c[2]) / 255;
const cdist = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.2, a[2] - b[2]);
const toHex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mixC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function median(arr) { if (!arr.length) return 0; const s = arr.slice().sort((a, b) => a - b); return s[s.length >> 1]; }

/* ---------- the measuring itself ---------- */
function measure(P, opt) {
  const { w, h, px, mk, lm } = P, H = opt.h || 175, out = { ok: false, warn: [], pts: [] };
  if (!lm) { out.warn.push('لم أجد شخصًا في الصورة. استعمل صورة كاملة واضحة لشخص واقف.'); return out; }
  const L = i => lm[i], vis = i => lm[i].v > .5, mid = (a, b, t = .5) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const mAt = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return 0; return mk ? mk[y * w + x] / 255 : 1; };
  const sample = (c, r, label, keep) => {
    const R = Math.max(2, Math.round(r)), ch = [[], [], []];
    for (let y = Math.round(c.y) - R; y <= Math.round(c.y) + R; y++) for (let x = Math.round(c.x) - R; x <= Math.round(c.x) + R; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h || mAt(x, y) < .5) continue; if (keep && !keep(x, y)) continue;
      const i = (y * w + x) * 4; ch[0].push(px[i]); ch[1].push(px[i + 1]); ch[2].push(px[i + 2]);
    }
    const n = ch[0].length; if (!n) return null; const col = ch.map(median); col.n = n; if (label) out.pts.push({ x: c.x, y: c.y, r: R, col, label }); return col;
  };
  const avg = (...cs) => { const v = cs.filter(Boolean); if (!v.length) return null; return [0, 1, 2].map(i => v.reduce((s, c) => s + c[i], 0) / v.length); };

  const need = [11, 12, 23, 24]; if (need.some(i => !vis(i))) { out.warn.push('الكتفان والوركان غير ظاهرين بوضوح. أريد صورة للجسم كاملًا من الأمام.'); return out; }
  const feetIdx = [27, 28, 29, 30, 31, 32].filter(i => lm[i].v > .3);
  if (feetIdx.length < 2) out.warn.push('القدمان غير ظاهرتين: الطول والنِّسب تقديرية. الأفضل صورة من الرأس إلى القدمين.');
  const sh = mid(L(11), L(12)), hp = mid(L(23), L(24)), eyes = mid(L(2), L(5)), mouth = mid(L(9), L(10)), nose = L(0);
  const u = Math.max(4, Math.hypot(L(2).x - L(5).x, L(2).y - L(5).y)); /* eye distance in pixels, the face's own ruler */
  const cx = (eyes.x + sh.x) / 2;
  /* top of the head: first row of the person mask above the eyes, near the face's axis */
  let top = Math.max(0, eyes.y - 2.6 * u);
  for (let y = Math.max(0, Math.round(eyes.y - 5 * u)); y < eyes.y; y++) { let n = 0; for (let x = Math.round(eyes.x - u); x <= eyes.x + u; x++) if (mAt(x, y) > .5) n++; if (n > u * .4) { top = y; break; } }
  const feet = feetIdx.length ? Math.max(...feetIdx.map(i => lm[i].y)) + u * .12 : hp.y + (hp.y - sh.y) * 1.75;
  const ph = Math.max(10, feet - top), m = H / 100 / ph; /* metres per pixel */
  out.pts.push({ x: eyes.x, y: top, r: 3, line: [eyes.x - u * 1.3, top, eyes.x + u * 1.3, top], label: 'أعلى الرأس' }, { x: eyes.x, y: feet, r: 3, line: [eyes.x - u * 1.5, feet, eyes.x + u * 1.5, feet], label: 'القدمان' });
  if (top <= 2) out.warn.push('أعلى الرأس ملتصق بحافة الصورة: قد يكون الطول غير دقيق.');

  /* exposure: brighten dark photos so colours are read as the clothes are, not as the room light makes them */
  const lumS = []; for (let y = Math.round(top); y < Math.min(h, feet); y += 3) for (let x = 0; x < w; x += 3) if (mAt(x, y) > .6) { const i = (y * w + x) * 4; lumS.push(lum([px[i], px[i + 1], px[i + 2]])); }
  lumS.sort((a, b) => a - b); const p95 = lumS.length ? lumS[Math.floor(lumS.length * .95)] : .9, gain = Math.max(1, Math.min(1.5, .9 / Math.max(.05, p95)));
  const fix = c => c && c.map(v => Math.min(255, v * gain));

  /* skin: the two cheeks, checked against the forehead */
  const cheekL = mid(L(2), L(9), .62), cheekR = mid(L(5), L(10), .62);
  const skin0 = avg(sample(cheekL, u * .16, 'خد'), sample(cheekR, u * .16, 'خد'), sample(mid(nose, eyes, .35), u * .1));
  const skin = skin0 || [200, 160, 125];
  const nearSkin = c => c && cdist(c, skin) < 48;

  /* hair: the band between the top of the head and the forehead */
  const hairY0 = top + 2, hairY1 = top + (eyes.y - top) * .42, hc = [[], [], []]; let nH = 0, nAll = 0;
  for (let y = Math.round(hairY0); y <= hairY1; y++) for (let x = Math.round(eyes.x - u * 1.1); x <= eyes.x + u * 1.1; x++) {
    if (mAt(x, y) < .5) continue; const i = (y * w + x) * 4, c = [px[i], px[i + 1], px[i + 2]]; nAll++;
    if (cdist(c, skin) > 45) { nH++; hc[0].push(c[0]); hc[1].push(c[1]); hc[2].push(c[2]); }
  }
  const bald = nAll > 20 && nH / nAll < .3, hairC0 = nH ? hc.map(median) : [40, 28, 20];
  out.pts.push({ x: eyes.x, y: (hairY0 + hairY1) / 2, r: Math.round(u * .5), col: hairC0, label: bald ? 'الرأس (أصلع)' : 'الشعر' });
  const nearHair = c => c && cdist(c, hairC0) < 42 && !nearSkin(c);
  /* head width above the ears: a large crown means curly / voluminous hair */
  let crownW = 0; { const y = Math.round(eyes.y - u * 1.05); let a = eyes.x, b = eyes.x; while (a > 0 && mAt(a - 1, y) > .5) a--; while (b < w - 1 && mAt(b + 1, y) > .5) b++; crownW = (b - a) / u; }
  /* hair beside the neck, below the mouth: long hair */
  const earL = L(7), earR = L(8), side = Math.max(Math.abs(earL.x - earR.x) / 2, u * .9);
  let nLong = 0, nSide = 0;
  for (let y = Math.round(mouth.y + u * .2); y <= sh.y - u * .2; y += 2) for (const sx of [-1, 1]) for (let dx = side * .95; dx <= side * 1.45; dx += 2) {
    const x = eyes.x + sx * dx; if (mAt(x, y) < .5) continue; nSide++; const i = (Math.round(y) * w + Math.round(x)) * 4, c = [px[i], px[i + 1], px[i + 2]]; if (nearHair(c)) nLong++;
  }
  const longHair = !bald && nSide > 15 && nLong / nSide > .35;
  /* the neck: covered by the same cloth as the head → hijab */
  const neckC = sample(mid(mouth, sh, .55), u * .18, 'الرقبة');
  const hijab = !bald && neckC && !nearSkin(neckC) && cdist(neckC, hairC0) < 40 && lum(hairC0) > .12 && longHair;
  let hair = bald ? 'bald' : hijab ? 'hijab' : crownW > 2.55 ? 'curly' : longHair ? 'long' : 'short';

  /* upper body */
  const swPx = Math.hypot(L(11).x - L(12).x, L(11).y - L(12).y);
  const chest = mid(sh, hp, .3), chestC = sample(chest, swPx * .1, 'الصدر');
  const sideL = mid(mid(L(11), L(23), .3), chest, .22), sideR = mid(mid(L(12), L(24), .3), chest, .22);
  const sideC = avg(sample(sideL, swPx * .06, 'جانب الصدر'), sample(sideR, swPx * .06, 'جانب الصدر'));
  const upArm = avg(vis(13) ? sample(mid(L(11), L(13)), swPx * .05, 'العضد') : null, vis(14) ? sample(mid(L(12), L(14)), swPx * .05, 'العضد') : null);
  const foreArm = avg(vis(15) && vis(13) ? sample(mid(L(13), L(15)), swPx * .045, 'الساعد') : null, vis(16) && vis(14) ? sample(mid(L(14), L(16)), swPx * .045, 'الساعد') : null);
  let top_ = chestC || sideC || [220, 215, 205], outer = 'none', outerC = null;
  if (chestC && sideC && cdist(chestC, sideC) > 55 && (!upArm || cdist(sideC, upArm) < 45)) { outer = 'jacket'; outerC = sideC; }
  else if (chestC && upArm && !nearSkin(upArm) && cdist(chestC, upArm) > 60) { outer = 'vest'; outerC = chestC; top_ = upArm; } /* صدرية فوق قميص: الصدر بلون، والذراعان بلون القميص */
  const sleeves = foreArm ? (nearSkin(foreArm) ? 0 : 1) : 1;

  /* lower body */
  const thighL = mid(L(23), L(25), .45), thighR = mid(L(24), L(26), .45), legsOK = vis(25) && vis(26);
  const thighC = legsOK ? avg(sample(thighL, swPx * .07, 'الفخذ'), sample(thighR, swPx * .07, 'الفخذ')) : null;
  const shinC = vis(27) && vis(28) ? avg(sample(mid(L(25), L(27)), swPx * .05, 'الساق'), sample(mid(L(26), L(28)), swPx * .05, 'الساق')) : null;
  const gap = mid(thighL, thighR), gapC = legsOK && mAt(gap.x, gap.y) > .5 ? sample(gap, swPx * .03) : null;
  const gapFilled = !!(gapC && thighC && cdist(gapC, thighC) < 45);
  if (legsOK) out.pts.push({ x: gap.x, y: gap.y, r: 3, col: gapC, label: gapFilled ? 'بين الساقين: قماش' : 'بين الساقين: فراغ' });
  let btype = 'pants', bot = thighC || [60, 70, 90];
  if (outer === 'jacket' && thighC && outerC && cdist(thighC, outerC) < 40) { outer = 'coat'; bot = shinC && !nearSkin(shinC) ? shinC : bot; }
  if (gapFilled) btype = thighC && cdist(thighC, top_) < 40 && !(shinC && nearSkin(shinC)) ? 'djellaba' : 'skirt';
  else if (thighC && nearSkin(thighC)) btype = 'shorts';
  else if (shinC && nearSkin(shinC)) btype = 'shorts';
  const shoe = avg(vis(31) ? sample(mid(L(29), L(31)), u * .16, 'الحذاء') : null, vis(32) ? sample(mid(L(30), L(32)), u * .16, 'الحذاء') : null);

  /* face hair */
  const mouthToNose = Math.max(2, mouth.y - nose.y);
  const chinC = sample({ x: mouth.x, y: mouth.y + mouthToNose * 1.05 }, u * .14, 'الذقن'), mustC = sample({ x: mouth.x, y: mouth.y - mouthToNose * .42 }, u * .08, 'فوق الشفة');
  const dark = c => c && lum(c) < lum(skin) * .66 && cdist(c, skin) > 45;
  const acc = {}; if (dark(chinC)) acc.beard = 1; if (dark(mustC) || (acc.beard && mustC && lum(mustC) < lum(skin) * .82)) acc.mustache = 1;

  /* build: waist width and shoulder width against an average body */
  const wy = Math.round(sh.y + (hp.y - sh.y) * .72); let a = Math.round(hp.x), b = a; while (a > 0 && mAt(a - 1, wy) > .5) a--; while (b < w - 1 && mAt(b + 1, wy) > .5) b++;
  const armIn = [15, 16, 13, 14].some(i => vis(i) && lm[i].x > a - 2 && lm[i].x < b + 2 && Math.abs(lm[i].y - wy) < swPx * .6);
  const waist = (b - a) * m, shoulders = swPx * m, fem = opt.sex === 'f';
  const kS = shoulders / (H / 100) / (fem ? .19 : .205), kW = waist / (H / 100) / (fem ? .175 : .185);
  const build = Math.max(.75, Math.min(1.45, armIn || !mk ? kS : kS * .4 + kW * .6));
  if (armIn) out.warn.push('الذراعان ملتصقتان بالجسم: البنية مقدّرة من الكتفين فقط. الأفضل أن تبتعد الذراعان قليلًا عن الجسم.');
  out.pts.push({ x: a, y: wy, r: 2, line: [a, wy, b, wy], label: 'الخصر' });

  const spec = {
    real: 1, mh: { shoulders: +Math.max(-1, Math.min(1, (kS - 1) * 2.5)).toFixed(2), waist: +Math.max(-1, Math.min(1, (kW - 1) * 1.5)).toFixed(2) },
    sex: fem ? 'f' : 'm', age: H < 145 ? 'child' : 'adult', h: Math.round(H), build: +build.toFixed(2),
    skin: toHex(fix(skin)), hair, hairC: toHex(fix(hairC0)), top: toHex(fix(top_)), bot: toHex(fix(bot)), btype, sleeves,
    outer, outerC: toHex(fix(outerC || [47, 59, 82])), shoe: toHex(fix(shoe || [42, 33, 28])), acc
  };
  if (fem && hair === 'short' && !bald && nH > 30) spec.hair = 'ponytail';
  out.ok = true; out.spec = spec; out.gain = gain;
  out.meas = { shoulders: Math.round(shoulders * 100), waist: Math.round(waist * 100), head: Math.round((eyes.y - top) * 2.05 * m * 100), legs: Math.round((feet - hp.y) * m * 100) };
  if (!skin0) out.warn.push('لم أستطع قراءة لون البشرة من الوجه: اختره يدويًا.');
  return out;
}

/* draw what was read on the photo: points, lines and the colour taken from each place */
function drawReading(P, R, cv) {
  cv.width = P.w; cv.height = P.h; const g = cv.getContext('2d'); g.drawImage(P.cv, 0, 0);
  if (P.mk) { const id = g.getImageData(0, 0, P.w, P.h), d = id.data; for (let i = 0; i < P.w * P.h; i++) if (P.mk[i] < 128) { d[i * 4] *= .35; d[i * 4 + 1] *= .35; d[i * 4 + 2] *= .35; } g.putImageData(id, 0, 0); }
  const s = Math.max(1, P.w / 500);
  if (P.lm) { g.strokeStyle = 'rgba(242,162,58,.9)'; g.lineWidth = 2 * s; [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]].forEach(([a, b]) => { if (P.lm[a].v > .3 && P.lm[b].v > .3) { g.beginPath(); g.moveTo(P.lm[a].x, P.lm[a].y); g.lineTo(P.lm[b].x, P.lm[b].y); g.stroke(); } }); }
  (R.pts || []).forEach(p => {
    if (p.line) { g.strokeStyle = '#79c4e6'; g.lineWidth = 2 * s; g.setLineDash([6 * s, 4 * s]); g.beginPath(); g.moveTo(p.line[0], p.line[1]); g.lineTo(p.line[2], p.line[3]); g.stroke(); g.setLineDash([]); return; }
    g.beginPath(); g.arc(p.x, p.y, Math.max(4 * s, Math.min(p.r, 14 * s)), 0, Math.PI * 2); g.fillStyle = p.col ? toHex(p.col) : 'rgba(0,0,0,0)'; g.fill(); g.lineWidth = 2 * s; g.strokeStyle = '#fff'; g.stroke();
  });
}
