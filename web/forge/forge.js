'use strict';
/* كادر — مصنع الشخصيات.
   1) من صورة: محرك القياسات يقرأ صورة شخص ويبني شخصية كادر بقياساته وألوانه (تمشي وتتكلم وتعبّر داخل كادر).
   2) نموذج GLB: يجهّز أي نموذج ثلاثي الأبعاد لكادر: الطول الحقيقي، الوقوف على الأرض، الاتجاه، تخفيف المثلثات والخامات.
   كل شيء يعمل على الجهاز، ويُرسل مباشرة إلى «مكتبتي» في كادر (نفس ذاكرة المتصفح) أو يُنزَّل ملفًا. */
const $ = (s, r) => (r || document).querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const slug = s => String(s || 'asset').toLowerCase().replace(/[^a-z0-9؀-ۿ_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'asset';
const F = { tab: 'photo', real: true, sex: 'm', h: 175, name: '', P: null, R: null, spec: null, G: null, busy: false };

let toastT = 0;
function toast(html, ms) { const t = $('#toast'); t.innerHTML = html; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms || 3200); }
function busy(msg) { const b = $('#busy'); b.textContent = msg || ''; b.classList.toggle('on', !!msg); F.busy = !!msg; }

/* ---------- the 3D preview ---------- */
const V = { o: { th: .45, ph: .1, d: 4.4, ty: .9 }, drag: null, pts: new Map(), idle: 0 };
function initView() {
  const cv = $('#view');
  V.r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
  V.r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); V.r.outputEncoding = THREE.sRGBEncoding; V.r.toneMapping = THREE.ACESFilmicToneMapping;
  V.r.shadowMap.enabled = true; V.r.shadowMap.type = THREE.PCFSoftShadowMap;
  V.sc = new THREE.Scene(); V.sc.background = new THREE.Color('#3a2d26');
  V.cam = new THREE.PerspectiveCamera(30, 1, .03, 400);
  V.sc.add(new THREE.HemisphereLight('#fff3e2', '#3a2e26', .95));
  const key = new THREE.DirectionalLight('#fff1dc', 1.7); key.position.set(2.2, 4.5, 3.4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 3, bottom: -1, near: .5, far: 15 }); key.shadow.bias = -.0004; V.sc.add(key); V.key = key;
  const fill = new THREE.DirectionalLight('#cfe0ff', .5); fill.position.set(-3, 2, -2.5); V.sc.add(fill);
  const gnd = new THREE.Mesh(new THREE.CircleGeometry(2.6, 72), new THREE.MeshStandardMaterial({ color: '#2a201a', roughness: 1 })); gnd.rotation.x = -Math.PI / 2; gnd.receiveShadow = true; V.sc.add(gnd); V.gnd = gnd;
  const ring = new THREE.Mesh(new THREE.RingGeometry(.48, .5, 64), new THREE.MeshBasicMaterial({ color: '#4d2c25' })); ring.rotation.x = -Math.PI / 2; ring.position.y = .002; V.sc.add(ring);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(.05, .12, 3), new THREE.MeshBasicMaterial({ color: '#f2a23a' })); arrow.rotation.x = Math.PI / 2; arrow.position.set(0, .003, .62); V.sc.add(arrow); /* «الأمام»: كادر يعتبر +z وجه الشخصية */
  V.hold = new THREE.Group(); V.sc.add(V.hold);
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); V.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); V.idle = performance.now(); });
  cv.addEventListener('pointermove', e => {
    const p = V.pts.get(e.pointerId); if (!p) return;
    if (V.pts.size === 1) { V.o.th -= (e.clientX - p.x) * .008; V.o.ph = cl(V.o.ph + (e.clientY - p.y) * .006, -.25, 1.3); }
    else if (V.pts.size === 2) { const q = [...V.pts.values()], d0 = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y); p.x = e.clientX; p.y = e.clientY; const q2 = [...V.pts.values()], d1 = Math.hypot(q2[0].x - q2[1].x, q2[0].y - q2[1].y); if (d0 > 0 && d1 > 0) V.o.d = cl(V.o.d * d0 / d1, .4, 60); }
    p.x = e.clientX; p.y = e.clientY; V.idle = performance.now();
  });
  const up = e => { V.pts.delete(e.pointerId); }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); V.o.d = cl(V.o.d * Math.exp(e.deltaY * .0012), .4, 60); V.idle = performance.now(); }, { passive: false });
  const fit = () => { const r = cv.parentElement.getBoundingClientRect(); V.r.setSize(r.width, r.height, false); V.cam.aspect = r.width / Math.max(1, r.height); V.cam.updateProjectionMatrix(); };
  new ResizeObserver(fit).observe(cv.parentElement); fit();
  const loop = () => {
    requestAnimationFrame(loop); if (document.hidden) return;
    if (!V.pts.size && performance.now() - V.idle > 2500) V.o.th += .003;
    const o = V.o, c = Math.cos(o.ph); V.cam.position.set(Math.sin(o.th) * c * o.d, o.ty + Math.sin(o.ph) * o.d, Math.cos(o.th) * c * o.d); V.cam.lookAt(0, o.ty, 0);
    V.r.render(V.sc, V.cam);
  };
  loop();
}
function disposeTree(o) { o.traverse(n => { if (n.geometry) n.geometry.dispose(); }); }
function show(obj, keepView) {
  while (V.hold.children.length) { const c = V.hold.children[0]; V.hold.remove(c); if (c.userData.dispose) disposeTree(c); }
  if (!obj) return; V.hold.add(obj); obj.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  if (keepView) return;
  const b = new THREE.Box3().setFromObject(obj), hgt = Math.max(.05, b.max.y - b.min.y), wid = Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
  V.o.ty = b.min.y + hgt * .52; V.o.d = Math.max(hgt, wid * .8) * 2.6 + .3;
  const s = Math.max(1.2, Math.max(hgt, wid)); V.gnd.scale.setScalar(s / 1.8); Object.assign(V.key.shadow.camera, { left: -s, right: s, top: s * 1.3, bottom: -s * .3 }); V.key.shadow.camera.updateProjectionMatrix();
}

