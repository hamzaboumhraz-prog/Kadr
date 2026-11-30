/* كادر — sound: recorded dialogue (lips follow the recording), music, sound effects and ambience.
   Clips live on the device (IndexedDB) and travel inside project files. */
const AUD = { ctx: null, meta: {}, bufs: {}, live: new Map(), lastT: -1, rec: null };
const ADB = 'kadr-audio', AST = 'clips';
let ADBP = null;
function audDB() {
  return ADBP || (ADBP = new Promise((res, rej) => { const r = indexedDB.open(ADB, 1); r.onupgradeneeded = () => r.result.createObjectStore(AST, { keyPath: 'id' });
    r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); ADBP = null; }; res(db); }; r.onerror = () => { ADBP = null; rej(r.error); }; }));
}
function audTx(mode, fn) { return audDB().then(db => new Promise((res, rej) => { const tx = db.transaction(AST, mode), q = fn(tx.objectStore(AST)); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); })); }
function actx() { if (!AUD.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AUD.ctx = new C(); } return AUD.ctx; }
async function audLoadMeta() { try { const all = await audTx('readonly', st => st.getAll()); (all || []).forEach(c => AUD.meta[c.id] = { id: c.id, name: c.name, dur: c.dur, env: c.env, type: c.type }); } catch (e) { } }
async function audData(id) { try { return await audTx('readonly', st => st.get(id)); } catch (e) { return null; } }
async function audBuf(id) {
  if (AUD.bufs[id]) return AUD.bufs[id]; const c = await audData(id); if (!c || !actx()) return null;
  const b = await actx().decodeAudioData(c.data.slice(0)); AUD.bufs[id] = b; return b;
}
/* loudness over time (50 per second), used to open the lips with the recorded voice */
function envOf(buf) {
  const ch = buf.getChannelData(0), step = Math.max(1, Math.round(buf.sampleRate / 50)), n = Math.ceil(ch.length / step), out = new Array(n); let pk = 1e-4;
  for (let i = 0; i < n; i++) { let s = 0; const a = i * step, b = Math.min(ch.length, a + step); for (let j = a; j < b; j++) s += ch[j] * ch[j]; out[i] = Math.sqrt(s / Math.max(1, b - a)); pk = Math.max(pk, out[i]); }
  const g = 1 / (pk * .8); return out.map(v => +Math.min(1, Math.max(0, v * g - .06) * 1.15).toFixed(3));
}
async function audAdd(data, name, type) {
  const ctx = actx(); if (!ctx) throw new Error('no audio');
  const buf = await ctx.decodeAudioData(data.slice(0)), id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const clip = { id, name: name || 'صوت', type: type || 'audio/webm', data, dur: +buf.duration.toFixed(3), env: envOf(buf), added: Date.now() };
  AUD.bufs[id] = buf; AUD.meta[id] = { id, name: clip.name, dur: clip.dur, env: clip.env, type: clip.type };
  await audTx('readwrite', st => st.put(clip)); return clip;
}
function ampAt(id, t) { const m = AUD.meta[id]; if (!m || !m.env || t < 0) return 0; const x = t * 50, i = Math.floor(x), f = x - i, a = m.env[i] || 0, b = m.env[i + 1] || 0; return a + (b - a) * f; }
/* everything that sounds in this scene: scene sounds (music, effects, ambience) and recorded lines */
function soundList(S) {
  S = S || ST; const L = [];
  (S.sounds || []).forEach(x => { const m = AUD.meta[x.clip]; if (m) L.push({ key: x.id, clip: x.clip, t: x.t || 0, dur: x.loop ? Math.max(0, sceneDurOf(S) - (x.t || 0)) : m.dur, vol: x.vol == null ? 1 : x.vol, loop: !!x.loop, fade: x.fade }); });
  (S.items || []).forEach(s => (s.actions || []).forEach(a => { if (a.type === 'talk' && a.rec && AUD.meta[a.rec]) L.push({ key: s.id + '|' + a.t, clip: a.rec, t: a.t, dur: AUD.meta[a.rec].dur, vol: a.vol == null ? 1 : a.vol }); }));
  return L;
}
function sceneDurOf(S) { return S === ST ? totalDur() : (window.sceneDur ? sceneDur(S) : 0); }
/* keep what plays in step with the timeline */
function audioTick(t, playing) {
  const ctx = AUD.ctx;
  if (!playing || !ctx) { if (AUD.live.size) audioStop(); AUD.lastT = -1; return; }
  if (AUD.lastT >= 0 && (t < AUD.lastT - .02 || t - AUD.lastT > .35)) audioStop();
  AUD.lastT = t;
  for (const x of soundList()) {
    const on = t >= x.t && t < x.t + x.dur - .03;
    if (!on) { if (AUD.live.has(x.key)) { try { AUD.live.get(x.key).src.stop(); } catch (e) { } AUD.live.delete(x.key); } continue; }
    if (AUD.live.has(x.key)) continue;
    const b = AUD.bufs[x.clip]; if (!b) { audBuf(x.clip).catch(() => { }); continue; }
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b; src.loop = x.loop; g.gain.value = x.vol; src.connect(g).connect(ctx.destination);
    const off = x.loop ? (t - x.t) % b.duration : t - x.t; try { src.start(0, Math.max(0, off)); } catch (e) { continue; }
    AUD.live.set(x.key, { src, g });
  }
}
function audioStop() { AUD.live.forEach(v => { try { v.src.stop(); } catch (e) { } }); AUD.live.clear(); }
async function audioPrime(S) { const ctx = actx(); if (ctx && ctx.state === 'suspended') try { await ctx.resume(); } catch (e) { } await Promise.all(soundList(S).map(x => audBuf(x.clip).catch(() => null))); }

