/* كادر — the phone as a camera: turn it to look, sticks to walk the camera through the set, record the move into the shot.
   On a computer the sticks, the mouse and W A S D / Q E do the same. Also: the real location photo behind the actors,
   and augmented reality (Chrome on Android) to see the actors standing in the real place. */
const VC = { on: false, cam: null, base: null, q0: null, ori: null, mv: [0, 0], lk: [0, 0], up: 0, rec: false, frames: [], t0: 0, shot: null, keys: new Set() };
const _qz = new THREE.Vector3(0, 0, 1), _qe = new THREE.Euler(), _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(-Math.sqrt(.5), 0, 0, Math.sqrt(.5));
function deviceQuat(o) {
  const q = new THREE.Quaternion(), ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  _qe.set((o.beta || 0) * D2R, (o.alpha || 0) * D2R, -(o.gamma || 0) * D2R, 'YXZ'); q.setFromEuler(_qe); q.multiply(_q1); q.multiply(_q0.setFromAxisAngle(_qz, -ang * D2R)); return q;
}
function onOri(e) { if (e.alpha == null && e.beta == null) return; VC.ori = { alpha: e.alpha, beta: e.beta, gamma: e.gamma }; }
function camQuat(c) { return new THREE.Quaternion().setFromEuler(new THREE.Euler((c.pitch || 0) * D2R, ((c.yaw || 0) + 180) * D2R, -(c.roll || 0) * D2R, 'YXZ')); }
function setFromQuat(c, q) { const e = new THREE.Euler().setFromQuaternion(q, 'YXZ'); c.pitch = +(e.x / D2R).toFixed(1); c.yaw = +(((e.y / D2R - 180) % 360 + 540) % 360 - 180).toFixed(1); c.roll = +(-e.z / D2R).toFixed(1); }
function vcamStart() {
  let c = camById(RT.cam); if (!c) { toast('أضف كاميرا أولًا'); return; }
  if (c.mode !== 'free') { const d = JSON.parse(JSON.stringify(c)); d.id = nid('c'); d.name = camName(ST.cams.length); freezeCam(d); delete d.path; ST.cams.push(d); c = d; RT.cam = c.id; toast(`نسخة حرة من الكاميرا: ${c.name}`); }
  Object.assign(VC, { on: true, cam: c, base: null, q0: null, mv: [0, 0], lk: [0, 0], up: 0, rec: false, frames: [] });
  RT.src = c.id; RT.playing = false; setView('cam'); document.body.classList.add('vcam');
  if (window.DeviceOrientationEvent) { if (typeof DeviceOrientationEvent.requestPermission === 'function') DeviceOrientationEvent.requestPermission().catch(() => { }); addEventListener('deviceorientation', onOri); }
  vcamUI(); setTimeout(onResize, 30); RT.dirty = true;
}
function vcamStop(keep) {
  if (VC.rec) vcamRec(); VC.on = false; removeEventListener('deviceorientation', onOri); document.body.classList.remove('vcam'); const el = $('#vcam'); if (el) el.remove();
  commit(); setTimeout(onResize, 30); RT.dirty = true;
}
function vcamUI() {
  let el = $('#vcam'); if (el) el.remove(); el = document.createElement('div'); el.id = 'vcam';
  el.innerHTML = `<div class="vtop"><button data-vc="end">إنهاء</button><span id="vcInfo"></span><button data-vc="re" title="أعد اتجاه الهاتف إلى نقطة البداية">⟲ ضبط</button></div>
  <div class="stick" data-st="mv"><i></i><small>تحرك</small></div><div class="stick r" data-st="lk"><i></i><small>انظر</small></div>
  <div class="vside"><button data-vc="up">▲</button><button data-vc="dn">▼</button><button data-vc="lz">عدسة −</button><button data-vc="lzp">عدسة +</button></div>
  <button class="vrec" data-vc="rec" aria-label="سجّل الحركة"><span></span></button>`;
  $('#mon').appendChild(el);
  el.addEventListener('click', e => { const b = e.target.closest('[data-vc]'); if (!b) return; const A = b.dataset.vc, c = VC.cam;
    if (A === 'end') vcamStop(); else if (A === 're') { VC.base = null; VC.q0 = null; } else if (A === 'rec') vcamRec();
    else if (A === 'lz') c.lens = clamp(Math.round(c.lens / 1.15), 8, 300); else if (A === 'lzp') c.lens = clamp(Math.round(c.lens * 1.15), 8, 300); RT.dirty = true; });
  const hold = (b, v) => { const s = () => VC.up = v, x = () => VC.up = 0; b.addEventListener('pointerdown', s); b.addEventListener('pointerup', x); b.addEventListener('pointerleave', x); b.addEventListener('pointercancel', x); };
  hold(el.querySelector('[data-vc=up]'), 1); hold(el.querySelector('[data-vc=dn]'), -1);
  el.querySelectorAll('.stick').forEach(st => {
    const k = st.dataset.st, knob = st.querySelector('i'); let id = null, cx = 0, cy = 0;
    st.addEventListener('pointerdown', e => { id = e.pointerId; st.setPointerCapture(id); const r = st.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; e.stopPropagation(); });
    st.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const R = st.offsetWidth / 2, dx = clamp((e.clientX - cx) / R, -1, 1), dy = clamp((e.clientY - cy) / R, -1, 1); VC[k] = [dx, dy]; knob.style.transform = `translate(${dx * R * .6}px,${dy * R * .6}px)`; });
    const end = e => { if (e.pointerId !== id) return; id = null; VC[k] = [0, 0]; knob.style.transform = ''; }; st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
  });
}
/* every frame: phone turn + sticks + keys move the camera; while recording, the pose is written down */
function vcamTick(dt) {
  if (!VC.on) return; const c = VC.cam; if (!c || !camById(c.id)) { vcamStop(); return; }
  const K = VC.keys, kx = (K.has('d') ? 1 : 0) - (K.has('a') ? 1 : 0), kz = (K.has('s') ? 1 : 0) - (K.has('w') ? 1 : 0), ky = (K.has('e') ? 1 : 0) - (K.has('q') ? 1 : 0);
  const sp = 1.6 * dt, yaw = (c.yaw || 0) * D2R, fx = Math.sin(yaw), fz = Math.cos(yaw), mx = VC.mv[0] + kx, mz = -(VC.mv[1] + kz);
  if (mx || mz) { c.px = +((c.px || 0) + (fx * mz - fz * mx) * sp).toFixed(3); c.pz = +((c.pz || 0) + (fz * mz + fx * mx) * sp).toFixed(3); }
  const up = VC.up + ky; if (up) c.py = +clamp((c.py == null ? 1.5 : c.py) + up * sp * .7, .05, 30).toFixed(3);
  if (VC.lk[0] || VC.lk[1]) { c.yaw = +((c.yaw || 0) - VC.lk[0] * 70 * dt).toFixed(1); c.pitch = +clamp((c.pitch || 0) - VC.lk[1] * 50 * dt, -85, 85).toFixed(1); VC.base = null; }
  if (VC.ori) { const q = deviceQuat(VC.ori); if (!VC.base) { VC.base = camQuat(c); VC.q0 = q.clone().invert(); } else { const rel = VC.q0.clone().multiply(q); setFromQuat(c, VC.base.clone().multiply(rel)); } }
  delete c.look;
  if (VC.rec) { const t = RT.t - VC.t0; VC.frames.push({ t: +t.toFixed(3), px: c.px, py: c.py, pz: c.pz, yaw: c.yaw, pitch: c.pitch, roll: c.roll || 0, lens: c.lens }); if (!RT.playing) vcamRec(); }
  const info = $('#vcInfo'); if (info) info.textContent = `${c.name} · ${c.lens}mm · ارتفاع ${(+c.py || 1.5).toFixed(2)} م${VC.rec ? ' · ● تسجيل ' + (RT.t - VC.t0).toFixed(1) + ' ث' : VC.ori ? ' · الهاتف يوجّه الكاميرا' : ''}`;
  RT.dirty = true;
}
function vcamRec() {
  const c = VC.cam, btn = document.querySelector('#vcam .vrec');
  if (!VC.rec) {
    const st = shotStarts(); let i = ST.shots.findIndex(s => s.cam === c.id); if (i < 0) { ST.shots.push({ id: nid('s'), cam: c.id, dur: 6, trans: 'cut' }); i = ST.shots.length - 1; }
    VC.shot = ST.shots[i]; delete c.path; VC.frames = []; VC.t0 = shotStarts()[i]; RT.t = VC.t0; RT.src = 'edit'; VC.rec = true; RT.playing = true; RT.lastShot = -1; if (window.audioPrime) audioPrime();
    VC.shot.dur = Math.max(VC.shot.dur, 30); if (btn) btn.classList.add('on'); toast('بدأ التسجيل: تحرك بالكاميرا، واضغط مرة أخرى للإيقاف'); return;
  }
  VC.rec = false; RT.playing = false; if (btn) btn.classList.remove('on');
  const F = VC.frames, len = F.length ? F[F.length - 1].t : 0; if (len < .3) { toast('التسجيل قصير جدًا'); return; }
  const out = []; let last = -1; F.forEach(f => { if (f.t - last >= 1 / 15) { out.push(f); last = f.t; } }); if (out[out.length - 1] !== F[F.length - 1]) out.push(F[F.length - 1]);
  c.path = out; c.move = 'static'; VC.shot.dur = +len.toFixed(2); RT.src = c.id; commit(); toast(`سُجّلت حركة الكاميرا ${c.name}: ${len.toFixed(1)} ث`);
}
/* a recorded camera path, followed while the shot plays */
function pathPose(c, lt) {
  const P = c.path; if (!P || P.length < 2 || (VC.on && VC.cam === c)) return null;
  if (lt <= P[0].t) return P[0]; if (lt >= P[P.length - 1].t) return P[P.length - 1];
  let a = 0, b = P.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (P[m].t <= lt) a = m; else b = m; }
  const A = P[a], B = P[b], k = (lt - A.t) / Math.max(1e-4, B.t - A.t), L = (x, y) => x + (y - x) * k, Ly = (x, y) => { let d = ((y - x + 540) % 360) - 180; return x + d * k; };
  return { px: L(A.px, B.px), py: L(A.py, B.py), pz: L(A.pz, B.pz), yaw: Ly(A.yaw, B.yaw), pitch: L(A.pitch, B.pitch), roll: L(A.roll, B.roll), lens: L(A.lens, B.lens) };
}
addEventListener('keydown', e => { if (VC.on && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { VC.keys.add(e.key.toLowerCase()); if (e.key === ' ') { e.preventDefault(); vcamRec(); } } });
addEventListener('keyup', e => VC.keys.delete(e.key.toLowerCase()));

/* ---------- the real location as the whole background of the shot ---------- */
let PLATE = { tex: null, catcher: null };
function plateOn() { return !!(ST.bd && ST.bd.mode === 'plate' && bdMesh && bdMesh.material && bdMesh.material.map); }
function plateHook(cam) {
  if (!scene) return;
  const on = plateOn() && cam !== dirCam && !(typeof planCam !== 'undefined' && cam === planCam);
  if (!PLATE.catcher) { PLATE.catcher = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: .42 })); PLATE.catcher.rotation.x = -Math.PI / 2; PLATE.catcher.position.y = .002; PLATE.catcher.receiveShadow = true; PLATE.catcher.visible = false; scene.add(PLATE.catcher); }
  if (on) {
    const t = bdMesh.material.map, img = t.image, ia = img ? img.width / img.height : 1.6, fa = aspV();
    t.repeat.set(ia > fa ? fa / ia : 1, ia > fa ? 1 : ia / fa); t.offset.set((1 - t.repeat.x) / 2 + (ST.bd.ox || 0) * (1 - t.repeat.x) / 2, (1 - t.repeat.y) / 2 + (ST.bd.oy || 0) * (1 - t.repeat.y) / 2); t.updateMatrix(); t.matrixAutoUpdate = true;
    scene.background = t; if (envG) envG.visible = false; if (SKY) SKY.mesh.visible = false; bdMesh.visible = false; PLATE.catcher.visible = true;
  } else if (PLATE.catcher.visible || scene.background) { scene.background = null; if (envG) envG.visible = true; if (SKY) SKY.mesh.visible = true; PLATE.catcher.visible = false; }
}

