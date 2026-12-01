/* مصنع الشخصيات — الوجه من صورة.
   MediaPipe يقرأ 478 نقطة على الوجه (Apache 2.0)، ثم يُطابَق رأس GNM معها (FaceFit من XR Blocks، Apache 2.0)،
   ثم تُسقط الصورة على خريطة خامات الرأس: كل نقطة على الرأس تعرف أين تقع في الصورة، وهل تراها الكاميرا. */
import { FilesetResolver, FaceLandmarker } from './vendor/mediapipe/vision_bundle.mjs';
import { fitIdentity } from './vendor/gnm/FaceFit.js';

let LM = null, FIT = null;
async function landmarker() {
  if (LM) return LM;
  const fs = await FilesetResolver.forVisionTasks(new URL('./vendor/mediapipe', import.meta.url).href);
  LM = await FaceLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: new URL('./vendor/mediapipe/face_landmarker.task', import.meta.url).href }, runningMode: 'IMAGE', numFaces: 1, outputFaceBlendshapes: false });
  return LM;
}
async function fitPack() {
  if (FIT) return FIT;
  const [H, B] = await Promise.all([fetch(new URL('./vendor/gnm/gnm-fit.json', import.meta.url)).then(r => r.json()), fetch(new URL('./vendor/gnm/gnm-fit.bin', import.meta.url)).then(r => r.arrayBuffer())]);
  FIT = { H, B, basis: new Int8Array(B, H.basis, H.k * H.n * 3), scales: new Float32Array(B, H.scales, H.k), jb: new Float32Array(B, H.jointBasis, H.k * 12) };
  FIT.model = { identityBasis: FIT.basis, identityScales: FIT.scales, numVertices: H.n, identityDim: H.k };
  return FIT;
}
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
function median3(L) { if (!L.length) return null; return [0, 1, 2].map(k => { const a = L.map(c => c[k]).sort((x, y) => x - y); return a[a.length >> 1]; }); }