/* ---------- recording a line with the microphone ---------- */
async function recStart() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) throw new Error('التسجيل غير متاح في هذا المتصفح');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', ''], type = types.find(t => !t || MediaRecorder.isTypeSupported(t));
  const mr = new MediaRecorder(stream, type ? { mimeType: type } : {}), chunks = [];
  mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  AUD.rec = { mr, stream, chunks, t0: performance.now(), type: mr.mimeType || type || 'audio/webm' }; mr.start(200); return AUD.rec;
}
function recStop() {
  const R = AUD.rec; if (!R) return Promise.resolve(null); AUD.rec = null;
  return new Promise(res => { R.mr.onstop = async () => { R.stream.getTracks().forEach(t => t.stop()); const blob = new Blob(R.chunks, { type: R.type }); res(blob.size ? await blob.arrayBuffer() : null); }; try { R.mr.stop(); } catch (e) { res(null); } });
}
let RECFOR = null, RECT = null;
function openRecorder(forWhat) {
  RECFOR = forWhat; const a = forWhat.kind === 'line' ? itemById(forWhat.id) && itemById(forWhat.id).actions[forWhat.ai] : null;
  openModal('تسجيل بصوتك', `<div class="recbox">${a && a.line ? `<p class="recline">«${esc(a.line)}»</p>` : '<p class="note">سجّل تعليقًا أو صوتًا للمشهد.</p>'}
  <button class="recbtn" data-rec="go" aria-label="ابدأ التسجيل"><span></span></button><div class="rect" id="recT">اضغط الدائرة وابدأ الكلام</div>
  <p class="note">الشفاه تتحرك مع صوتك، وتُضبط مدة الجملة على طول التسجيل. يدخل الصوت في الفيديو المصدَّر.</p></div>`);
}
async function onRecClick(e) {
  const b = e.target.closest('[data-rec]'); if (!b) return; const A = b.dataset.rec;
  if (A === 'go') {
    if (!AUD.rec) { try { await recStart(); } catch (err) { toast(err && err.name === 'NotAllowedError' ? 'اسمح لكادر باستعمال الميكروفون ثم أعد المحاولة' : 'تعذّر فتح الميكروفون'); return; }
      b.classList.add('on'); b.setAttribute('aria-label', 'أوقف التسجيل'); clearInterval(RECT); RECT = setInterval(() => { const el = $('#recT'); if (el && AUD.rec) el.textContent = '● ' + ((performance.now() - AUD.rec.t0) / 1000).toFixed(1) + ' ث — اضغط مرة أخرى للإيقاف'; }, 100); return; }
    clearInterval(RECT); const data = await recStop(); if (!data) { toast('لم يُسجَّل شيء'); closeModal(); return; }
    let clip; try { clip = await audAdd(data, RECFOR && RECFOR.kind === 'line' ? 'حوار' : 'تسجيل', 'audio/webm'); } catch (err) { toast('تعذّرت قراءة التسجيل'); return; }
    if (RECFOR && RECFOR.kind === 'line') { const s = itemById(RECFOR.id), a = s && s.actions[RECFOR.ai]; if (a) { a.rec = clip.id; a.dur = +Math.max(.3, clip.dur).toFixed(2); } }
    else { ST.sounds = ST.sounds || []; ST.sounds.push({ id: nid('u'), clip: clip.id, t: +RT.t.toFixed(2), vol: 1, name: 'تعليق صوتي', kind: 'voice' }); }
    closeModal(); commit(); toast(`سُجِّل (${clip.dur.toFixed(1)} ث)`);
  }
}
/* ---------- importing music, effects, ambience ---------- */
function audPick() { const f = $('#audIn'); f.value = ''; f.click(); }
async function onAudFile(e) {
  const f = e.target.files && e.target.files[0]; if (!f) return; if (f.size > 60e6) return toast('الملف أكبر من 60 ميغابايت');
  try { const clip = await audAdd(await f.arrayBuffer(), f.name.replace(/\.[^.]+$/, ''), f.type || 'audio/mpeg'); ST.sounds = ST.sounds || []; ST.sounds.push({ id: nid('u'), clip: clip.id, t: 0, vol: .8, name: clip.name, kind: 'music' }); commit(); toast(`أُضيف «${clip.name}» إلى صوت المشهد`); }
  catch (err) { toast('تعذّرت قراءة الملف الصوتي'); }
}
/* ambience made on the device: no files to download */
const AMBS = { wind: 'ريح', rain: 'مطر', sea: 'بحر', city: 'مدينة وسيارات', crowd: 'سوق وناس', room: 'صمت الغرفة' };
async function makeAmb(kind) {
  const sr = 44100, D = 12, oc = new OfflineAudioContext(2, sr * D, sr), noise = (type) => { const b = oc.createBuffer(2, sr * D, sr); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0, p = [0, 0, 0]; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (type === 'brown') { l = (l + .02 * w) / 1.02; d[i] = l * 3.5; } else if (type === 'pink') { p[0] = .997 * p[0] + w * .029; p[1] = .985 * p[1] + w * .032; p[2] = .95 * p[2] + w * .048; d[i] = (p[0] + p[1] + p[2] + w * .02) * .9; } else d[i] = w * .5; } } const s = oc.createBufferSource(); s.buffer = b; return s; };
  const out = oc.createGain(); out.connect(oc.destination); const lfo = (f, a, target, base) => { const o = oc.createOscillator(), g = oc.createGain(); o.frequency.value = f; g.gain.value = a; o.connect(g).connect(target); if (base != null) target.value = base; o.start(); };
  if (kind === 'wind') { const n = noise('brown'), bp = oc.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = .6; n.connect(bp).connect(out); lfo(.11, 260, bp.frequency, 480); out.gain.value = .55; lfo(.07, .25, out.gain, .55); n.start(); }
  else if (kind === 'rain') { const n = noise('pink'), hp = oc.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700; n.connect(hp).connect(out); out.gain.value = .5; n.start();
    for (let i = 0; i < 260; i++) { const d = noise('white'), g = oc.createGain(), f = oc.createBiquadFilter(), t = Math.random() * (D - .1); f.type = 'bandpass'; f.frequency.value = 2500 + Math.random() * 4000; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.25 * Math.random(), t + .003); g.gain.exponentialRampToValueAtTime(.001, t + .05); d.connect(f).connect(g).connect(out); d.start(t, Math.random() * 5, .08); } }
  else if (kind === 'sea') { const n = noise('brown'), lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; n.connect(lp).connect(out); out.gain.value = .5; lfo(1 / 6, .42, out.gain, .5); lfo(1 / 6, 500, lp.frequency, 900); n.start(); }
  else if (kind === 'city') { const n = noise('brown'), lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320; n.connect(lp).connect(out); out.gain.value = .6; n.start();
    for (let i = 0; i < 5; i++) { const c = noise('brown'), f = oc.createBiquadFilter(), g = oc.createGain(), t = 1 + i * 2.2 + Math.random(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(220, t); f.frequency.linearRampToValueAtTime(520, t + 1.2); f.frequency.linearRampToValueAtTime(260, t + 2.4); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.7, t + 1.2); g.gain.linearRampToValueAtTime(0, t + 2.6); c.connect(f).connect(g).connect(out); c.start(t, 0, 2.7); } }
  else if (kind === 'crowd') { out.gain.value = .45; for (let v = 0; v < 14; v++) { const n = noise('pink'), f1 = oc.createBiquadFilter(), g = oc.createGain(); f1.type = 'bandpass'; f1.Q.value = 3; f1.frequency.value = 350 + Math.random() * 900; n.connect(f1).connect(g).connect(out); g.gain.value = 0;
      let t = Math.random(); while (t < D - .4) { const len = .15 + Math.random() * .35; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18 + Math.random() * .2, t + .05); g.gain.linearRampToValueAtTime(0, t + len); f1.frequency.setValueAtTime(300 + Math.random() * 1200, t); t += len + Math.random() * .5; } n.start(); } }
  else { const n = noise('pink'), lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180; n.connect(lp).connect(out); out.gain.value = .12; n.start(); }
  const buf = await oc.startRendering(); return wavOf(buf);
}
function wavOf(buf) {
  const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate, ab = new ArrayBuffer(44 + n * ch * 2), v = new DataView(ab), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * ch * 2, true);
  const C = [...Array(ch)].map((_, i) => buf.getChannelData(i)); let o = 44, pk = 1e-4; C.forEach(d => { for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); }); const g = .85 / pk;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { v.setInt16(o, Math.max(-1, Math.min(1, C[c][i] * g)) * 32767, true); o += 2; }
  return ab;
}
async function addAmb(kind) { toast('أُحضّر الصوت…'); try { const clip = await audAdd(await makeAmb(kind), AMBS[kind], 'audio/wav'); ST.sounds = ST.sounds || []; ST.sounds.push({ id: nid('u'), clip: clip.id, t: 0, vol: .55, name: AMBS[kind], kind: 'amb', loop: 1 }); commit(); toast(`أُضيف صوت «${AMBS[kind]}» على طول المشهد`); } catch (e) { toast('تعذّر تحضير الصوت'); } }