/* ---------- Kadr's library (same browser storage as the app) and files ---------- */
function libDB() { return new Promise((res, rej) => { const r = indexedDB.open('kadr-lib', 1); r.onupgradeneeded = () => r.result.createObjectStore('assets', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function libSave(a) { const db = await libDB(); try { await new Promise((res, rej) => { const tx = db.transaction('assets', 'readwrite'); tx.objectStore('assets').put(a); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); } finally { db.close(); } }
async function saveFile(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
  if (window.KadrDesktop) { try { const p = await KadrDesktop.save(name, await blob.arrayBuffer()); toast(p ? 'حُفظ في: <bdi dir="ltr">' + esc(p) + '</bdi>' : 'لم يُحفظ الملف'); } catch (e) { toast('تعذّر الحفظ: ' + esc(e && e.message || e)); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
function exportGLB(root, clips, maxTex) {
  return new Promise((res, rej) => { try { new THREE.GLTFExporter().parse(root, r => res(r), { binary: true, animations: clips || [], maxTextureSize: maxTex || 4096, onlyVisible: true, embedImages: true }); } catch (e) { rej(e); } });
}
const added = (name) => toast(`«${esc(name)}» في مكتبة كادر ← العناصر ← مكتبتي. <a href="../index.html">افتح كادر</a>`, 6000);

/* ---------- panel ---------- */
const chip = (t, on, attrs) => `<button class="chip${on ? ' on' : ''}" ${attrs}>${t}</button>`;
const sw = (c, k) => `<button class="sw" style="background:${c}" data-k="${k}" data-v="${c}" aria-label="${c}"></button>`;
function render() {
  const tabs = `<div class="tabs">${[['photo', 'قياسات من صورة'], ['ai', 'توليد واقعي'], ['glb', 'نموذج GLB']].map(([k, t]) => `<button class="${F.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>`;
  $('#panel').innerHTML = tabs + (F.tab === 'photo' ? photoPanel() : F.tab === 'ai' ? aiPanel() : glbPanel());
  if (F.tab === 'photo' && F.P && F.R) { const c = $('#pcv'); if (c) drawReading(F.P, F.R, c); }
  if (F.tab === 'ai') aiAfterRender();
  meas();
}
function meas() {
  const m = $('#meas');
  if (F.tab === 'photo' && F.spec) m.textContent = `الطول ${F.spec.h} سم` + (F.R && F.R.meas ? ` · الكتفان ${F.R.meas.shoulders} سم · الخصر ${F.R.meas.waist} سم` : '');
  else if (F.tab === 'glb' && F.G) m.textContent = `الطول ${F.G.h} سم · ${F.G.tris.toLocaleString('ar-MA')} مثلث`;
  else m.textContent = '';
}

/* ---------- 1) from a photo ---------- */
function photoPanel() {
  const s = F.spec;
  let h = `<p class="note">صورة واحدة من الرأس إلى القدمين، من الأمام، وأنت واقف والذراعان مبعدتان قليلًا عن الجسم، بخلفية بسيطة وإضاءة جيدة.</p>
  <div class="row"><span>الاسم</span><input type="text" id="nm" value="${esc(F.name)}" placeholder="مثلًا: حمزة"></div>
  <div class="row"><span>الجنس</span><div class="chips">${chip('رجل', F.sex === 'm', 'data-sex="m"')}${chip('امرأة', F.sex === 'f', 'data-sex="f"')}</div></div>
  <div class="row"><span>الطول الحقيقي</span><input type="range" min="50" max="215" step="1" value="${F.h}" data-in="h"><output>${F.h} سم</output></div>
  <div class="drop" id="dropImg" data-pick="img">${F.P ? 'اختر صورة أخرى' : 'اختر صورة أو اسحبها إلى هنا'}</div>
  <details class="card"${F.cardOpen ? ' open' : ''}><summary>بطاقة القياسات من الذكاء الاصطناعي (اختياري)</summary>
  <p class="note">أرسل الصورة إلى Claude أو أي مساعد مع الطلب الجاهز، ثم الصق جوابه هنا. البرنامج يطبّق القياسات والألوان على الشخصية، وأنت تصحّح الباقي.</p>
  <div class="btns"><button class="btn" data-do="copyPrompt">انسخ الطلب الجاهز</button></div>
  <textarea id="card" rows="5" dir="ltr" placeholder="{ &quot;h&quot;: 175, ... }" style="width:100%;border-radius:9px;border:1px solid var(--line);background:var(--bg);padding:8px;font:13px/1.4 monospace"></textarea>
  <div class="btns"><button class="btn pri" data-do="applyCard">طبّق البطاقة</button></div></details>`;
  if (F.P) h += `<div class="photo"><canvas id="pcv"></canvas></div>`;
  if (F.R) h += F.R.warn.map(w => `<p class="note warn">${esc(w)}</p>`).join('');
  if (F.R && F.R.ok) h += `<p class="note">النقاط الملونة هي المواضع التي أُخذت منها الألوان، والخطوط الزرقاء هي القياسات. صحّح ما تراه خطأ، والمعاينة تتغير مباشرة.</p>`;
  if (s) h += editor(s);
  return h;
}
function editor(s) {
  const acc = s.acc || {};
  const mh = s.mh || {}, sl = (t, k, a, b) => `<div class="row"><span>${t}</span><input type="range" min="${a}" max="${b}" step=".05" value="${mh[k] != null ? mh[k] : (k === 'muscle' ? .5 : 0)}" data-mh="${k}"><output>${Math.round((mh[k] != null ? mh[k] : (k === 'muscle' ? .5 : 0)) * 100)}</output></div>`;
  return `<h3>الشخصية</h3>
  <div class="row"><span>المظهر</span><div class="chips">${chip('واقعي', !!s.real, 'data-k="real" data-v="1"')}${chip('كرتوني', !s.real, 'data-k="real" data-v="0"')}</div></div>
  ${s.real ? `<details class="card" open><summary>الجسم والوجه</summary>
  ${sl('العضلات', 'muscle', 0, 1)}${sl('الكتفان', 'shoulders', -1, 1)}${sl('الصدر', 'bust', -1, 1)}${sl('الخصر', 'waist', -1, 1)}${sl('الورك', 'hips', -1, 1)}${sl('البطن', 'belly', -1, 1)}${sl('الذراعان', 'arms', -1, 1)}${sl('الفخذان', 'thighs', -1, 1)}${sl('طول الساقين', 'legs', -1, 1)}${sl('امتلاء الوجه', 'face', -1, 1)}
  <div class="row"><span>شكل الرأس</span><div class="chips">${[['', 'عادي'], ['oval', 'بيضوي'], ['round', 'مستدير'], ['square', 'مربع'], ['rectangular', 'مستطيل'], ['triangular', 'مثلث'], ['diamond', 'ماسي']].map(([k, t]) => chip(t, (mh.head || '') === k, `data-mhh="${k}"`)).join('')}</div></div></details>` : ''}
  <div class="row"><span>العمر</span><div class="chips">${chip('بالغ', s.age !== 'child', 'data-k="age" data-v="adult"')}${chip('طفل', s.age === 'child', 'data-k="age" data-v="child"')}</div></div>
  <div class="row"><span>البنية</span><input type="range" min=".75" max="1.45" step=".01" value="${s.build}" data-in="build"><output>${Math.round(s.build * 100)}%</output></div>
  <div class="row"><span>البشرة</span><input type="color" value="${s.skin}" data-in="skin"><div class="chips">${SKINS.map(c => sw(c, 'skin')).join('')}</div></div>
  <div class="row"><span>الشعر</span><div class="chips">${Object.entries(HAIRS).map(([k, t]) => chip(t, s.hair === k, `data-k="hair" data-v="${k}"`)).join('')}</div></div>
  <div class="row"><span>${s.hair === 'hijab' ? 'لون الحجاب' : 'لون الشعر'}</span><input type="color" value="${s.hairC}" data-in="hairC"><div class="chips">${HAIRC.map(c => sw(c, 'hairC')).join('')}</div></div>
  <div class="row"><span>الأعلى</span><input type="color" value="${s.top}" data-in="top"><div class="chips">${chip('أكمام قصيرة', !s.sleeves, 'data-k="sleeves" data-v="0"')}${chip('أكمام طويلة', !!s.sleeves, 'data-k="sleeves" data-v="1"')}</div></div>
  <div class="row"><span>فوقه</span><div class="chips">${Object.entries(OUTERS).map(([k, t]) => chip(t, (s.outer || 'none') === k, `data-k="outer" data-v="${k}"`)).join('')}</div>${s.outer && s.outer !== 'none' ? `<input type="color" value="${s.outerC}" data-in="outerC">` : ''}</div>
  <div class="row"><span>الأسفل</span><div class="chips">${Object.entries(BTYPES).map(([k, t]) => chip(t, s.btype === k, `data-k="btype" data-v="${k}"`)).join('')}</div>${s.btype !== 'djellaba' ? `<input type="color" value="${s.bot}" data-in="bot">` : ''}</div>
  <div class="row"><span>الحذاء</span><input type="color" value="${s.shoe}" data-in="shoe"></div>
  <div class="row"><span>إضافات</span><div class="chips">${Object.entries(ACCS).map(([k, t]) => chip(t, !!acc[k], `data-acc="${k}"`)).join('')}</div></div>
  <div class="btns"><button class="btn pri" data-do="addPerson">أضف إلى مكتبة كادر</button></div>
  <div class="btns"><button class="btn" data-do="kadrFile">نزّل ملف <bdi dir="ltr">.kadr</bdi></button><button class="btn" data-do="personGlb">نزّل <bdi dir="ltr">GLB</bdi></button>${F.P ? '<button class="btn" data-do="remeasure">اقرأ الصورة من جديد</button>' : ''}</div>
  <p class="note">داخل كادر تمشي الشخصية وتجلس وتتكلم وتعبّر بوجهها مثل شخصيات التطبيق. ملف <bdi dir="ltr">GLB</bdi> للاستعمال في برامج أخرى مثل Blender.</p>`;
}
function humanSpec(s) { return Object.assign({ type: 'forge', kind: 'human' }, s, { acc: Object.assign({}, s.acc), mh: Object.assign({}, s.mh) }); }
const buildHuman = s => (s.real && typeof makeRealHuman === 'function' && REAL.ready ? makeRealHuman : makeHuman)(humanSpec(s));
function showHuman(keepView) { const o = buildHuman(F.spec); o.root.userData.dispose = 1; show(o.root, keepView); F.human = o; }
async function loadPhoto(file) {
  if (!file || !/^image\//.test(file.type)) { toast('اختر صورة (JPG أو PNG)'); return; }
  F.tab = AI.picking ? 'ai' : 'photo'; AI.picking = false; if (!F.name) F.name = file.name.replace(/\.[^.]+$/, '').slice(0, 30);
  const img = new Image(); img.src = URL.createObjectURL(file); await img.decode().catch(() => { });
  busy('أقرأ الصورة… (أول مرة يُحمَّل نموذج قراءة الجسم، ثوانٍ قليلة)');
  try { F.P = await readPhoto(img); } catch (e) { console.error(e); busy(); toast('تعذّرت قراءة الصورة: ' + esc(e && e.message || e)); return; }
  finally { URL.revokeObjectURL(img.src); }
  busy(); remeasure();
}
function remeasure() {
  F.R = measure(F.P, { h: F.h, sex: F.sex });
  if (F.R.ok) { F.spec = F.R.spec; if (F.tab === 'photo') showHuman(); } render();
}
function setSpec(k, v) { if (!F.spec) return; F.spec[k] = v; if (k === 'h') F.h = v; showHuman(true); }

/* the measurement card: an assistant reads the photo and answers in this exact shape; the forge only maps it onto the library body */
const CARD_PROMPT = `Look at the attached full-body photo of one person and return ONLY a JSON object (no prose) describing them for a 3D character builder. Use these keys and allowed values exactly:
{
  "sex": "m" | "f",
  "age": "adult" | "child",
  "h": height in cm (estimate if unknown),
  "build": 0.75 (very slim) … 1.0 (average) … 1.45 (heavy),
  "skin": "#hex skin colour",
  "hair": "bald" | "short" | "curly" | "long" | "ponytail" | "bun" | "hijab",
  "hairC": "#hex hair (or hijab) colour",
  "top": "#hex shirt colour", "sleeves": 0 (short) | 1 (long),
  "outer": "none" | "jacket" | "vest" | "coat", "outerC": "#hex",
  "btype": "pants" | "shorts" | "skirt" | "djellaba", "bot": "#hex",
  "shoe": "#hex",
  "acc": ["beard","mustache","glasses","cap","strawhat","fez","tie","backpack","cane"] (only those present),
  "muscle": 0 (soft) … 0.5 … 1 (very muscular),
  "head_shape": "oval" | "round" | "square" | "rectangular" | "triangular" | "diamond",
  "measures_cm": { "shoulders": shoulder width, "waist": waist circumference, "hips": hip circumference, "legs": inseam, "head": n },
  "notes": "anything the builder cannot express"
}
Colours as seen in neutral light, not darkened by shadows.`;
function applyCard(txt) {
  const m = String(txt || '').match(/\{[\s\S]*\}/); if (!m) { toast('لم أجد بطاقة: الصق جواب المساعد كما هو'); return null; }
  let J; try { J = JSON.parse(m[0]); } catch (e) { toast('البطاقة غير مكتملة: تأكد أنك نسخت الجواب كله'); return null; }
  const hex = v => typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v.trim()) ? (v.trim()[0] === '#' ? v.trim() : '#' + v.trim()).toLowerCase() : null, pickV = (v, T) => (v in T ? v : null);
  const base = F.spec || Object.assign({}, CAST.man, { sex: 'm', shoe: '#2a211c', outer: 'none', outerC: '#2f3b52' }), S = Object.assign({}, base, { acc: Object.assign({}, base.acc) }), done = [];
  if (J.sex === 'm' || J.sex === 'f') { S.sex = F.sex = J.sex; done.push('الجنس'); }
  if (J.age === 'adult' || J.age === 'child') S.age = J.age;
  if (+J.h > 40 && +J.h < 230) { S.h = F.h = Math.round(+J.h); done.push('الطول'); }
  if (+J.build) { S.build = cl(+J.build, .75, 1.45); done.push('البنية'); }
  [['skin', 'البشرة'], ['hairC', 'لون الشعر'], ['top', 'الأعلى'], ['outerC', null], ['bot', 'الأسفل'], ['shoe', 'الحذاء']].forEach(([k, t]) => { const c = hex(J[k]); if (c) { S[k] = c; if (t) done.push(t); } });
  if (pickV(J.hair, HAIRS)) { S.hair = J.hair; done.push('الشعر'); }
  if (pickV(J.outer, OUTERS)) S.outer = J.outer;
  if (pickV(J.btype, BTYPES)) S.btype = J.btype;
  if (J.sleeves === 0 || J.sleeves === 1) S.sleeves = J.sleeves;
  if (Array.isArray(J.acc)) { S.acc = {}; J.acc.forEach(k => { if (k in ACCS) S.acc[k] = 1; }); }
  F.spec = S; if (!F.R) F.R = { ok: true, warn: [], pts: [] };
  const mh = Object.assign({}, S.mh), mc = J.measures_cm || {}, fem = S.sex === 'f', c1 = v => Math.max(-1, Math.min(1, v));
  if (+mc.shoulders) mh.shoulders = +c1((+mc.shoulders - (fem ? 38 : 44)) / 7).toFixed(2);
  if (+mc.waist) mh.waist = +c1((+mc.waist - (fem ? 74 : 86)) / 18).toFixed(2);
  if (+mc.hips) mh.hips = +c1((+mc.hips - (fem ? 100 : 98)) / 16).toFixed(2);
  if (+mc.legs && S.h) mh.legs = +c1((+mc.legs / S.h - .45) / .04).toFixed(2);
  if (J.muscle != null && !isNaN(+J.muscle)) mh.muscle = c1(+J.muscle);
  if (['oval', 'round', 'square', 'rectangular', 'triangular', 'diamond'].includes(J.head_shape)) mh.head = J.head_shape;
  S.mh = mh; if (S.real == null) S.real = 1;
  if (J.measures_cm) F.R.meas = Object.assign({}, F.R.meas, { shoulders: Math.round(J.measures_cm.shoulders) || (F.R.meas || {}).shoulders, waist: Math.round(J.measures_cm.waist) || (F.R.meas || {}).waist });
  if (J.notes) F.R.warn = [String(J.notes).slice(0, 300)];
  return done.join('، ') || 'لا شيء';
}

/* ---------- 2) a GLB model ---------- */
function glbPanel() {
  const G = F.G;
  let h = `<p class="note">افتح نموذجًا ثلاثي الأبعاد بصيغة <bdi dir="ltr">.glb</bdi> (من TRELLIS أو Hunyuan3D أو أي موقع) لتجهيزه لكادر: الطول الحقيقي، الوقوف على الأرض، الاتجاه، وتخفيف حجمه ليعمل بسلاسة على الهاتف.</p>
  <div class="drop" id="dropGlb" data-pick="glb">${G ? 'افتح نموذجًا آخر' : 'اختر ملف <bdi dir="ltr">.glb</bdi> أو اسحبه إلى هنا'}</div>`;
  if (!G) return h;
  h += `<div class="card"><div class="kv"><b>الملف</b><span><bdi dir="ltr">${esc(G.file)}</bdi> · ${(G.size / 1048576).toFixed(1)} ميغا</span>
  <b>المثلثات</b><span>${G.tris.toLocaleString('ar-MA')}${G.tris !== G.tris0 ? ` (الأصل ${G.tris0.toLocaleString('ar-MA')})` : ''}</span>
  <b>الخامات</b><span>${G.texN ? `${G.texN} · أكبرها ${G.texMax} بكسل` : 'بلا خامات'}</span>
  <b>العظام</b><span>${G.skinned ? 'فيه هيكل عظمي' : 'بلا هيكل عظمي'}</span>
  <b>الحركات</b><span>${G.clips.length ? G.clips.map(c => `<bdi dir="ltr">${esc(c.name)}</bdi>`).join('، ') : 'لا توجد'}</span></div></div>
  <div class="row"><span>الاسم</span><input type="text" id="gnm" value="${esc(G.name)}"></div>
  <div class="row"><span>النوع</span><div class="chips">${[['person', 'شخص'], ['animal', 'حيوان'], ['prop', 'شيء']].map(([k, t]) => chip(t, G.kind === k, `data-gk="kind" data-v="${k}"`)).join('')}</div></div>
  <div class="row"><span>الطول الحقيقي</span><input type="range" min="${G.kind === 'prop' ? 5 : 20}" max="${G.kind === 'prop' ? 800 : 400}" step="1" value="${G.h}" data-gin="h"><output>${G.h} سم</output></div>
  <div class="row"><span>الاتجاه</span><input type="range" min="-180" max="180" step="1" value="${G.ry}" data-gin="ry"><output>${G.ry}°</output></div>
  <div class="row"><span></span><div class="chips">${chip('↺ ‎90°', false, 'data-rot="90"')}${chip('↻ ‎90°', false, 'data-rot="-90"')}${chip('180°', false, 'data-rot="180"')}</div></div>
  <p class="note">السهم البرتقالي على الأرض هو «الأمام» في كادر: أدِر النموذج حتى يكون وجهه نحو السهم.</p>
  <h3>التخفيف</h3>
  <div class="row"><span>المثلثات</span><input type="range" min="2" max="100" step="1" value="${G.keep}" data-gin="keep"><output>${G.keep}%</output></div>
  <div class="btns"><button class="btn" data-do="simplify">طبّق التخفيف</button><button class="btn" data-do="reset"${G.tris === G.tris0 ? ' disabled' : ''}>أعد الأصل</button></div>
  <p class="note">${G.tris > 150000 ? 'النموذج ثقيل على الهاتف: الأنسب لكادر بين 20 و80 ألف مثلث للشخص.' : 'حجم مناسب لكادر.'}</p>
  <div class="row"><span>الخامات</span><div class="chips">${[4096, 2048, 1024, 512].map(n => chip(n, G.tex === n, `data-gk="tex" data-v="${n}"`)).join('')}</div></div>
  <div class="btns"><button class="btn pri" data-do="addGlb">أضف إلى مكتبة كادر</button><button class="btn" data-do="saveGlb">نزّل <bdi dir="ltr">GLB</bdi></button></div>
  ${G.kind === 'person' && !G.skinned ? '<p class="note warn">النموذج بلا هيكل عظمي: سيظهر في كادر واقفًا وينزلق حين يمشي. تركيب الهيكل العظمي تلقائيًا هو المرحلة التالية من المصنع.</p>' : ''}
  ${G.kind === 'person' && G.skinned && !G.clips.some(c => /walk|run|idle/i.test(c.name)) ? '<p class="note">فيه هيكل عظمي لكن بلا حركات باسم <bdi dir="ltr">walk</bdi> أو <bdi dir="ltr">idle</bdi>: كادر يشغّل هذه الأسماء تلقائيًا حين يمشي الشخص أو يقف.</p>' : ''}`;
  return h;
}
function stats(root) {
  let tris = 0, skinned = false; const tex = new Set();
  root.traverse(o => { if (!o.isMesh) return; if (o.isSkinnedMesh) skinned = true; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; [].concat(o.material).forEach(m => m && ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'].forEach(k => m[k] && tex.add(m[k]))); });
  let texMax = 0; tex.forEach(t => { if (t.image) texMax = Math.max(texMax, t.image.width || 0, t.image.height || 0); });
  return { tris: Math.round(tris), skinned, texN: tex.size, texMax };
}
async function loadGlb(file) { if (file) await loadGlbBuf(await file.arrayBuffer(), file.name); }
async function loadGlbBuf(buf, fname, hint) {
  F.tab = 'glb'; busy('أفتح النموذج…'); const file = { name: fname };
  try {
    const gl = await new Promise((res, rej) => new THREE.GLTFLoader().parse(buf.slice(0), '', res, rej));
    const st = stats(gl.scene), b = new THREE.Box3().setFromObject(gl.scene), h0 = b.max.y - b.min.y;
    const kind = h0 > .8 && h0 < 2.6 || st.skinned ? 'person' : 'prop';
    F.G = { file: file.name, name: file.name.replace(/\.[^.]+$/, '').slice(0, 30), buf, size: buf.byteLength, scene: gl.scene, clips: gl.animations || [], kind, h: Math.round(kind === 'person' ? (h0 > 1.2 && h0 < 2.3 ? h0 * 100 : 175) : cl(h0 * 100, 5, 800)), ry: 0, keep: 100, tex: Math.min(2048, Math.max(512, 1 << Math.ceil(Math.log2(Math.max(512, st.texMax || 512))))), tris0: st.tris, ...st };
    if (hint) Object.assign(F.G, hint);
    placeGlb(); busy(); render();
  } catch (e) { console.error(e); busy(); toast('تعذّر فتح النموذج: ' + esc(e && e.message || e)); }
}
/* height, ground and facing are applied on a holder, so the model's own file stays untouched until export */
function placeGlb(keepView) {
  const G = F.G; if (!G.holder) { G.holder = new THREE.Group(); G.holder.name = slug(G.name); G.inner = new THREE.Group(); G.holder.add(G.inner); G.inner.add(G.scene); }
  G.holder.scale.setScalar(1); G.holder.position.set(0, 0, 0); G.inner.position.set(0, 0, 0); G.inner.rotation.set(0, G.ry * Math.PI / 180, 0); G.holder.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(G.inner), hh = Math.max(1e-4, b.max.y - b.min.y), k = G.h / 100 / hh;
  G.inner.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); G.holder.scale.setScalar(k);
  show(G.holder, keepView); meas();
}
async function simplify() {
  const G = F.G, ratio = G.keep / 100; if (ratio >= .999) return;
  busy('أخفّف المجسّم…'); await new Promise(r => setTimeout(r, 30));
  try {
    const { MeshoptSimplifier: S } = await import('./vendor/meshopt_simplifier.js'); await S.ready;
    const done = new Map(); let skipped = 0;
    G.scene.traverse(o => {
      if (!o.isMesh) return; const g = o.geometry;
      if (done.has(g)) { o.geometry = done.get(g); return; }
      if ((g.morphAttributes && Object.keys(g.morphAttributes).length) || g.groups.length > 1) { skipped++; return; }
      const g2 = simplifyGeo(S, g, ratio); done.set(g, g2); o.geometry = g2; g.dispose();
    });
    Object.assign(G, stats(G.scene)); placeGlb(true); busy(); render();
    toast(skipped ? `خُفِّف النموذج، وبقيت ${skipped} أجزاء كما هي (فيها تعابير أو عدة مواد)` : 'خُفِّف النموذج');
  } catch (e) { console.error(e); busy(); toast('تعذّر التخفيف: ' + esc(e && e.message || e)); }
}
/* keep every vertex attribute (UVs, normals, bone weights), change only which triangles exist, then drop unused vertices */
function simplifyGeo(S, g, ratio) {
  const P = g.attributes.position, n = P.count, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i); }
  let idx; if (g.index) idx = Uint32Array.from(g.index.array); else { idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i; idx = weld(g, idx); }
  const target = Math.max(3, Math.floor(idx.length * ratio / 3) * 3);
  const [out] = S.simplify(idx, pos, 3, target, .05, []);
  const remap = new Int32Array(n).fill(-1); let m = 0; const nidx = new Uint32Array(out.length);
  for (let i = 0; i < out.length; i++) { const v = out[i]; if (remap[v] < 0) remap[v] = m++; nidx[i] = remap[v]; }
  const g2 = new THREE.BufferGeometry();
  for (const name in g.attributes) {
    const A = g.attributes[name], sz = A.itemSize, Arr = (A.isInterleavedBufferAttribute ? A.data.array : A.array).constructor, arr = new Arr(m * sz);
    const get = [A.getX, A.getY, A.getZ, A.getW];
    for (let v = 0; v < n; v++) { const j = remap[v]; if (j < 0) continue; for (let c = 0; c < sz; c++) arr[j * sz + c] = get[c].call(A, v); }
    g2.setAttribute(name, new THREE.BufferAttribute(arr, sz, A.normalized));
  }
  g2.setIndex(new THREE.BufferAttribute(m > 65535 ? nidx : Uint16Array.from(nidx), 1)); g2.computeBoundingBox(); g2.computeBoundingSphere();
  return g2;
}
/* models without an index: join vertices whose every attribute is the same, so the simplifier sees a connected surface */
function weld(g, idx) {
  const names = Object.keys(g.attributes), map = new Map(), out = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    let key = ''; for (const nm of names) { const A = g.attributes[nm]; key += A.getX(i).toFixed(5) + ',' + (A.itemSize > 1 ? A.getY(i).toFixed(5) : '') + ',' + (A.itemSize > 2 ? A.getZ(i).toFixed(5) : '') + ',' + (A.itemSize > 3 ? A.getW(i).toFixed(5) : '') + '|'; }
    let v = map.get(key); if (v === undefined) { v = i; map.set(key, v); } out[i] = v;
  }
  return out;
}
async function resetGlb() {
  const G = F.G; busy('أعيد النموذج الأصلي…');
  const gl = await new Promise((res, rej) => new THREE.GLTFLoader().parse(G.buf.slice(0), '', res, rej));
  G.inner.remove(G.scene); disposeTree(G.scene); G.scene = gl.scene; G.clips = gl.animations || []; G.inner.add(G.scene); G.keep = 100;
  Object.assign(G, stats(G.scene)); placeGlb(true); busy(); render();
}
async function glbBytes() { const G = F.G; G.holder.name = slug(G.name); return exportGLB(G.holder, G.clips, G.tex); }

/* ---------- 3) realistic model: TRELLIS.2 (Microsoft, MIT licence) on its free Hugging Face page ---------- */
const AI = { res: '1024', tex: 2048, token: (() => { try { return localStorage.getItem('kadr-hf-token') || ''; } catch (e) { return ''; } })(), msg: '', err: '', running: false, picking: false };
function aiPanel() {
  const P = F.P;
  return `<p class="note">يحوّل الصورة إلى مجسّم واقعي بخامات من الصورة نفسها، بنموذج <bdi dir="ltr">TRELLIS.2</bdi> من مايكروسوفت (رخصة MIT، يسمح بالاستعمال التجاري). يعمل مجانًا على صفحته في Hugging Face، فلا يحتاج بطاقة رسوم قوية في حاسوبك، لكن الحصة اليومية المجانية محدودة.</p>
  <div class="drop" data-ai="pick">${P ? 'اختر صورة أخرى' : 'اختر صورة كاملة للشخص أو اسحبها إلى هنا'}</div>
  ${P ? `<div class="photo"><canvas id="acv"></canvas></div><p class="note">${P.mk ? 'فصلتُ الشخص عن الخلفية على جهازك قبل الإرسال.' : 'لم أجد شخصًا: ستُرسل الصورة كما هي.'}</p>` : ''}
  <div class="row"><span>الدقة</span><div class="chips">${chip('سريعة ‎512', AI.res === '512', 'data-ai="res" data-v="512"')}${chip('جيدة ‎1024', AI.res === '1024', 'data-ai="res" data-v="1024"')}${chip('عالية ‎1536', AI.res === '1536', 'data-ai="res" data-v="1536"')}</div></div>
  <div class="row"><span>الخامات</span><div class="chips">${[1024, 2048, 4096].map(n => chip(n, AI.tex === n, `data-ai="tex" data-v="${n}"`)).join('')}</div></div>
  <div class="row"><span>مفتاح <bdi dir="ltr">HF</bdi></span><input type="text" id="hfTok" value="${esc(AI.token)}" placeholder="اختياري: يزيد الحصة المجانية" dir="ltr" autocomplete="off"></div>
  <p class="note">المفتاح مجاني: أنشئ حسابًا في <bdi dir="ltr">huggingface.co</bdi> ← الإعدادات ← <bdi dir="ltr">Access Tokens</bdi> ← مفتاح من نوع <bdi dir="ltr">Read</bdi>. يبقى على جهازك فقط.</p>
  <div class="btns"><button class="btn pri" data-ai="go"${!P || AI.running ? ' disabled' : ''}>${AI.running ? 'يعمل…' : 'ولّد المجسّم'}</button></div>
  ${AI.msg ? `<p class="note">${esc(AI.msg)}</p>` : ''}${AI.err ? `<p class="note bad">${esc(AI.err)}</p>` : ''}
  <p class="note">بعد التوليد ينتقل المجسّم إلى «نموذج GLB» لضبط الطول والاتجاه والتخفيف، ثم يُضاف إلى كادر. الصورة تُحفظ مؤقتًا على خوادم Hugging Face وتُحذف بعد الجلسة.</p>`;
}
function aiAfterRender() { const c = $('#acv'); if (c && F.P) { const b = cutout(F.P); c.width = b.w; c.height = b.h; const g = c.getContext('2d'); g.fillStyle = '#3a2d26'; g.fillRect(0, 0, b.w, b.h); g.drawImage(b.cv, 0, 0); } }
/* the person alone on a transparent background, cropped with a margin: the model expects one object in the middle */
function cutout(P) {
  if (P._cut) return P._cut;
  const { w, h, mk } = P; let x0 = w, y0 = h, x1 = 0, y1 = 0;
  if (mk) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mk[y * w + x] > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (!mk || x1 <= x0) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; }
  const m = Math.round(Math.max(x1 - x0, y1 - y0) * .06); x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const g = cv.getContext('2d');
  g.drawImage(P.cv, x0, y0, cw, ch, 0, 0, cw, ch);
  if (mk) { const id = g.getImageData(0, 0, cw, ch), d = id.data; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) d[(y * cw + x) * 4 + 3] = mk[(y + y0) * w + x + x0]; g.putImageData(id, 0, 0); }
  return P._cut = { cv, w: cw, h: ch };
}
function aiMsg(m, err) { AI.msg = m || ''; AI.err = err || ''; if (F.tab === 'ai') { render(); } }
async function aiStep(app, ep, data, label) {
  let out = null;
  for await (const m of app.submit(ep, data)) {
    if (m.type === 'status') {
      if (m.stage === 'error') throw new Error((m.title ? m.title + ': ' : '') + (m.message || 'error'));
      if (m.queue && m.position != null && m.position > 0) aiMsg(`${label}: في الطابور، دورك رقم ${m.position + 1}${m.eta ? ` (حوالي ${Math.round(m.eta)} ثانية)` : ''}`);
      else if (m.progress_data && m.progress_data[0] && m.progress_data[0].length) { const q = m.progress_data[0]; aiMsg(`${label}: ${Math.round(q.index / q.length * 100)}%`); }
      else if (m.stage === 'pending' || m.stage === 'generating') aiMsg(label + '…');
    }
    if (m.type === 'data') out = m.data;
  }
  return out;
}
const fileUrl = v => { const f = Array.isArray(v) ? v[0] : v; return f && (f.url || (f.value && f.value.url) || (typeof f === 'string' ? f : null)); };
async function generateAI() {
  if (!F.P || AI.running) return; AI.running = true; aiMsg('أتصل بنموذج TRELLIS.2…');
  try {
    const { Client, handle_file } = await import('./vendor/gradio/browser.js');
    const opt = Object.assign({ events: ['data', 'status'] }, AI.token ? { hf_token: AI.token } : {});
    const app = await Client.connect('microsoft/TRELLIS.2', opt);
    const blob = await new Promise(r => cutout(F.P).cv.toBlob(r, 'image/png'));
    const pre = await aiStep(app, '/preprocess_image', { input: handle_file(blob) }, 'تجهيز الصورة');
    const img = pre && pre[0] ? pre[0] : handle_file(blob), seed = Math.floor(Math.random() * 2147483647);
    await aiStep(app, '/image_to_3d', { image: img, seed, resolution: AI.res, ss_guidance_strength: 7.5, ss_guidance_rescale: .7, ss_sampling_steps: 12, ss_rescale_t: 5, shape_slat_guidance_strength: 7.5, shape_slat_guidance_rescale: .5, shape_slat_sampling_steps: 12, shape_slat_rescale_t: 3, tex_slat_guidance_strength: 1, tex_slat_guidance_rescale: 0, tex_slat_sampling_steps: 12, tex_slat_rescale_t: 3 }, 'توليد الشكل والخامات');
    const ext = await aiStep(app, '/extract_glb', { decimation_target: 100000, texture_size: AI.tex }, 'إخراج ملف GLB');
    const url = fileUrl(ext); if (!url) throw new Error('no GLB');
    aiMsg('أنزّل المجسّم…');
    const res = await fetch(url, AI.token ? { headers: { Authorization: 'Bearer ' + AI.token } } : {}); if (!res.ok) throw new Error('HTTP ' + res.status);
    const buf = await res.arrayBuffer(); AI.running = false; aiMsg('');
    await loadGlbBuf(buf, (F.name || 'trellis') + '.glb', { kind: 'person', h: F.h, name: F.name || 'شخصية واقعية' }); placeGlb();
    toast('وصل المجسّم. اضبط اتجاهه وخفّفه ثم أضفه إلى كادر', 5000);
  } catch (e) {
    console.error(e); AI.running = false; const t = String(e && e.message || e);
    const wait = t.match(/try again in (\d+):(\d+)/i), when = wait ? ` يمكنك المحاولة بعد ${+wait[1] ? +wait[1] + ' ساعة و' : ''}${+wait[2]} دقيقة.` : '';
    aiMsg('', /quota|exceeded/i.test(t) ? (AI.token ? 'انتهت حصتك المجانية من وقت البطاقات لهذا اليوم.' : 'انتهت الحصة المجانية للزوار. أضف مفتاح Hugging Face المجاني لتحصل على حصة أكبر.') + when : /fetch|network|Failed|CORS|connect/i.test(t) ? 'تعذّر الاتصال بـHugging Face. تحقق من الإنترنت ثم أعد المحاولة.' : 'تعذّر التوليد: ' + t);
  }
}

/* ---------- events ---------- */
function onClick(e) {
  const t = e.target.closest('button,[data-pick]'); if (!t || F.busy) return; const d = t.dataset;
  if (d.tab) { F.tab = d.tab; render(); if (F.tab === 'photo') { if (F.spec) showHuman(); else showDefault(); } else if (F.tab === 'glb' && F.G) placeGlb(); else if (F.tab === 'glb') show(null); return; }
  if (d.ai) { if (d.ai === 'res') AI.res = d.v; else if (d.ai === 'tex') AI.tex = +d.v; else if (d.ai === 'go') generateAI(); else if (d.ai === 'pick') $('#imgIn').click(), AI.picking = true; render(); return; }
  if (d.pick) { $(d.pick === 'img' ? '#imgIn' : '#glbIn').click(); return; }
  if (d.sex) { F.sex = d.sex; if (F.spec) { F.spec.sex = d.sex; showHuman(true); } else showDefault(); render(); return; }
  if (d.k) { let v = d.v; if (d.k === 'sleeves' || d.k === 'real') v = +v; if (d.k === 'real') F.real = !!v; setSpec(d.k, v); render(); return; }
  if (d.mhh != null) { F.spec.mh = Object.assign({}, F.spec.mh, { head: d.mhh || undefined }); showHuman(true); render(); return; }
  if (d.acc) { const a = F.spec.acc = Object.assign({}, F.spec.acc); if (a[d.acc]) delete a[d.acc]; else a[d.acc] = 1; showHuman(true); render(); return; }
  if (d.gk) { F.G[d.gk] = d.gk === 'tex' ? +d.v : d.v; if (d.gk === 'kind' && d.v !== 'prop' && (F.G.h < 20 || F.G.h > 400)) { F.G.h = 175; placeGlb(true); } render(); return; }
  if (d.rot) { F.G.ry = ((F.G.ry + +d.rot + 540) % 360) - 180; placeGlb(true); render(); return; }
  if (d.do) act(d.do);
}
async function act(a) {
  try {
    if (a === 'remeasure') { remeasure(); toast('قُرئت الصورة من جديد'); }
    else if (a === 'copyPrompt') { try { await navigator.clipboard.writeText(CARD_PROMPT); toast('نُسخ الطلب: الصقه مع الصورة في محادثة جديدة'); } catch (e) { $('#card').value = CARD_PROMPT; toast('انسخ الطلب من الخانة'); } F.cardOpen = true; }
    else if (a === 'applyCard') { const r = applyCard($('#card').value); F.cardOpen = true; if (r) { showHuman(); render(); toast('طُبّقت البطاقة: ' + r); } }
    else if (a === 'addPerson' || a === 'kadrFile') {
      const name = ($('#nm') && $('#nm').value.trim()) || F.name || 'شخصية'; F.name = name;
      const person = JSON.parse(JSON.stringify(F.spec)), asset = { id: slug(name) + '-' + Date.now().toString(36).slice(-4), name, kind: 'person', color: person.top, person };
      if (a === 'addPerson') { await libSave(Object.assign({ fmt: 'kadr', added: Date.now() }, asset)); added(name); }
      else await saveFile(slug(name) + '.kadr', JSON.stringify({ kadr: 'asset', v: 1, assets: [asset] }, null, 1), 'application/json');
    }
    else if (a === 'personGlb') { busy('أصدّر الشخصية…'); const o = buildHuman(F.spec); o.root.name = slug(F.name || 'kadr-person'); const b = await exportGLB(o.root, [], 1024); busy(); await saveFile(slug(F.name || 'person') + '.glb', b, 'model/gltf-binary'); }
    else if (a === 'simplify') await simplify();
    else if (a === 'reset') await resetGlb();
    else if (a === 'saveGlb') { busy('أصدّر النموذج…'); const b = await glbBytes(); busy(); await saveFile(slug(F.G.name) + '.glb', b, 'model/gltf-binary'); }
    else if (a === 'addGlb') {
      busy('أجهّز النموذج لكادر…'); const G = F.G, b = await glbBytes();
      await libSave({ id: slug(G.name) + '-' + Date.now().toString(36).slice(-4), name: G.name, kind: G.kind, fmt: 'glb', h: G.h / 100, ry: 0, data: b, added: Date.now() });
      busy(); added(G.name);
    }
  } catch (e) { console.error(e); busy(); toast('حدث خطأ: ' + esc(e && e.message || e)); }
}
function onInput(e) {
  const t = e.target, d = t.dataset;
  if (t.id === 'nm') { F.name = t.value; return; }
  if (t.id === 'gnm') { F.G.name = t.value; return; }
  if (t.id === 'hfTok') { AI.token = t.value.trim(); try { localStorage.setItem('kadr-hf-token', AI.token); } catch (e) { } return; }
  if (d.in) {
    const v = t.type === 'range' ? +t.value : t.value, o = t.parentElement.querySelector('output');
    if (d.in === 'h') { F.h = v; if (o) o.textContent = v + ' سم'; if (F.spec) { F.spec.h = v; F.spec.age = v < 145 ? 'child' : F.spec.age; showHuman(true); meas(); } else showDefault(); return; }
    if (d.in === 'build' && o) o.textContent = Math.round(v * 100) + '%';
    setSpec(d.in, v); return;
  }
  if (d.mh) { const v = +t.value, o = t.parentElement.querySelector('output'); if (o) o.textContent = Math.round(v * 100); F.spec.mh = Object.assign({}, F.spec.mh, { [d.mh]: v }); clearTimeout(F.mhT); F.mhT = setTimeout(() => showHuman(true), 60); return; }
  if (d.gin) {
    const v = +t.value, o = t.parentElement.querySelector('output'); F.G[d.gin] = v;
    if (o) o.textContent = d.gin === 'h' ? v + ' سم' : d.gin === 'ry' ? v + '°' : v + '%';
    if (d.gin !== 'keep') placeGlb(true);
  }
}
function showDefault() { const s = Object.assign({}, F.sex === 'f' ? CAST.youngwoman : CAST.man, { h: F.h, sex: F.sex, real: F.real ? 1 : 0 }); const o = buildHuman(s); o.root.userData.dispose = 1; show(o.root); }
function onFiles(files) {
  const f = files && files[0]; if (!f) return;
  if (/\.glb$/i.test(f.name)) loadGlb(f); else if (/^image\//.test(f.type)) { if (F.tab === 'ai') AI.picking = true; loadPhoto(f); } else toast('أقبل صورة أو ملف <bdi dir="ltr">.glb</bdi>');
}
window.addEventListener('DOMContentLoaded', () => {
  initView(); render(); showDefault();
  if (typeof realLoad === 'function') realLoad().then(ok => { if (ok && F.tab === 'photo') { if (F.spec) showHuman(); else showDefault(); } });
  $('#panel').addEventListener('click', onClick); $('#panel').addEventListener('input', onInput);
  $('#imgIn').addEventListener('change', e => { onFiles(e.target.files); e.target.value = ''; });
  $('#glbIn').addEventListener('change', e => { onFiles(e.target.files); e.target.value = ''; });
  window.addEventListener('dragover', e => { e.preventDefault(); const z = $('.drop'); if (z) z.classList.add('over'); });
  window.addEventListener('dragleave', () => { const z = $('.drop'); if (z) z.classList.remove('over'); });
  window.addEventListener('drop', e => { e.preventDefault(); const z = $('.drop'); if (z) z.classList.remove('over'); onFiles(e.dataTransfer.files); });
});
