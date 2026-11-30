/* كادر — lighting as a cinematographer works with it: real fixtures, colour temperature in Kelvin, gels, diffusion,
   a light meter (lux, stop, contrast) and the true sun for a Moroccan city, date and hour. */
const FIXTURES = {
  led600: { ar: 'LED 600 واط (فرينل)', kind: 'spot', cd: 100000, k: 5600, beam: 30, eng: 1.15 },
  led300: { ar: 'LED 300 واط', kind: 'spot', cd: 52000, k: 5600, beam: 30, eng: .85 },
  hmi18: { ar: 'HMI 1.8K', kind: 'spot', cd: 260000, k: 5600, beam: 25, eng: 1.5 },
  fres650: { ar: 'تنغستن 650 واط', kind: 'spot', cd: 14000, k: 3200, beam: 35, eng: .6 },
  panel: { ar: 'لوح LED ناعم 2×1', kind: 'softbox', cd: 9000, k: 5600, beam: 100, eng: .9 },
  kino: { ar: 'أنابيب 4 أقدام', kind: 'softbox', cd: 3500, k: 3200, beam: 110, eng: .55 },
  dome: { ar: 'قبة ضوئية كبيرة', kind: 'softbox', cd: 20000, k: 5600, beam: 90, eng: 1.2 },
  bulb60: { ar: 'لمبة منزلية 60 واط', kind: 'bulb', cd: 64, k: 2700, beam: 360, eng: .5 },
  bulb100: { ar: 'لمبة 100 واط', kind: 'bulb', cd: 120, k: 2800, beam: 360, eng: .75 },
  candle: { ar: 'ضوء شمعة', kind: 'bulb', cd: 1, k: 1850, beam: 360, eng: .18 }
};
const FIX_DEF = { spot: 'led600', softbox: 'panel', bulb: 'bulb60' };
const GELS = { none: { ar: 'بلا', c: '#ffffff', stop: 0 }, cto2: { ar: '½ CTO', k: .72, stop: .35 }, cto: { ar: 'CTO', k: .57, stop: .7 }, ctb2: { ar: '½ CTB', k: 1.35, stop: .5 }, ctb: { ar: 'CTB', k: 1.75, stop: 1.2 },
  red: { ar: 'أحمر', c: '#ff3a40', stop: 2.5 }, blue: { ar: 'أزرق', c: '#3a6aff', stop: 2.5 }, green: { ar: 'أخضر', c: '#4dff8a', stop: 1.5 }, amber: { ar: 'كهرماني', c: '#ffb040', stop: .8 }, magenta: { ar: 'أرجواني', c: '#ff4ad8', stop: 1.5 } };