/* ---------- the sound panel (edit tab) ---------- */
function soundSection() {
  const L = ST.sounds || [], kAr = { music: 'موسيقى', sfx: 'مؤثر', amb: 'محيط', voice: 'تعليق' };
  const lines = []; ST.items.forEach(s => (s.actions || []).forEach(a => { if (a.type === 'talk' && a.rec) lines.push({ s, a }); }));
  return `<section><h3>الصوت</h3>
  ${L.length ? L.map((x, i) => { const m = AUD.meta[x.clip]; return `<div class="sndrow"><b>${esc(x.name || (m && m.name) || 'صوت')}</b><small>${kAr[x.kind] || ''} · ${m ? m.dur.toFixed(1) + ' ث' : '…'}${x.loop ? ' · يتكرر' : ''}</small>
    <label>يبدأ <input type="number" step=".1" min="0" value="${x.t || 0}" data-snd="t" data-i="${i}"></label><label>الارتفاع <input type="range" min="0" max="1.5" step=".05" value="${x.vol == null ? 1 : x.vol}" data-snd="vol" data-i="${i}"></label>
    <button class="mini" data-snd="del" data-i="${i}" aria-label="حذف">${IC.trash}</button></div>`; }).join('') : '<p class="note">لا صوت في هذا المشهد بعد.</p>'}
  ${lines.length ? `<p class="note">حوار مسجّل: ${lines.map(x => `${esc(x.s.name)} «${esc(x.a.line || '')}»`).join('، ')}</p>` : ''}
  <div class="btns"><button class="btn" data-snd="import">${IC.file} موسيقى أو مؤثر من ملف</button><button class="btn" data-snd="rec">🎙 تعليق بصوتك</button></div>
  <div class="row"><span>محيط</span><div class="chips">${Object.entries(AMBS).map(([k, t]) => chip(t, false, `data-snd="amb" data-v="${k}"`)).join('')}</div></div>
  <p class="note">لتسجيل جملة شخصية بصوتك: اختر الشخصية ← حركة «يتكلم» ← 🎙. الصوت المسجَّل والموسيقى يدخلان في الفيديو المصدَّر، أما صوت الجهاز الآلي فلا.</p></section>`;
}
function onSndClick(e) {
  const b = e.target.closest('[data-snd]'); if (!b || b.tagName === 'INPUT') return; const A = b.dataset.snd, i = +b.dataset.i;
  if (A === 'import') audPick(); else if (A === 'rec') openRecorder({ kind: 'scene' }); else if (A === 'amb') addAmb(b.dataset.v);
  else if (A === 'del') { ST.sounds.splice(i, 1); commit(); }
  else if (A === 'line') openRecorder({ kind: 'line', id: b.dataset.id, ai: +b.dataset.ai });
  else if (A === 'lineDel') { const s = itemById(b.dataset.id), a = s && s.actions[+b.dataset.ai]; if (a) { delete a.rec; if (a.line) a.dur = lineDur(a.line); commit(); } }
  else if (A === 'linePlay') { const s = itemById(b.dataset.id), a = s && s.actions[+b.dataset.ai]; if (a && a.rec) audBuf(a.rec).then(buf => { if (!buf) return; const src = actx().createBufferSource(); src.buffer = buf; src.connect(actx().destination); src.start(); }); }
}
function onSndInput(e) { const el = e.target.closest('[data-snd]'); if (!el || el.tagName !== 'INPUT') return; const x = (ST.sounds || [])[+el.dataset.i]; if (!x) return; if (el.dataset.snd === 't') x.t = Math.max(0, +el.value || 0); if (el.dataset.snd === 'vol') x.vol = +el.value; commit(true); }