/* img: HTMLImageElement or canvas. Returns the face for a Kadr person, or {error} */
export async function faceFromPhoto(img, onStep) {
  const step = m => onStep && onStep(m);
  const k0 = Math.min(1, 1600 / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height)), Wd = Math.round((img.naturalWidth || img.width) * k0), Ht = Math.round((img.naturalHeight || img.height) * k0);
  const cv = document.createElement('canvas'); cv.width = Wd; cv.height = Ht; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, Wd, Ht);
  const px = g.getImageData(0, 0, Wd, Ht).data, aspect = Wd / Ht;
  step('أقرأ ملامح الوجه…'); const lmk = await landmarker(); const det = lmk.detect(cv);
  if (!det.faceLandmarks || !det.faceLandmarks.length) return { error: 'لم أجد وجهًا في الصورة. استعمل صورة قريبة وواضحة للوجه من الأمام.' };
  const L = det.faceLandmarks[0];
  step('أطابق شكل الرأس مع الوجه…'); const F = await fitPack(); if (typeof headLoad === 'function') await headLoad();
  const fit = fitIdentity(F.model, L, aspect, {});
  const H = GHEAD.H, n = H.n, T = new Float32Array(GHEAD.B, H.template, n * 3), P = T.slice(), K = F.H.k, stride = n * 3;
  for (let k = 0; k < K; k++) { const c = fit.identity[k] * F.scales[k]; if (!c) continue; for (let i = 0; i < stride; i++) P[i] += c * F.basis[k * stride + i]; }
  const J = Array.from(new Float32Array(GHEAD.B, H.joints, 12)); for (let k = 0; k < K; k++) for (let i = 0; i < 12; i++) J[i] += fit.identity[k] * F.jb[k * 12 + i];
  /* model point -> photo pixel (and depth towards the camera) */
  const { scale: s, rotation: R, translation: t } = fit.transform;
  const toImg = (x, y, z, out) => { const a = x - t[0], b = y - t[1], c = z - t[2]; const ox = (R[0] * a + R[3] * b + R[6] * c) / s, oy = (R[1] * a + R[4] * b + R[7] * c) / s, oz = (R[2] * a + R[5] * b + R[8] * c) / s; out[0] = ox / aspect * Wd; out[1] = -oy * Ht; out[2] = oz; return out; };
  const rotN = (x, y, z) => (R[2] * x + R[5] * y + R[8] * z); /* normal's component towards the camera */
  /* small 2D correction so eyes, lips and brows land exactly where MediaPipe saw them */
  const vts = new Uint16Array(FIT.B, FIT.H.vertices, FIT.H.count), lmi = new Uint16Array(FIT.B, FIT.H.landmarks, FIT.H.count);
  const ctrl = [], o3 = [0, 0, 0];
  for (let i = 0; i < FIT.H.count; i++) { const v = vts[i]; toImg(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], o3); const l = L[lmi[i]]; ctrl.push([o3[0], o3[1], l.x * Wd - o3[0], l.y * Ht - o3[1]]); }
  const sig = Math.max(8, Wd * .03), GR = 64; let gx0 = 1e9, gy0 = 1e9, gx1 = -1e9, gy1 = -1e9; ctrl.forEach(c => { gx0 = Math.min(gx0, c[0]); gy0 = Math.min(gy0, c[1]); gx1 = Math.max(gx1, c[0]); gy1 = Math.max(gy1, c[1]); });
  const padX = (gx1 - gx0) * .6, padY = (gy1 - gy0) * .6; gx0 -= padX; gx1 += padX; gy0 -= padY; gy1 += padY;
  const field = new Float32Array(GR * GR * 2);
  for (let j = 0; j < GR; j++) for (let i = 0; i < GR; i++) { const x = gx0 + (gx1 - gx0) * i / (GR - 1), y = gy0 + (gy1 - gy0) * j / (GR - 1); let sx = 0, sy = 0, sw = 1e-6; for (const c of ctrl) { const d2 = ((x - c[0]) ** 2 + (y - c[1]) ** 2) / (sig * sig); if (d2 > 9) continue; const w = Math.exp(-d2); sx += w * c[2]; sy += w * c[3]; sw += w; } const fade = Math.min(1, sw); field[(j * GR + i) * 2] = sx / sw * fade; field[(j * GR + i) * 2 + 1] = sy / sw * fade; }
  const corr = (x, y, out) => { const fx = (x - gx0) / (gx1 - gx0) * (GR - 1), fy = (y - gy0) / (gy1 - gy0) * (GR - 1); if (fx < 0 || fy < 0 || fx > GR - 1 || fy > GR - 1) return; const i = Math.floor(Math.min(GR - 2, fx)), j = Math.floor(Math.min(GR - 2, fy)), u = fx - i, v = fy - j;
    for (let k = 0; k < 2; k++) { const a = field[(j * GR + i) * 2 + k], b = field[(j * GR + i + 1) * 2 + k], c = field[((j + 1) * GR + i) * 2 + k], d = field[((j + 1) * GR + i + 1) * 2 + k]; out[k] += (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v; } };
  /* depth as the camera sees the head: what is hidden behind the nose or the cheek is not taken from the photo */
  step('أنقل صورتك إلى الرأس…');
  const src = new Uint16Array(GHEAD.B, H.uvSrc, H.nr), uv = new Float32Array(GHEAD.B, H.uv, H.nr * 2), tris = new Uint16Array(GHEAD.B, H.tris, H.ntris * 3), comp = new Uint8Array(GHEAD.B, H.component, n);
  const NM = new Float32Array(n * 3); { const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0]; for (let q = 0; q < tris.length; q += 3) { const i0 = src[tris[q]], i1 = src[tris[q + 1]], i2 = src[tris[q + 2]]; for (let k = 0; k < 3; k++) { a[k] = P[i1 * 3 + k] - P[i0 * 3 + k]; b[k] = P[i2 * 3 + k] - P[i0 * 3 + k]; } c[0] = a[1] * b[2] - a[2] * b[1]; c[1] = a[2] * b[0] - a[0] * b[2]; c[2] = a[0] * b[1] - a[1] * b[0]; for (const v of [i0, i1, i2]) for (let k = 0; k < 3; k++) NM[v * 3 + k] += c[k]; } for (let i = 0; i < n; i++) { const l = Math.hypot(NM[i * 3], NM[i * 3 + 1], NM[i * 3 + 2]) || 1; NM[i * 3] /= l; NM[i * 3 + 1] /= l; NM[i * 3 + 2] /= l; } }
  const IP = new Float32Array(n * 3); for (let i = 0; i < n; i++) { toImg(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], o3); IP[i * 3] = o3[0]; IP[i * 3 + 1] = o3[1]; IP[i * 3 + 2] = o3[2]; }
  const DS = 2, dw = Math.ceil(Wd / DS), dh = Math.ceil(Ht / DS), Z = new Float32Array(dw * dh).fill(-1e9);
  for (let q = 0; q < tris.length; q += 3) { const ii = [src[tris[q]], src[tris[q + 1]], src[tris[q + 2]]]; if (comp[ii[0]]) continue; const x = ii.map(i => IP[i * 3] / DS), y = ii.map(i => IP[i * 3 + 1] / DS), z = ii.map(i => IP[i * 3 + 2]);
    const den = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2]); if (Math.abs(den) < 1e-9) continue;
    for (let py = Math.max(0, Math.floor(Math.min(...y))); py <= Math.min(dh - 1, Math.ceil(Math.max(...y))); py++) for (let pxx = Math.max(0, Math.floor(Math.min(...x))); pxx <= Math.min(dw - 1, Math.ceil(Math.max(...x))); pxx++) {
      const w0 = ((y[1] - y[2]) * (pxx - x[2]) + (x[2] - x[1]) * (py - y[2])) / den, w1 = ((y[2] - y[0]) * (pxx - x[2]) + (x[0] - x[2]) * (py - y[2])) / den, w2 = 1 - w0 - w1; if (w0 < -.01 || w1 < -.01 || w2 < -.01) continue;
      const zz = w0 * z[0] + w1 * z[1] + w2 * z[2], o = py * dw + pxx; if (zz > Z[o]) Z[o] = zz; } }
  const zr = (() => { let a = 1e9, b = -1e9; for (let i = 0; i < n; i++) if (!comp[i]) { a = Math.min(a, IP[i * 3 + 2]); b = Math.max(b, IP[i * 3 + 2]); } return b - a; })();
  const sample = (x, y) => { x = Math.max(0, Math.min(Wd - 1.001, x)); y = Math.max(0, Math.min(Ht - 1.001, y)); const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, o = (j * Wd + i) * 4, o2 = o + Wd * 4; return [0, 1, 2].map(k => (px[o + k] * (1 - u) + px[o + 4 + k] * u) * (1 - v) + (px[o2 + k] * (1 - u) + px[o2 + 4 + k] * u) * v); };
  /* skin tone: the cheeks */
  const cheek = []; for (const id of [50, 280, 101, 330, 187, 411]) { const l = L[id]; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) cheek.push(sample(l.x * Wd + dx, l.y * Ht + dy)); }
  const skin = median3(cheek) || [200, 160, 130];
  /* below the chin the photo shows collars and shadows: the neck takes the skin tone instead */
  const chinV = vts[Array.from(lmi).indexOf(152)], chinMY = chinV !== undefined ? P[chinV * 3 + 1] : -1e9;
  /* only the face oval (raised over the hair) is trusted: beside it the photo shows ears, wall or shadow */
  const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
  const eyePY = (L[33].y + L[263].y) / 2 * Ht, topPY = L[10].y * Ht, ovH = (L[152].y - L[10].y) * Ht, fadeP = .035 * ovH;
  const poly = OVAL.map(i => { const y = L[i].y * Ht, t = Math.max(0, Math.min(1, (eyePY - y) / Math.max(1, eyePY - topPY))); return [L[i].x * Wd, y - ovH * .16 * t * t]; });
  const ovalW = (x, y) => { let inside = false, dm = 1e9; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside; const dx = xj - xi, dy = yj - yi, t = Math.max(0, Math.min(1, ((x - xi) * dx + (y - yi) * dy) / (dx * dx + dy * dy || 1))); dm = Math.min(dm, Math.hypot(x - xi - t * dx, y - yi - t * dy)); } return inside ? Math.min(1, dm / fadeP) : 0; };
  /* the texture */
  const TS = 1024, tc = document.createElement('canvas'); tc.width = tc.height = TS; const tg = tc.getContext('2d'); const img2 = tg.createImageData(TS, TS), d = img2.data, filled = new Uint8Array(TS * TS);
  const q3 = [0, 0, 0];
  for (let q = 0; q < tris.length; q += 3) { const r = [tris[q], tris[q + 1], tris[q + 2]], ii = r.map(k => src[k]); if (comp[ii[0]]) continue;
    const ux = r.map(k => uv[k * 2] * TS), uy = r.map(k => (1 - uv[k * 2 + 1]) * TS), den = (uy[1] - uy[2]) * (ux[0] - ux[2]) + (ux[2] - ux[1]) * (uy[0] - uy[2]); if (Math.abs(den) < 1e-9) continue;
    const e = -1.5 / Math.sqrt(Math.abs(den));
    for (let py = Math.max(0, Math.floor(Math.min(...uy) - 1)); py <= Math.min(TS - 1, Math.ceil(Math.max(...uy) + 1)); py++) for (let pxx = Math.max(0, Math.floor(Math.min(...ux) - 1)); pxx <= Math.min(TS - 1, Math.ceil(Math.max(...ux) + 1)); pxx++) {
      const X0 = pxx + .5, Y0 = py + .5, w0 = ((uy[1] - uy[2]) * (X0 - ux[2]) + (ux[2] - ux[1]) * (Y0 - uy[2])) / den, w1 = ((uy[2] - uy[0]) * (X0 - ux[2]) + (ux[0] - ux[2]) * (Y0 - uy[2])) / den, w2 = 1 - w0 - w1; if (w0 < e || w1 < e || w2 < e) continue;
      const W3 = [w0, w1, w2]; let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0, my = 0, mz = 0; ii.forEach((v, k) => { x += IP[v * 3] * W3[k]; y += IP[v * 3 + 1] * W3[k]; z += IP[v * 3 + 2] * W3[k]; nx += NM[v * 3] * W3[k]; ny += NM[v * 3 + 1] * W3[k]; nz += NM[v * 3 + 2] * W3[k]; my += P[v * 3 + 1] * W3[k]; mz += P[v * 3 + 2] * W3[k]; });
      const facing = rotN(nx, ny, nz); let w = sm(.12, .42, facing) * sm(chinMY - .035, chinMY - .008, my), col = skin;
      if (w > 0) { q3[0] = x; q3[1] = y; corr(x, y, q3); const zb = Z[Math.min(dh - 1, Math.max(0, Math.round(q3[1] / DS))) * dw + Math.min(dw - 1, Math.max(0, Math.round(q3[0] / DS)))]; if (zb > -1e8 && z < zb - zr * .035) w = 0; if (q3[0] < 1 || q3[1] < 1 || q3[0] > Wd - 2 || q3[1] > Ht - 2) w = 0; if (w > 0) w *= ovalW(q3[0], q3[1]); if (w > 0) { const c = sample(q3[0], q3[1]); col = [0, 1, 2].map(k => c[k] * w + skin[k] * (1 - w)); } }
      const o = (py * TS + pxx) * 4; d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255; filled[py * TS + pxx] = 1; } }
  /* grow the islands a few pixels so seams and mipmaps never show black */
  for (let pass = 0; pass < 6; pass++) { const add = []; for (let y = 1; y < TS - 1; y++) for (let x = 1; x < TS - 1; x++) { const i = y * TS + x; if (filled[i]) continue; let r = 0, g2 = 0, b = 0, k = 0; for (const j of [i - 1, i + 1, i - TS, i + TS]) if (filled[j]) { r += d[j * 4]; g2 += d[j * 4 + 1]; b += d[j * 4 + 2]; k++; } if (k) add.push([i, r / k, g2 / k, b / k]); } add.forEach(([i, r, g2, b]) => { d[i * 4] = r; d[i * 4 + 1] = g2; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; filled[i] = 1; }); }
  for (let i = 0; i < TS * TS; i++) if (!filled[i]) { d[i * 4] = skin[0]; d[i * 4 + 1] = skin[1]; d[i * 4 + 2] = skin[2]; d[i * 4 + 3] = 255; }
  tg.putImageData(img2, 0, 0);
  /* eyes and hair colour from the photo */
  const irisPts = []; for (const id of [468, 473]) { const c = L[id], r = Math.max(2, Math.hypot((L[id === 468 ? 469 : 474].x - c.x) * Wd, (L[id === 468 ? 469 : 474].y - c.y) * Ht) * .7); for (let a = 0; a < 6.28; a += .5) for (const rr of [.55, .8]) irisPts.push(sample(c.x * Wd + Math.cos(a) * r * rr, c.y * Ht + Math.sin(a) * r * rr)); }
  const iris = median3(irisPts) || [70, 46, 28];
  const top = L[10], chin = L[152], fh = Math.hypot((chin.x - top.x) * Wd, (chin.y - top.y) * Ht), hairPts = []; for (let dx = -.12; dx <= .12; dx += .03) for (const dy of [.08, .12]) hairPts.push(sample(top.x * Wd + dx * fh, top.y * Ht - dy * fh));
  const hairC = median3(hairPts);
  /* store: per-vertex difference from the template (int16, 0.01 mm), joints, texture */
  const q = 1e-5, dv = new Int16Array(n * 3); for (let i = 0; i < n * 3; i++) dv[i] = Math.max(-32767, Math.min(32767, Math.round((P[i] - T[i]) / q)));
  return { face: { v: bytesToB64(new Uint8Array(dv.buffer)), q, j: J.map(x => +x.toFixed(5)), tex: tc.toDataURL('image/jpeg', .9), iris: hex(iris.map(v => v * .9)), skin: hex(skin), sig: Date.now().toString(36) }, hairC: hairC ? hex(hairC) : null, landmarks: L, canvas: cv };
}