/* ---------- augmented reality: Chrome on Android ---------- */
const AR = { ok: false, session: null, ref: null, hit: null, placed: false, reticle: null, origin: new THREE.Vector3() };
function arCheck() { if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-ar').then(ok => { AR.ok = ok; if (TAB === 'cams') renderPanel(); }).catch(() => { }); }
async function arStart() {
  if (!AR.ok) { openModal('الواقع المعزز', `<p>يعمل الواقع المعزز في متصفح Chrome على هاتف أندرويد يدعم ARCore.</p><p class="note">افتح نسخة الويب في Chrome على الهاتف: <bdi dir="ltr">hamzaboumhraz-prog.github.io/Kadr</bdi>، ثم انقل مشروعك إليها بملف المشروع (تصدير ثم فتح).</p>`); return; }
  let s; try { s = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'local-floor'], optionalFeatures: ['dom-overlay'], domOverlay: { root: document.body } }); } catch (e) { toast('تعذّر تشغيل الواقع المعزز'); return; }
  AR.session = s; AR.placed = false; renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); await renderer.xr.setSession(s);
  AR.ref = await s.requestReferenceSpace('local-floor'); const viewer = await s.requestReferenceSpace('viewer'); AR.hit = await s.requestHitTestSource({ space: viewer });
  if (!AR.reticle) { AR.reticle = new THREE.Mesh(new THREE.RingGeometry(.12, .16, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2a23a })); AR.reticle.matrixAutoUpdate = false; scene.add(AR.reticle); }
  AR.root = AR.root || new THREE.Group(); scene.add(AR.root); ST.items.forEach(x => { const o = OBJ[x.id]; if (o) AR.root.attach(o.root); });
  if (envG) envG.visible = false; if (SKY) SKY.mesh.visible = false; scene.background = null; HND.rot.visible = false;
  s.addEventListener('select', () => { if (AR.reticle.visible) { AR.reticle.matrix.decompose(AR.root.position, new THREE.Quaternion(), new THREE.Vector3()); AR.placed = true; RT.t = 0; RT.playing = true; } });
  s.addEventListener('end', arEnd);
  renderer.setAnimationLoop((ts, frame) => {
    if (frame && AR.hit && !AR.placed) { const hs = frame.getHitTestResults(AR.hit); AR.reticle.visible = hs.length > 0; if (hs.length) AR.reticle.matrix.fromArray(hs[0].getPose(AR.ref).transform.matrix); } else if (AR.reticle) AR.reticle.visible = false;
    if (RT.playing) { RT.t += 1 / 60; if (RT.t > totalDur()) RT.t = 0; }
    applyAll(RT.t); AR.root.children.forEach(r => { }); renderer.render(scene, renderer.xr.getCamera(shotCam));
  });
  toast('وجّه الهاتف نحو الأرض ثم المس الشاشة لوضع المشهد');
}
function arEnd() {
  renderer.setAnimationLoop(null); renderer.xr.enabled = false; if (AR.root) { [...AR.root.children].forEach(r => scene.attach(r)); AR.root.position.set(0, 0, 0); }
  if (AR.reticle) AR.reticle.visible = false; if (envG) envG.visible = true; if (SKY) SKY.mesh.visible = true; AR.session = null; RT.playing = false; onResize(); RT.dirty = true;
}
function vcamSection() {
  return `<section><h3>تصوير بالهاتف والموقع الحقيقي</h3>
  <div class="btns"><button class="btn pri" data-act="vcam">🎥 الهاتف كاميرا (كاميرا افتراضية)</button><button class="btn" data-act="arGo">${AR.ok ? '' : '◌ '}الممثلون في المكان الحقيقي (AR)</button></div>
  <p class="note">الكاميرا الافتراضية: أدر الهاتف لتنظر، والعصا اليسرى للتحرك، والزر الأحمر لتسجيل حركة الكاميرا في اللقطة. على الحاسوب: العصوان أو W A S D و Q E، والمسافة للتسجيل.</p>
  <p class="note">صورة الموقع كخلفية كاملة للكادر: من «المشهد» ← صورة خلفية ← «خلفية الكادر كاملة»، ثم اضبط ارتفاع الكاميرا وميلها كما صوّرت.</p></section>`;
}
function vcamAct(A) { if (A === 'vcam') { vcamStart(); return true; } if (A === 'arGo') { arStart(); return true; } if (A === 'bdPlate') { ST.bd = ST.bd || { follow: 1, dist: 12 }; ST.bd.mode = ST.bd.mode === 'plate' ? null : 'plate'; commit(); return true; } return false; }

setTimeout(arCheck, 1500);