/* ---------- export: mix the whole range offline ---------- */
async function mixRange(parts, dur, sr) {
  sr = sr || 48000; const oc = new OfflineAudioContext(2, Math.max(1, Math.ceil(dur * sr)), sr); let any = false;
  for (const { S, off } of parts) for (const x of soundList(S)) {
    const b = await audBuf(x.clip).catch(() => null); if (!b) continue; any = true;
    const src = oc.createBufferSource(), g = oc.createGain(); src.buffer = b; src.loop = x.loop; g.gain.value = x.vol; src.connect(g).connect(oc.destination);
    const when = off + x.t, len = Math.min(x.dur, dur - when); if (len <= 0) continue; src.start(when, 0, x.loop ? undefined : len); if (x.loop) src.stop(when + len);
  }
  return any ? await oc.startRendering() : null;
}
/* project files carry their sounds */
async function audUsed(P) {
  const ids = new Set(); (P.scenes || []).forEach(S => { (S.sounds || []).forEach(x => ids.add(x.clip)); (S.items || []).forEach(s => (s.actions || []).forEach(a => { if (a.rec) ids.add(a.rec); })); });
  const out = []; for (const id of ids) { const c = await audData(id); if (c) out.push({ id: c.id, name: c.name, type: c.type, dur: c.dur, env: c.env, data: bufToB64(c.data) }); } return out;
}
async function audInstall(list) {
  let n = 0; for (const c of list || []) { if (!c || !c.id || typeof c.data !== 'string') continue; if (AUD.meta[c.id]) continue; const clip = Object.assign({}, c, { data: b64ToBuf(c.data) }); try { await audTx('readwrite', st => st.put(clip)); AUD.meta[c.id] = { id: c.id, name: c.name, dur: c.dur, env: c.env, type: c.type }; n++; } catch (e) { } }
  return n;
}
function bindAudio() {
  $('#audIn').addEventListener('change', onAudFile);
  document.addEventListener('click', e => { if (e.target.closest('[data-rec]')) onRecClick(e); else if (e.target.closest('[data-snd]')) onSndClick(e); });
  document.addEventListener('change', onSndInput);
  audLoadMeta().then(() => { if (ST) RT.dirty = true; });
}