const DIFFS = { none: { ar: 'بلا', stop: 0, pen: .25, widen: 1 }, quarter: { ar: 'خفيف ¼', stop: .5, pen: .5, widen: 1.1 }, half: { ar: 'متوسط ½', stop: 1, pen: .75, widen: 1.25 }, full: { ar: 'كامل', stop: 2, pen: 1, widen: 1.5 } };
function fixOf(s) { const F = PROPS[s.type] && PROPS[s.type].light ? FIXTURES[s.fix] || FIXTURES[FIX_DEF[s.type] || 'led600'] : null; return F && F.kind === (s.type === 'bulb' ? 'bulb' : s.type) ? F : FIXTURES[FIX_DEF[s.type] || 'led600']; }
/* colour temperature → RGB (Tanner Helland's fit) */
function kelvinHex(k) {
  const t = clamp(k, 1000, 40000) / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307; }
  else { r = 329.698727446 * Math.pow(t - 60, -.1332047592); g = 288.1221695283 * Math.pow(t - 60, -.0755148492); b = 255; }
  const c = v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0'); return '#' + c(r) + c(g) + c(b);
}
/* the colour a fixture throws: its Kelvin, a gel in front, or a custom colour */
function lightHex(s) {
  if (s.k == null && !s.gel && s.lc) return s.lc;
  const F = fixOf(s), G2 = GELS[s.gel || 'none'] || GELS.none, k0 = s.k || F.k;
  if (G2.k) return kelvinHex(k0 * G2.k);
  const base = new THREE.Color(kelvinHex(k0)); if (G2.c && s.gel !== 'none') base.multiply(new THREE.Color(G2.c)); return '#' + base.getHexString();
}
/* how much light leaves the fixture toward the subject (candela), after dimmer, gel, diffusion and beam */
function fixCd(s) {
  const F = fixOf(s), dim = s.power == null ? 1 : clamp(s.power, 0, 3), G2 = GELS[s.gel || 'none'] || GELS.none, D = DIFFS[s.diff || 'none'] || DIFFS.none;
  const ang = F.kind === 'bulb' ? 360 : (s.angle || F.beam) * D.widen, zoom = F.kind === 'spot' ? Math.pow(F.beam / ang, 2) : F.kind === 'softbox' ? F.beam / ang : 1;
  return F.cd * Math.min(dim, 1) * (dim > 1 ? dim : 1) * zoom * Math.pow(2, -(G2.stop + D.stop));
}
/* ---------- the true sun ---------- */
const CITIES = {
  kenitra: { ar: 'القنيطرة', lat: 34.26, lon: -6.58 }, rabat: { ar: 'الرباط', lat: 34.02, lon: -6.84 }, casablanca: { ar: 'الدار البيضاء', lat: 33.57, lon: -7.59 },
  tangier: { ar: 'طنجة', lat: 35.76, lon: -5.83 }, chefchaouen: { ar: 'شفشاون', lat: 35.17, lon: -5.27 }, fes: { ar: 'فاس', lat: 34.03, lon: -5.0 },
  meknes: { ar: 'مكناس', lat: 33.89, lon: -5.55 }, marrakech: { ar: 'مراكش', lat: 31.63, lon: -8.0 }, essaouira: { ar: 'الصويرة', lat: 31.51, lon: -9.77 },
  agadir: { ar: 'أكادير', lat: 30.42, lon: -9.6 }, ouarzazate: { ar: 'ورزازات', lat: 30.92, lon: -6.89 }, merzouga: { ar: 'مرزوكة', lat: 31.1, lon: -4.01 },
  oujda: { ar: 'وجدة', lat: 34.68, lon: -1.91 }, laayoune: { ar: 'العيون', lat: 27.15, lon: -13.2 }, dakhla: { ar: 'الداخلة', lat: 23.68, lon: -15.96 }
};
/* NOAA solar position: azimuth from north clockwise, elevation above the horizon (degrees) */
function solarPos(lat, lon, dateStr, hour, tz) {
  const d = new Date((dateStr || '2026-06-21') + 'T00:00:00Z'), y0 = Date.UTC(d.getUTCFullYear(), 0, 1), doy = Math.floor((d - y0) / 864e5) + 1;
  const g = 2 * Math.PI / 365 * (doy - 1 + (hour - 12) / 24);
  const eqt = 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g) - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g));
  const decl = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g) - .002697 * Math.cos(3 * g) + .00148 * Math.sin(3 * g);
  const tst = hour * 60 + eqt + 4 * lon - 60 * tz, ha = (tst / 4 - 180) * D2R, la = lat * D2R;
  const cz = Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(ha), zen = Math.acos(clamp(cz, -1, 1));
  let az = Math.acos(clamp((Math.sin(la) * Math.cos(zen) - Math.sin(decl)) / (Math.cos(la) * Math.sin(zen) || 1e-9), -1, 1)) / D2R; az = ha > 0 ? (az + 180) % 360 : (540 - az) % 360;
  return { az, el: 90 - zen / D2R };
}
function sunTimes(c, dateStr, tz) {
  const f = h => solarPos(c.lat, c.lon, dateStr, h, tz).el, find = (a, b, lvl) => { let fa = f(a) - lvl; for (let i = 0; i < 40; i++) { const m = (a + b) / 2, fm = f(m) - lvl; if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else b = m; } return (a + b) / 2; };
  let noon = 12, best = -99; for (let h = 10; h <= 15; h += .05) { const e = f(h); if (e > best) { best = e; noon = h; } }
  return { rise: find(3, noon, -.83), set: find(noon, 22, -.83), gm: find(noon, 22, 6), gm0: find(3, noon, 6), noon, max: best };
}
const hm = h => { const H = Math.floor(h), M = Math.round((h - H) * 60); return `${String(M === 60 ? H + 1 : H).padStart(2, '0')}:${String(M % 60).padStart(2, '0')}`; };
/* colours of the hour that matches this elevation in the morning or evening */
function todForEl(el, am) { let best = am ? 9 : 17, bd = 1e9; const a = am ? 5 : 13, b = am ? 13 : 21; for (let h = a; h <= b; h += .05) { const d = Math.abs(lerpTod(h).el - el); if (d < bd) { bd = d; best = h; } } return best; }
function realSun(S, o) {
  const c = CITIES[o.city] || CITIES.kenitra, tod = o.tod != null ? o.tod : 12, P = solarPos(c.lat, c.lon, o.date, tod, o.tz == null ? 1 : o.tz), T = sunTimes(c, o.date, o.tz == null ? 1 : o.tz);
  let L;
  if (P.el < -5) { L = Object.assign({}, lerpTod(22)); L.az = 180 - (o.north || 0) - 200; }
  else { L = Object.assign({}, lerpTod(todForEl(Math.max(P.el, -3), tod < T.noon))); L.el = Math.max(P.el, -2); L.az = 180 - (o.north || 0) - P.az; }
  L.real = { az: P.az, el: P.el, city: c, times: T }; return L;
}
/* ---------- light meter ---------- */
const _mr = new THREE.Raycaster();
function shadowed(from, dir, skip, far) {
  _mr.set(from, dir); _mr.far = far || 80; const objs = []; if (envG) objs.push(envG); ST.items.forEach(s => { if (s.id !== skip && OBJ[s.id] && !(PROPS[s.type] && PROPS[s.type].light)) objs.push(OBJ[s.id].root); });
  const h = _mr.intersectObjects(objs, true).filter(i => i.object.visible && i.object.material !== GHOST && !(i.object.material && i.object.material.transparent && i.object.material.opacity < .5));
  return h.length > 0;
}
/* illuminance on the face of a person (or the middle of a thing), from the sun, the sky and every fixture */
function meterAt(id, t) {
  const s = itemById(id), Lm = s && lmOf(id, t == null ? RT.t : t); if (!Lm) return null;
  const P = (Lm.eye || Lm.chest || V3(Lm.base.x, Lm.foot + Lm.H * .6, Lm.base.z)).clone(), st = evalItem(s, t == null ? RT.t : t), f = V3(Math.sin(st.rot), 0, Math.cos(st.rot));
  const right = V3(f.z, 0, -f.x), sides = { front: f, left: right.clone().negate(), right };
  const L = lightOf(), inside = !!INDOOR[ST.env] || !!(isLib(ST.env) && LIB.items[ST.env.slice(4)] && LIB.items[ST.env.slice(4)].indoor);
  const E = { front: 0, left: 0, right: 0 }, parts = [];
  const add = (name, dir, lux) => { let tot = 0; for (const k in sides) { const c = Math.max(0, sides[k].dot(dir)); E[k] += lux * (k === 'front' ? (.35 + .65 * c) : c); tot = Math.max(tot, lux * c); } parts.push({ name, lux }); };
  const amb = L.hi * (inside ? 90 : 9000) * (L.el > 0 ? 1 : .02); for (const k in E) E[k] += amb; parts.push({ name: 'السماء والمحيط', lux: amb });
  if (L.el > 0) { const sd = V3(Math.sin(L.az * D2R) * Math.cos(L.el * D2R), Math.sin(L.el * D2R), Math.cos(L.az * D2R) * Math.cos(L.el * D2R)).normalize();
    if (!shadowed(P.clone().addScaledVector(sd, .3), sd, id)) add('الشمس', sd, L.si * 98000 * Math.sin(L.el * D2R) ** .6); else parts.push({ name: 'الشمس (محجوبة)', lux: 0 }); }
  ST.items.forEach(x => {
    if (!(PROPS[x.type] && PROPS[x.type].light) || x.power === 0) return; const o = OBJ[x.id]; if (!o || !o.film) return;
    const hp = new THREE.Vector3(); o.film.head.getWorldPosition(hp); const v = P.clone().sub(hp), d = Math.max(.3, v.length()); v.normalize();
    let k = 1; if (o.film.kind !== 'bulb') { const ax = new THREE.Vector3(); o.film.light.target.getWorldPosition(ax); ax.sub(hp).normalize(); const a = Math.acos(clamp(ax.dot(v), -1, 1)) / D2R, half = (x.angle || fixOf(x).beam) / 2 * (DIFFS[x.diff || 'none'] || DIFFS.none).widen; k = a > half ? Math.max(0, 1 - (a - half) / 12) : 1; }
    if (k <= 0) return; const lux = fixCd(x) * k / (d * d), dir = v.negate();
    if (hp.distanceTo(P) > .6 && shadowed(P.clone().addScaledVector(dir, .25), dir, id, hp.distanceTo(P) - .5)) { parts.push({ name: x.name + ' (محجوب)', lux: 0 }); return; }
    add(x.name, dir, lux);
  });
  const hi = Math.max(E.left, E.right, E.front * .9), lo = Math.max(1, Math.min(E.left, E.right)), lux = E.front, iso = ST.iso || 800, t2 = 1 / 48;
  const N = Math.sqrt(Math.max(.01, lux) * iso * t2 / 250), stops = [1, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22, 32, 45, 64, 90], fs = stops.reduce((a, b) => Math.abs(Math.log2(b / N)) < Math.abs(Math.log2(a / N)) ? b : a);
  return { lux: Math.round(lux), N, fs, ratio: hi / lo, iso, parts: parts.filter(p => p.lux > .5 || /محجوب/.test(p.name)).sort((a, b) => b.lux - a.lux) };
}
function meterCard(id) {
  const m = meterAt(id); if (!m) return '';
  const ratio = m.ratio >= 1.15 ? `${m.ratio < 10 ? m.ratio.toFixed(1) : Math.round(m.ratio)}:1 · ${Math.log2(m.ratio).toFixed(1)} ستوب` : 'متساوية تقريبًا';
  const tip = m.N > 22 ? 'ضوء قوي جدًا: استعمل فلتر ND أو خفّض ISO.' : m.N < 1.4 ? 'ضوء ضعيف: ارفع ISO أو أضف ضوءًا.' : m.ratio > 8 ? 'تباين عالٍ: إضاءة درامية (low key).' : m.ratio < 1.6 ? 'إضاءة مسطحة: أضف ضوءًا جانبيًا لنحت الوجه.' : '';
  return `<div class="meter"><div class="mrow"><b><bdi dir="ltr">${m.lux.toLocaleString('en')}</bdi> لوكس</b><span>فتحة العدسة <bdi dir="ltr">f/${m.fs}</bdi> <small>(<bdi dir="ltr">ISO ${m.iso} · 1/48</bdi>)</small></span></div>
  <div class="mrow"><span>تباين الجانبين</span><bdi dir="ltr">${ratio}</bdi></div>
  <div class="mparts">${m.parts.slice(0, 5).map(p => `<span>${esc(p.name)} <bdi dir="ltr">${Math.round(p.lux).toLocaleString('en')}</bdi></span>`).join('')}</div>${tip ? `<p class="note">${tip}</p>` : ''}
  <div class="chips">${[400, 800, 1600, 3200].map(v => chip('ISO ' + v, (ST.iso || 800) === v, `data-act="iso" data-v="${v}"`)).join('')}</div></div>`;
}
/* ---------- panels ---------- */
function fixtureSection(s) {
  const F = fixOf(s), kind = s.type === 'bulb' ? 'bulb' : s.type, list = Object.entries(FIXTURES).filter(([k, f]) => f.kind === kind), k0 = s.k || F.k;
  return `<div class="row"><span>الجهاز</span><select data-f="fix" data-s="item">${list.map(([k, f]) => `<option value="${k}"${(s.fix || FIX_DEF[kind]) === k ? ' selected' : ''}>${f.ar}</option>`).join('')}</select></div>
  ${rng('حرارة اللون (كلفن)', 'k', 1800, 10000, 100, k0, 'item')}
  <div class="row"><span>جيلاتين</span><div class="chips">${Object.entries(GELS).map(([k, g]) => chip(g.ar, (s.gel || 'none') === k, `data-act="set" data-s="item" data-f="gel" data-v="${k}"`)).join('')}</div></div>
  ${kind !== 'bulb' ? `<div class="row"><span>ناشر الضوء</span><div class="chips">${Object.entries(DIFFS).map(([k, d]) => chip(d.ar, (s.diff || 'none') === k, `data-act="set" data-s="item" data-f="diff" data-v="${k}"`)).join('')}</div></div>` : ''}
  <p class="note">الضوء بلون <span class="kdot" style="background:${lightHex(s)}"></span> · شدته عند 3 أمتار <bdi dir="ltr">${Math.round(fixCd(s) / 9).toLocaleString('en')}</bdi> لوكس</p>`;
}
function sunSection() {
  const o = ST.lt || {}; if (!o.city) return `<div class="btns"><button class="btn" data-act="sunOn">☀ شمس حقيقية: مدينة وتاريخ</button></div>`;
  const c = CITIES[o.city] || CITIES.kenitra, T = sunTimes(c, o.date, o.tz == null ? 1 : o.tz), P = solarPos(c.lat, c.lon, o.date, o.tod != null ? o.tod : 12, o.tz == null ? 1 : o.tz);
  return `<div class="sunbox"><div class="row"><span>المدينة</span><select data-f="city" data-s="lt">${Object.entries(CITIES).map(([k, x]) => `<option value="${k}"${o.city === k ? ' selected' : ''}>${x.ar}</option>`).join('')}</select></div>
  <div class="row"><span>التاريخ</span><input type="date" data-f="date" data-s="lt" value="${o.date || '2026-06-21'}"></div>
  ${rng('الشمال في الديكور', 'north', -180, 180, 5, o.north || 0, 'lt')}
  <p class="note">شروق <bdi dir="ltr">${hm(T.rise)}</bdi> · الساعة الذهبية من <bdi dir="ltr">${hm(T.gm)}</bdi> · غروب <bdi dir="ltr">${hm(T.set)}</bdi> · أعلى ارتفاع <bdi dir="ltr">${Math.round(T.max)}°</bdi></p>
  <p class="note">الآن: الشمس على ارتفاع <bdi dir="ltr">${Math.round(P.el)}°</bdi> من جهة <b>${compassAr(P.az)}</b>. اتجاه الشمال يظهر في المخطط 2D.</p>
  <div class="btns"><button class="btn" data-act="sunGold">الساعة الذهبية</button><button class="btn" data-act="sunOff">إيقاف الشمس الحقيقية</button></div></div>`;
}
function compassAr(az) { return ['الشمال', 'الشمال الشرقي', 'الشرق', 'الجنوب الشرقي', 'الجنوب', 'الجنوب الغربي', 'الغرب', 'الشمال الغربي'][Math.round(((az % 360) + 360) % 360 / 45) % 8]; }
function lightAct(A, v) {
  const o = ST.lt = ST.lt || {};
  if (A === 'sunOn') { o.city = 'kenitra'; o.date = new Date().toISOString().slice(0, 10); if (o.tod == null) o.tod = 17; o.north = o.north || 0; commit(); return true; }
  if (A === 'sunOff') { delete o.city; delete o.date; delete o.north; commit(); return true; }
  if (A === 'sunGold') { const c = CITIES[o.city] || CITIES.kenitra, T = sunTimes(c, o.date, o.tz == null ? 1 : o.tz); o.tod = +(T.gm + .25).toFixed(2); commit(); return true; }
  if (A === 'iso') { ST.iso = +v; commit(); return true; }
  if (A === 'look') { ST.look = v; commit(); return true; }
  if (A === 'lcSet') { const s = itemById(RT.sel); if (s) { s.lc = v; delete s.k; delete s.gel; commit(); } return true; }
  return false;
}
