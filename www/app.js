'use strict';
/* ===== אחסון (IndexedDB) ===== */
const DB = (() => {
  let _db;
  const open = () => _db ? Promise.resolve(_db) : new Promise((res, rej) => {
    const r = indexedDB.open('luach-mobile', 3);
    r.onupgradeneeded = () => {
      const d = r.result, has = n => d.objectStoreNames.contains(n);
      if (!has('cals')) d.createObjectStore('cals', { keyPath: 'id' });
      if (!has('pages')) d.createObjectStore('pages');
      if (!has('notes')) d.createObjectStore('notes');     // הערות אישיות: מפתח = תאריך yyyy-mm-dd
      if (!has('kv')) d.createObjectStore('kv');           // הגדרות (תזכורות)
      if (!has('events')) d.createObjectStore('events', { keyPath: 'id' });   // אירועים וימי הולדת
    };
    r.onsuccess = () => { _db = r.result; res(_db); };
    r.onerror = () => rej(r.error);
  });
  const tx = async (stores, mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(stores, mode); let out;
      Promise.resolve(fn(t)).then(v => { out = v; }, rej);
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  };
  const rq = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return {
    list: () => tx(['cals'], 'readonly', t => rq(t.objectStore('cals').getAll())),
    get: id => tx(['cals'], 'readonly', t => rq(t.objectStore('cals').get(id))),
    notesAll: () => tx(['notes'], 'readonly', async t => { const st = t.objectStore('notes'), k = await rq(st.getAllKeys()), v = await rq(st.getAll()); const o = {}; k.forEach((key, i) => o[key] = v[i]); return o; }),
    noteSet: (k, v) => tx(['notes'], 'readwrite', t => { v ? t.objectStore('notes').put(v, k) : t.objectStore('notes').delete(k); }),
    evAll: () => tx(['events'], 'readonly', t => rq(t.objectStore('events').getAll())),
    evPut: ev => tx(['events'], 'readwrite', t => { t.objectStore('events').put(ev); }),
    evDel: id => tx(['events'], 'readwrite', t => { t.objectStore('events').delete(id); }),
    kvGet: k => tx(['kv'], 'readonly', t => rq(t.objectStore('kv').get(k))),
    kvSet: (k, v) => tx(['kv'], 'readwrite', t => { t.objectStore('kv').put(v, k); }),
    page: (id, p) => tx(['pages'], 'readonly', t => rq(t.objectStore('pages').get(id + ':' + p))),
    async remove(id) {
      await tx(['cals', 'pages'], 'readwrite', async t => {
        t.objectStore('cals').delete(id);
        const ps = t.objectStore('pages');
        ps.delete(IDBKeyRange.bound(id + ':', id + ':￿'));
      });
    },
    async save(cal, pages, onProgress) {          // pages: {num: Blob}
      await this.remove(cal.id);
      const keys = Object.keys(pages); let i = 0;
      for (const k of keys) {                       // עסקה לכל עמוד כדי לא להחזיק הכל בזיכרון
        await tx(['pages'], 'readwrite', t => { t.objectStore('pages').put(pages[k], cal.id + ':' + k); });
        delete pages[k];
        if (onProgress) onProgress(++i, keys.length);
      }
      await tx(['cals'], 'readwrite', t => { t.objectStore('cals').put(cal); });
    }
  };
})();

/* ===== מצב ===== */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת קודש'];
const DAY_LET = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const GREG = ['', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const KEY_TIMES = ['הנץ החמה הנראה', 'שקיעת החמה', 'הדלקת נרות', 'צאת שבת'];
const S = { tileItems: ['הנץ החמה הנראה', 'סוף זמן ק"ש (מג"א)', 'סוף זמן ק"ש (גר"א)', 'סוף זמן תפילה (גר"א)', 'חצות יום ולילה', 'מנחה גדולה', 'הדלקת נרות', 'שקיעת החמה', 'צאת הכוכבים'], notes: {}, events: [], gsync: { calId: '', cats: {} }, rems: [], opts: { skipHoly: true }, dayTimes: { order: [], hidden: [] }, mon: null, monSel: null, cal: null, week: 0, day: 0, tab: 'vDay', zoom: 1, spread: null, hl: null, urls: [], pageReq: 0 };

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normW = s => String(s).replace(/[֑-ׇ"'״׳`´’‘“”\-–.,:;()\[\]]/g, '');
function toast(t, ms = 2600) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toast._t); if (ms) toast._t = setTimeout(() => e.hidden = true, ms); }
const weekLabel = w => /^(שבת|חג|ראש|יום|חול)/.test(w.parasha) ? w.parasha : 'פרשת ' + w.parasha;
const weekStart = w => parseIso(w.start);

/* ===== טעינת לוח ===== */
async function openCal(id) {
  const c = await DB.get(id);
  if (!c) return false;
  c.dayMap = {}; for (const d of c.data.days) c.dayMap[d[0] + ':' + d[1]] = d;
  c.pageWeek = {}; c.weeks.forEach((w, i) => { c.pageWeek[w.pr] = i; c.pageWeek[w.pl] = i; });
  S.cal = c; S.hl = null;
  try { localStorage.setItem('cal', id); } catch (e) {}
  $('#title').textContent = c.name;
  const sel = $('#weekSel'); sel.innerHTML = '';
  c.weeks.forEach((w, i) => { const o = document.createElement('option'); o.value = i; o.textContent = weekLabel(w); sel.appendChild(o); });
  return true;
}
function todayPos() {
  const c = S.cal, t = iso(new Date());
  const i = c.weeks.findIndex(w => w.start <= t && t <= w.end);
  const dow = new Date().getDay();
  if (i >= 0) return [i, dow];
  return [t > c.weeks[c.weeks.length - 1].end ? c.weeks.length - 1 : 0, dow];
}
function showShell() {
  const has = !!S.cal;
  $('#empty').hidden = has; $('#app').hidden = !has; $('#tabs').hidden = !has;
  $$('.nav,.nav2').forEach(e => e.hidden = !has);
  $('#btnSearch').hidden = !has;
  $('#btnMenu').textContent = has ? '⚙' : '⋮'; $('#btnMenu').setAttribute('aria-label', has ? 'הגדרות' : 'תפריט');
  if (!has) { $('#title').textContent = 'לוח עיתים לבינה'; $('#searchRow').hidden = true; }
}
function goto(week, day, tab) {
  const c = S.cal; if (!c) return;
  S.week = Math.max(0, Math.min(c.weeks.length - 1, week));
  if (day != null) S.day = day;
  $('#weekSel').value = S.week;
  if (tab) setTab(tab, true);
  render();
}
function setTab(t, silent) {
  if (t !== 'vSearch') S.prevTab = t;
  S.tab = t;
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $$('.view').forEach(v => v.hidden = v.id !== t);
  if (S.cal) {                                                   // בחודש ובהגדרות אין צורך בבורר השבועות
    $$('.nav').forEach(e => e.hidden = t === 'vMonth' || t === 'vSettings');
    $$('.nav2').forEach(e => e.hidden = t === 'vSettings');
  }
  $('#daySubTabs').hidden = !S.cal || t !== 'vDay';               // הסרגל התחתון — רק בדף היום
  if (!silent) render();
}

/* ===== תצוגה ===== */
function render() {
  if (!S.cal) return;
  if (S.tab === 'vDay') { renderDay(); renderNotes(); }
  else if (S.tab === 'vPages') renderPages();
  else if (S.tab === 'vMonth') renderMonth();
  else if (S.tab === 'vSettings') renderSettings();
}
function dayDate(w, di) { return addDays(weekStart(w), di); }
function chipsHtml() {
  const w = S.cal.weeks[S.week], today = iso(new Date());
  return DAY_NAMES.map((n, i) => {
    const d = dayDate(w, i);
    return `<button data-d="${i}" class="${i === S.day ? 'on' : ''} ${iso(d) === today ? 'today' : ''} ${S.notes[iso(d)] || Ev.has(iso(d)) ? 'hasnote' : ''}">${DAY_LET[i]}<b>${d.getDate()}</b></button>`;
  }).join('');
}
function renderChips() { const h = chipsHtml(); $('#dayChips').innerHTML = h; $('#pagesDays').innerHTML = h; }
function selectDay(i) {
  S.day = i; renderChips();
  if (S.tab === 'vDay') renderDay(); else refreshFrames();
}
let noteBind = null;
// דף היום מחולק לשניים: זמנים / הלכות ועוד (נזכר בין פתיחות)
function setDayTab(t) {
  S.dayTab = t === 'info' ? 'info' : 'times'; lsSet('dayTab', S.dayTab);
  $$('#daySubTabs button').forEach(b => b.classList.toggle('on', b.dataset.st === S.dayTab));
  $$('#vDay .stp').forEach(p => p.hidden = p.dataset.p !== S.dayTab);
  $('#vDay').classList.toggle('st-times', S.dayTab === 'times');
}
$('#daySubTabs').onclick = e => { const b = e.target.closest('[data-st]'); if (b) { setDayTab(b.dataset.st); $('#vDay').scrollTop = 0; } };
function renderDay() {
  const c = S.cal, w = c.weeks[S.week];
  if (S.hl) S.dayTab = 'info';                                   // תוצאת חיפוש — ההלכות והמנהגים בדף השני
  setDayTab(S.dayTab || lsGet('dayTab', 'times'));
  renderChips();
  const d = dayDate(w, S.day), h = Heb.fmt(d.getFullYear(), d.getMonth() + 1, d.getDate());
  $('#dayTitle').textContent = `יום ${DAY_NAMES[S.day]} · ${h.text}`;
  $('#daySub').textContent = `${d.getDate()} ${GREG[d.getMonth() + 1]} ${d.getFullYear()} · ${weekLabel(w)} · ${c.name} · עמודים ${w.pr}–${w.pl} בלוח המקורי`;
  const row = c.dayMap[S.week + ':' + S.day];
  let raw = []; try { raw = row && row[2] ? JSON.parse(row[2]) : []; } catch (e) {}
  const visible = applyTimesPref(raw), allTimes = raw.length, hiddenN = allTimes - visible.length;
  const times = S.showAllTimes ? applyTimesPref(raw, true) : visible;   // "הצג את כל הזמנים" — זמני, לא משנה את ההגדרות
  $('#dayBanners').innerHTML = dayBanners(iso(d)).map(b => `<span class="mb" style="background:${b.color}">${esc(b.t)}</span>`).join('');
  $('#timesGrid').innerHTML = times.map(([l, v]) => `<div class="tc ${KEY_TIMES.includes(l) ? 'key' : ''}"><small>${esc(l)}</small><span>${esc(v)}</span></div>`).join('') ||
    `<div class="muted" style="grid-column:1/-1">${allTimes ? 'כל הזמנים מוסתרים' : 'אין נתונים בלוח זה'}</div>`;
  const sa = $('#tShowAll');
  sa.hidden = !hiddenN; sa.textContent = S.showAllTimes ? 'הצג רק את הזמנים שבחרתי' : `הצג את כל הזמנים (${hiddenN} מוסתרים)`;
  const info = [];
  info.push(['לימוד יומי', row && row[3] ? row[3].split(' | ').map(esc).join('<br>') : 'אין נתונים בלוח זה']);
  info.push(['תאריכי פטירה ודברי ימי עם ישראל', row && row[5] ? esc(row[5]).replace(/\n/g, '<br>') : '']);
  $('#infoCards').innerHTML = info.filter(x => x[1]).map(([t, b]) => `<div class="icard"><div class="ct">${t}</div><div class="cb">${b}</div></div>`).join('');
  const cu = $('#customsCard'); cu.hidden = !(row && row[6]);
  if (row && row[6]) $('#customsBody').innerHTML = esc(row[6]).replace(/\n/g, '<br>');
  const dk = iso(d), ta = $('#pnote'); ta.value = S.notes[dk] || '';
  noteBind = dk; let nt;
  const save = (explicit) => {
    clearTimeout(nt); if (noteBind !== dk) return; const v = ta.value.trim();
    if ((S.notes[dk] || '') !== v) {
      if (v) S.notes[dk] = v; else delete S.notes[dk];
      if (S.cal) S.cal._corpus = null;
      DB.noteSet(dk, v).catch(() => toast('שמירת ההערה נכשלה'));
      const chip = $(`#dayChips button[data-d="${S.day}"]`); if (chip) chip.classList.toggle('hasnote', !!v || Ev.has(dk));
      Ev.queueSync();
    }
    if (explicit === true) toast('ההערה נשמרה');
  };
  ta.oninput = () => { clearTimeout(nt); nt = setTimeout(save, 500); };
  ta.onblur = () => save();
  $('#pnoteSave').onclick = () => save(true);
  Ev.renderDay(dk);
}
function renderNotes() {
  let html = S.cal.data.notes[String(S.week)] || '';
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
  $('#notesBox').innerHTML = html || `<div class="muted">אין הלכות ומנהגים לשבוע זה</div>`;
}
function isSpread() { return S.spread != null ? S.spread : window.innerWidth >= 900; }
async function renderPages() {
  const c = S.cal, w = c.weeks[S.week], box = $('#pagesBox'), req = ++S.pageReq;
  const spread = isSpread();
  renderChips();
  $('#zMode').textContent = spread ? 'ספר' : 'עמוד אחד';
  box.className = spread ? 'spread' : '';
  S.urls.forEach(u => URL.revokeObjectURL(u)); S.urls = [];
  box.innerHTML = '';
  const ord = [w.pr, w.pl];                                  // RTL: הראשון מימין
  const els = {};
  ord.forEach((p, k) => {
    const sz = c.page_sizes[p] || [595, 842, 1, 1];
    const el = document.createElement('div'); el.className = 'pg'; el.dataset.p = p; el.dataset.ar = sz[1] / sz[0];
    el.innerHTML = '<div class="ph">טוען…</div>'; box.appendChild(el); els[p] = el;
    el.addEventListener('click', ev => tapPage(ev, el, p));
    if (spread && k === 0) { const sp = document.createElement('div'); sp.className = 'spine'; box.appendChild(sp); }
  });
  applyZoom();
  for (const p of ord) {
    const blob = await DB.page(c.id, p);
    if (req !== S.pageReq) return;
    const el = els[p];
    if (!blob) { el.querySelector('.ph').textContent = 'העמוד חסר'; continue; }
    const url = URL.createObjectURL(blob); S.urls.push(url);
    const sz = c.page_sizes[p];
    el.innerHTML = `<img src="${url}" alt="עמוד ${p}" draggable="false">`;
    if (S.hl && S.hl.terms.length) addHighlights(el, p, sz);
  }
  refreshFrames();
  const first = $('.hl'); if (first && S.hl && S.hl.scroll) { first.scrollIntoView({ block: 'center', inline: 'center' }); S.hl.scroll = false; }
  else if (!S.hl) scrollToFrame();
}
/* מסגרת על היום הנבחר בעמודי הלוח (שורת הטבלה בעמוד הראשון, שורת היום בעמוד הימים, וגוש היארצייטים בעדינות) */
function refreshFrames() {
  $$('.pg .dayframe').forEach(e => e.remove());
  const g = (S.cal.geo || {})[String(S.week)]; if (!g) return;
  const w = S.cal.weeks[S.week], d = dayDate(w, S.day), h = Heb.fmt(d.getFullYear(), d.getMonth() + 1, d.getDate());
  const tag = `יום ${DAY_LET[S.day]} · ${h.text}`;
  const mk = (el, sz, y0, y1, x0, x1, cls, label) => {
    const f = document.createElement('div'); f.className = 'dayframe ' + cls;
    f.style.cssText = `left:${x0 / sz[0] * 100}%;width:${(x1 - x0) / sz[0] * 100}%;top:${y0 / sz[1] * 100}%;height:${(y1 - y0) / sz[1] * 100}%`;
    if (label) f.innerHTML = `<span class="tag">${esc(label)}</span>`;
    el.appendChild(f);
  };
  for (const key of ['t', 'd']) {
    const gg = g[key]; if (!gg) continue;
    const el = $(`.pg[data-p="${gg.page}"]`); if (!el) continue;
    const sz = S.cal.page_sizes[gg.page]; if (!sz) continue;
    const r = gg.rows[S.day]; if (!r) continue;
    mk(el, sz, r[0] - 0.6, r[1] + 0.6, gg.x[0] - 1.5, gg.x[1] + 1.5, 'main', tag);
    if (gg.yz && gg.yz[S.day]) mk(el, sz, gg.yz[S.day][0] + 0.5, gg.yz[S.day][1] - 0.5, 29, 201, 'soft', '');
  }
}
function scrollToFrame() {
  const f = $('.dayframe.main'); if (!f) return;
  const sc = $('#pagesScroll'), a = f.getBoundingClientRect(), b = sc.getBoundingClientRect();
  if (a.top < b.top + 40 || a.bottom > b.bottom - 40) sc.scrollTop += a.top - b.top - b.height / 3;
}
function tapPage(ev, el, p) {                               // לחיצה על שורת יום בעמוד = בחירת אותו יום
  const g = (S.cal.geo || {})[String(S.week)]; if (!g) return;
  const sz = S.cal.page_sizes[p]; if (!sz) return;
  const rc = el.getBoundingClientRect();
  const x = (ev.clientX - rc.left) / rc.width * sz[0], y = (ev.clientY - rc.top) / rc.height * sz[1];
  for (const key of ['t', 'd']) {
    const gg = g[key]; if (!gg || gg.page !== p) continue;
    if (x < gg.x[0] - 2 || x > gg.x[1] + 2) continue;
    const i = gg.rows.findIndex(r => y >= r[0] && y < r[1]);
    if (i >= 0 && i !== S.day) { selectDay(i); return; }
  }
}
function addHighlights(el, p, sz) {
  const words = c_words(p); if (!words) return;
  for (const [wd, x, y, w, h] of words) {
    const n = normW(wd);
    if (!n || !S.hl.terms.some(t => n.includes(t))) continue;
    const d = document.createElement('div'); d.className = 'hl';
    d.style.cssText = `left:${x / sz[0] * 100}%;top:${y / sz[1] * 100}%;width:${w / sz[0] * 100}%;height:${h / sz[1] * 100}%`;
    el.appendChild(d);
  }
}
const c_words = p => S.cal.words[String(p)];
function baseWidth() {
  const sc = $('#pagesScroll'), avail = sc.clientWidth - 24;
  return isSpread() ? (avail - 14) / 2 : avail;
}
function applyZoom() {
  const bw = baseWidth() * S.zoom;
  $$('.pg').forEach(el => { el.style.width = bw + 'px'; el.style.height = bw * el.dataset.ar + 'px'; });
}
function setZoom(z, cx, cy) {
  const sc = $('#pagesScroll'), old = S.zoom;
  S.zoom = Math.max(0.5, Math.min(5, z));
  const k = S.zoom / old, rect = sc.getBoundingClientRect();
  const px = (cx == null ? rect.width / 2 : cx - rect.left), py = (cy == null ? rect.height / 2 : cy - rect.top);
  // במסמך RTL ‏scrollLeft הוא ≤ 0 — ממירים למרחק משמאל ובחזרה
  const toLeft = () => sc.scrollLeft + (sc.scrollWidth - sc.clientWidth);
  const sx = toLeft(), sy = sc.scrollTop;
  applyZoom();
  const nl = (sx + px) * k - px;
  sc.scrollLeft = nl - (sc.scrollWidth - sc.clientWidth); sc.scrollTop = (sy + py) * k - py;
}
(function pinch() {
  const sc = $('#pagesScroll'); let d0 = 0, z0 = 1;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  sc.addEventListener('touchstart', e => { if (e.touches.length === 2) { d0 = dist(e.touches); z0 = S.zoom; } }, { passive: true });
  sc.addEventListener('touchmove', e => {
    if (e.touches.length === 2 && d0) {
      e.preventDefault();
      setZoom(z0 * dist(e.touches) / d0, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
    }
  }, { passive: false });
  sc.addEventListener('touchend', e => { if (e.touches.length < 2) d0 = 0; }, { passive: true });
  sc.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setZoom(S.zoom * (e.deltaY < 0 ? 1.1 : 0.91), e.clientX, e.clientY); } }, { passive: false });
})();

/* ===== חיפוש ===== */
function plain(html) { const t = document.createElement('div'); t.innerHTML = html; return t.textContent.replace(/\s+/g, ' '); }
let corpus = null;
function posOfDate(dk) {
  const c = S.cal; if (!c) return null;
  const i = c.weeks.findIndex(w => w.start <= dk && dk <= w.end); if (i < 0) return null;
  return [i, parseIso(dk).getDay()];
}
function buildCorpus() {
  const c = S.cal; if (c._corpus) return c._corpus;
  const out = [];
  for (const d of c.data.days) {
    const t = [d[3], d[5], d[6]].filter(Boolean).join(' · ');
    if (t) out.push({ w: d[0], d: d[1], text: t, n: normW(t) });
  }
  for (const [wi, html] of Object.entries(c.data.notes)) { const t = plain(html); if (t.trim()) out.push({ w: +wi, d: null, text: t, n: normW(t) }); }
  for (const [dk, t] of Object.entries(S.notes)) {
    const p = posOfDate(dk); if (!p) continue;
    out.push({ w: p[0], d: p[1], text: 'הערה: ' + t, n: normW(t) });
  }
  c._corpus = out; return out;                                  // אירועים וחגים — בחיפוש נפרד (searchEventsHolidays), ראשונים
}
// חיפוש באירועים (כל הקטגוריות) ובחגים — גם מחוץ לטווח של הלוח. הקרובים קודם, אחר כך מה שעבר.
function searchEventsHolidays(terms) {
  const today = iso(new Date()), evs = [], hols = [];
  const match = t => { const n = normW(t); return terms.every(x => n.includes(x)); };
  for (const ev of S.events) {
    const c = Ev.CATS[ev.cat]; if (!c) continue;
    let occ = []; try { occ = c.occ(ev) || []; } catch (e) {}
    const o = occ.find(x => x.d >= today) || occ[occ.length - 1] || (ev.date ? { d: ev.date, t: c.title(ev), x: '' } : null);
    if (!o) continue;
    const text = [o.t || c.title(ev), c.desc ? c.desc(ev) : '', o.x, ev.note, ev.name, ev.title].filter(Boolean).join(' · ');
    if (!match(c.label + ' ' + c.plural + ' ' + text)) continue;
    evs.push({ kind: 'ev', ev, dk: o.d, past: o.d < today, cat: (c.icon || '') + ' ' + c.label, color: c.color || '#546E7A', text: String(o.t || c.title(ev)).replace(/^🎂 /, '') + (c.sub && c.sub(ev) ? ' · ' + c.sub(ev) : '') });
  }
  const il = !S.cal || S.cal.in_israel !== 0, start = addDays(new Date(), -30), seen = new Set();
  for (let i = 0; i < 400; i++) {
    const d = addDays(start, i), dk = iso(d);
    for (const h of Hol.of(d, il)) {
      if (!match(h.t + ' ' + Hol.KINDS[h.k].label)) continue;
      const key = h.t + dk; if (seen.has(key)) continue; seen.add(key);
      hols.push({ kind: 'hol', dk, past: dk < today, color: Hol.KINDS[h.k].color, text: h.t });
    }
  }
  const ord = (a, b) => (a.past - b.past) || (a.past ? b.dk.localeCompare(a.dk) : a.dk.localeCompare(b.dk));
  return evs.sort(ord).concat(hols.sort(ord).slice(0, 40));
}
function doSearch(q) {
  const box = $('#results'); const c = S.cal;
  const terms = q.split(/\s+/).map(normW).filter(Boolean);
  if (!terms.length) { box.innerHTML = ''; return; }
  const hits = [];
  // טקסט הלוח (מילים עם מיקום)
  for (const [p, words] of Object.entries(c.words)) {
    const wi = c.pageWeek[p]; if (wi == null) continue;
    const norm = words.map(x => normW(x[0]));
    if (!terms.every(t => norm.some(n => n.includes(t)))) continue;
    const idx = norm.findIndex(n => n.includes(terms[0]));
    const snip = words.slice(Math.max(0, idx - 4), idx + 6).map(x => x[0]).join(' ');
    hits.push({ w: wi, kind: 'page', p: +p, text: snip, order: wi * 10 });
  }
  for (const e of buildCorpus()) {
    if (!terms.every(t => e.n.includes(t))) continue;
    const i = e.n.indexOf(terms[0]);
    hits.push({ w: e.w, kind: e.d == null ? 'notes' : 'day', d: e.d, text: e.text.slice(Math.max(0, i - 25), i + 80), order: e.w * 10 + 1 });
  }
  hits.sort((a, b) => a.order - b.order);
  hits.unshift(...searchEventsHolidays(terms));                  // אירועים וחגים — ראשונים
  const hlTerms = (s) => esc(s).replace(new RegExp('(' + terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g'), '<mark>$1</mark>');
  if (!hits.length) { box.innerHTML = '<div class="muted">לא נמצאו תוצאות</div>'; return; }
  box.innerHTML = hits.slice(0, 120).map((h, i) => {
    const w = c.weeks[h.w];
    if (h.kind === 'ev' || h.kind === 'hol') {
      const d = parseIso(h.dk), hf = Heb.fmt(d.getFullYear(), d.getMonth() + 1, d.getDate()).text;
      return `<button class="res ${h.kind}" data-i="${i}" style="border-inline-start:4px solid ${h.color}"><small>${h.kind === 'ev' ? esc(h.cat) : 'חג ומועד'} · יום ${DAY_NAMES[d.getDay()]} ${esc(hf)} · ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}${h.past ? ' · עבר' : ''}</small>${hlTerms(h.text)}</button>`;
    }
    const where = h.kind === 'page' ? `עמוד ${h.p}` : h.kind === 'day' ? `יום ${DAY_NAMES[h.d]}` : 'הלכות השבוע';
    return `<button class="res" data-i="${i}"><small>${esc(weekLabel(w))} · ${where}</small>${hlTerms(h.text)}</button>`;
  }).join('') + (hits.length > 120 ? `<div class="muted">מוצגות 120 מתוך ${hits.length}</div>` : '');
  box._hits = hits; box._terms = terms;
}
$('#results').addEventListener('click', e => {
  const b = e.target.closest('.res'); if (!b) return;
  const box = $('#results'), h = box._hits[+b.dataset.i];
  if (h.kind === 'ev' || h.kind === 'hol') {                     // אירוע / חג: היום שלו (או החודש, אם מחוץ ללוח)
    closeSearch(true); S.hl = null;
    const p = posOfDate(h.dk);
    if (h.kind === 'ev' && h.ev) { if (p) { S.dayTab = 'info'; goto(p[0], p[1], 'vDay'); } else { setMonthTo(parseIso(h.dk)); setTab('vMonth'); } Ev.openEdit(h.ev); return; }
    if (p) { goto(p[0], p[1], 'vDay'); } else { setMonthTo(parseIso(h.dk)); setTab('vMonth'); }
    return;
  }
  S.hl = { terms: box._terms, scroll: true };
  closeSearch(true);
  if (h.kind === 'day') goto(h.w, h.d, 'vDay');
  else if (h.kind === 'notes') goto(h.w, null, 'vDay');
  else goto(h.w, null, 'vPages');
});
let qt; $('#q').addEventListener('input', e => {
  clearTimeout(qt);
  const v = e.target.value.trim();
  if (!v) { if (S.tab === 'vSearch') setTab(S.prevTab || 'vDay'); $('#results').innerHTML = ''; return; }
  if (S.tab !== 'vSearch') setTab('vSearch', true), $$('.view').forEach(x => x.hidden = x.id !== 'vSearch');
  qt = setTimeout(() => doSearch(v), 180);
});
function openSearch() { $('#searchRow').hidden = false; setTimeout(() => $('#q').focus(), 30); }
function closeSearch(keepText) {
  $('#searchRow').hidden = true;
  if (!keepText) { $('#q').value = ''; $('#results').innerHTML = ''; }
  if (S.tab === 'vSearch' && !keepText) setTab(S.prevTab || 'vDay');
}

/* ===== דלג לתאריך ===== */
function openGoto() {
  const c = S.cal, lo = parseIso(c.weeks[0].start), hi = parseIso(c.weeks[c.weeks.length - 1].end);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let sel = today >= lo && today <= hi ? today : addDays(weekStart(c.weeks[S.week]), S.day);
  // ברירת מחדל: לוח לפי חודש עברי; אפשר לעבור ללועזי (נשמר)
  let heb = lsGet('gotoMode', 'heb') !== 'greg';
  const hebOf = d => Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate());
  const dateOfRd = rd => { const [y, m, d] = Heb.dateOfRd(rd); return new Date(y, m - 1, d); };
  let gView, hView;                                        // gView = 1 בחודש הלועזי; hView = {y, m} של החודש העברי
  const setView = d => { gView = new Date(d.getFullYear(), d.getMonth(), 1); const h = hebOf(d); hView = { y: h.y, m: h.m }; };
  const shiftHeb = n => {
    let { y, m } = hView, ord = Heb.order(y), i = ord.indexOf(m) + n;
    if (i < 0) { y--; ord = Heb.order(y); i = ord.length - 1; } else if (i >= ord.length) { y++; ord = Heb.order(y); i = 0; }
    hView = { y, m: ord[i] };
  };
  setView(sel);
  const clamp = d => d < lo ? lo : d > hi ? hi : d;
  const body = $('#sheetBody');
  body.innerHTML = `<h3>דלג לתאריך</h3>
  <div class="gsel"><label>עברי</label><select id="hM"></select><input id="hY" type="number" min="5600" max="6000"></div>
  <div class="gsel"><label>לועזי</label><select id="gM"></select><input id="gY" type="number" min="1900" max="2200"></div>
  <div class="gnav"><button id="gPrev">→ חודש קודם</button><button id="gToday">היום</button><button id="gNext">חודש הבא ←</button></div>
  <div class="gnav"><button id="gMode"></button></div>
  <div class="gtitle" id="gT"></div><div class="cal" id="gCal"></div><div class="ginfo" id="gI"></div>
  <div class="gact"><button class="btn" id="gCancel">ביטול</button><button class="btn go" id="gGo">דלג לתאריך</button></div>`;
  $('#sheet').hidden = false;
  const gM = $('#gM'), gY = $('#gY'), hM = $('#hM'), hY = $('#hY');
  gM.innerHTML = GREG.slice(1).map((m, i) => `<option value="${i}">${m}</option>`).join('');
  let busy = false;
  const cell = (dt, big, small) => {
    const cls = (dt.getTime() === sel.getTime() ? 'sel ' : '') + (dt.getTime() === today.getTime() ? 'today' : '');
    return `<button class="${cls}" data-t="${dt.getTime()}" ${dt < lo || dt > hi ? 'disabled' : ''}>${big}<small>${small}</small></button>`;
  };
  function draw() {
    busy = true;
    let first, last;
    if (heb) {
      const rd = Heb.toRd(hView.y, hView.m, 1), len = Heb.monthLen(hView.y, hView.m);
      first = dateOfRd(rd); last = dateOfRd(rd + len - 1);
      const mid = dateOfRd(rd + 14); gM.value = mid.getMonth(); gY.value = mid.getFullYear();
      hY.value = hView.y; hM.innerHTML = Heb.order(hView.y).map(m => `<option value="${m}">${Heb.monthName(hView.y, m)}</option>`).join(''); hM.value = hView.m;
      const gr = first.getMonth() === last.getMonth() ? `${GREG[first.getMonth() + 1]} ${first.getFullYear()}` :
        `${GREG[first.getMonth() + 1]}${first.getFullYear() !== last.getFullYear() ? ' ' + first.getFullYear() : ''} – ${GREG[last.getMonth() + 1]} ${last.getFullYear()}`;
      $('#gT').textContent = `${Heb.monthName(hView.y, hView.m)} ${Heb.gematria(hView.y % 1000)} · ${gr}`;
    } else {
      first = gView; last = new Date(gView.getFullYear(), gView.getMonth() + 1, 0);
      gM.value = gView.getMonth(); gY.value = gView.getFullYear();
      const mid = hebOf(new Date(gView.getFullYear(), gView.getMonth(), 15));
      hY.value = mid.y; hM.innerHTML = Heb.order(mid.y).map(m => `<option value="${m}">${Heb.monthName(mid.y, m)}</option>`).join(''); hM.value = mid.m;
      const ha = hebOf(first), hb = hebOf(last);
      $('#gT').textContent = `${GREG[first.getMonth() + 1]} ${first.getFullYear()} · ${ha.m === hb.m ? Heb.monthName(ha.y, ha.m) : Heb.monthName(ha.y, ha.m) + ' – ' + Heb.monthName(hb.y, hb.m)} ${Heb.gematria(hb.y % 1000)}`;
    }
    busy = false;
    $('#gMode').textContent = heb ? 'הצג לפי חודש לועזי' : 'הצג לפי חודש עברי';
    let h = DAY_LET.map((n, i) => `<div class="dn">${i === 6 ? 'שבת' : n}</div>`).join('');
    h += '<div></div>'.repeat(first.getDay());
    for (let dt = first, i = 1; dt <= last; dt = addDays(dt, 1), i++) {
      if (heb) {
        const gd = dt.getDate(), small = (i === 1 || gd === 1) ? `${gd}/${dt.getMonth() + 1}` : gd;
        h += cell(dt, Heb.gematria(i, false), small);
      } else {
        const hd = hebOf(dt);
        h += cell(dt, dt.getDate(), Heb.gematria(hd.d, false));
      }
    }
    $('#gCal').innerHTML = h;
    const hs = hebOf(sel);
    $('#gI').textContent = `נבחר: יום ${DAY_NAMES[sel.getDay()]}, ${Heb.gematria(hs.d)} ${Heb.monthName(hs.y, hs.m)} ${Heb.gematria(hs.y % 1000)} | ${sel.getDate()} ${GREG[sel.getMonth() + 1]} ${sel.getFullYear()}`;
  }
  gM.onchange = gY.onchange = () => {
    if (busy) return; const y = +gY.value; if (y < 1900 || y > 2200) return;
    const d = new Date(y, +gM.value, 1);
    if (heb) setView(new Date(y, +gM.value, 15)); else gView = d;
    draw();
  };
  hM.onchange = hY.onchange = () => {
    if (busy) return; const y = +hY.value; if (y < 5600 || y > 6000) return;
    let m = +hM.value; const ord = Heb.order(y); if (!ord.includes(m)) m = m === 13 ? 12 : ord[0];
    if (heb) hView = { y, m }; else { const d = dateOfRd(Heb.toRd(y, m, 1)); gView = new Date(d.getFullYear(), d.getMonth(), 1); }
    draw();
  };
  $('#gPrev').onclick = () => { if (heb) shiftHeb(-1); else gView = new Date(gView.getFullYear(), gView.getMonth() - 1, 1); draw(); };
  $('#gNext').onclick = () => { if (heb) shiftHeb(1); else gView = new Date(gView.getFullYear(), gView.getMonth() + 1, 1); draw(); };
  $('#gToday').onclick = () => { sel = clamp(today); setView(sel); draw(); };
  $('#gMode').onclick = () => { heb = !heb; lsSet('gotoMode', heb ? 'heb' : 'greg'); setView(sel); draw(); };
  $('#gCal').onclick = e => { const b = e.target.closest('button[data-t]'); if (b) { sel = new Date(+b.dataset.t); draw(); } };
  $('#gCancel').onclick = closeSheet;
  $('#gGo').onclick = () => {
    closeSheet();
    const t = iso(sel); let i = c.weeks.findIndex(w => w.start <= t && t <= w.end); if (i < 0) i = 0;
    S.hl = null;
    if (S.tab === 'vMonth') { setMonthTo(sel); S.week = i; S.day = sel.getDay(); renderMonth(); return; }
    goto(i, sel.getDay());
    if (S.tab === 'vPages') render();
  };
  draw();
}
function closeSheet() { $('#sheet').hidden = true; }
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });

/* ===== ערכת נושא וצבע (אותן פלטות כמו בתוכנה במחשב) ===== */
const LIGHT = { bg:'#EBE9E4', surface:'#F8F7F4', alt:'#F0EEEA', border:'#DAD6CE', bs:'#C8C3B9', text:'#25221E', soft:'#4A453E', muted:'#8A847A',
  glass:'rgba(250, 249, 246, 0.82)', glassS:'rgba(255, 255, 255, 0.92)', btnTop:'#FFFFFF', btnBot:'#EDEBE6', desk:'#E2DFD8', spine:'#CFC8BA', pshadow:'0.16',
  marble:'marble_light.png', hl:'rgba(254, 240, 138, 0.59)', hlb:'rgb(217, 119, 6)', cardshadow:'0 1px 0 rgba(70,58,40,.04),0 6px 18px rgba(70,58,40,.10)', bar:'#EBE9E4' };
const DARK = { bg:'#10131A', surface:'#1A1F2A', alt:'#1F2530', border:'#2A3140', bs:'#394155', text:'#E6E9F0', soft:'#BDC4D2', muted:'#8790A2',
  glass:'rgba(26, 31, 42, 0.82)', glassS:'rgba(34, 40, 54, 0.92)', btnTop:'#2A3140', btnBot:'#1E2431', desk:'#0B0F16', spine:'#2C3A55', pshadow:'0.43',
  marble:'marble_dark.png', hl:'rgba(250, 204, 21, 0.24)', hlb:'rgb(250, 204, 21)', cardshadow:'0 6px 18px rgba(0,0,0,.45)', bar:'#10131A' };
const ACCENTS = {
  'כחול':  [['#3B5BDB', '#3050C4', '#EDF1FD'], ['#7C98F5', '#97AEF8', 'rgba(124, 152, 245, 0.16)']],
  'ירוק':  [['#1F8A6A', '#187559', '#E7F5F0'], ['#4CC7A0', '#6ED8B6', 'rgba(76, 199, 160, 0.16)']],
  'סגול':  [['#6D4AE0', '#5B3CC4', '#F0ECFD'], ['#A08CF5', '#B8A8F8', 'rgba(160, 140, 245, 0.16)']],
  'זהב':   [['#A8812C', '#8F6D22', '#F5EEDB'], ['#D9B25E', '#E6C57F', 'rgba(217, 178, 94, 0.16)']],
  'אבן':   [['#5F6B7A', '#4A5563', '#ECEFF2'], ['#9FB0C6', '#B8C6D9', 'rgba(159, 176, 198, 0.16)']],
  'ענבר':  [['#B45F06', '#9A5005', '#FBF0E3'], ['#E8A04D', '#F0B56E', 'rgba(232, 160, 77, 0.16)']],
  'גרפיט': [['#374151', '#1F2937', '#EEF0F3'], ['#AEB8C9', '#C9D1DE', 'rgba(174, 184, 201, 0.16)']],
};
const lsGet = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const themeName = () => { const t = lsGet('theme2', ''); return t || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); };
const accentName = () => ACCENTS[lsGet('accent', '')] ? lsGet('accent', '') : 'כחול';
function applyTheme() {
  const dark = themeName() === 'dark', p = dark ? DARK : LIGHT, ac = ACCENTS[accentName()][dark ? 1 : 0], r = document.documentElement.style;
  const set = { bg:p.bg, surface:p.surface, alt:p.alt, border:p.border, bs:p.bs, text:p.text, soft:p.soft, muted:p.muted, glass:p.glass, 'glass-s':p.glassS,
    'btn-top':p.btnTop, 'btn-bot':p.btnBot, desk:p.desk, spine:p.spine, pshadow:p.pshadow, marble:`url(${p.marble})`, hl:p.hl, 'hl-b':p.hlb, cardshadow:p.cardshadow,
    accent:ac[0], 'accent-h':ac[1], 'accent-soft':ac[2] };
  for (const [k, v] of Object.entries(set)) r.setProperty('--' + k, v);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  $('#btnTheme').textContent = dark ? '☀' : '☾';
  const mt = document.querySelector('meta[name=theme-color]'); if (mt) mt.content = p.bar;
  try { if (window.Android && window.Android.setBars) window.Android.setBars(p.bar, !dark); } catch (e) {}
  syncTile();
}
function openAccent() {
  const dark = themeName() === 'dark', body = $('#sheetBody'), cur = accentName();
  body.innerHTML = `<h3>צבע הדגשה</h3><div class="accrow">${Object.keys(ACCENTS).map(n => `<button class="btn ${n === cur ? 'on' : ''}" data-ac="${n}"><i style="background:${ACCENTS[n][dark ? 1 : 0][0]}"></i>${n}</button>`).join('')}</div>
    <div class="gact"><button class="btn" id="aClose">סגור</button></div>`;
  $('#sheet').hidden = false;
  $('#aClose').onclick = closeSheet;
  body.onclick = e => { const b = e.target.closest('[data-ac]'); if (!b) return; lsSet('accent', b.dataset.ac); applyTheme(); openAccent(); };
}

/* ===== תפריט ===== */
async function openMenu() {
  const cals = await DB.list(), body = $('#sheetBody');
  body.onclick = null;
  body.innerHTML = `<h3>לוחות</h3>
  ${S.cal ? '<button class="mitem" id="mRem">🔔 תזכורות…</button><button class="mitem" id="mTile">⏱ זמנים באריח ובחלון הקופץ…</button>' : ''}
  ${S.cal ? '<button class="mitem" id="mEv">📌 אירועים וימי הולדת…</button><button class="mitem" id="mSet">⚙ הגדרות (דף פתיחה, זמנים, גוגל)…</button>' : ''}
  <button class="mitem" data-import>ייבוא נתונים ממחשב…</button>
  ${cals.length > 1 ? '<button class="mitem" id="mCals">החלף לוח…</button>' : ''}
  ${S.cal ? '<button class="mitem danger" id="mDel">מחק את הלוח הנוכחי</button>' : ''}
  <button class="mitem" id="mClose">סגור</button>`;
  $('#sheet').hidden = false;
  $('#mClose').onclick = closeSheet;
  if ($('#mRem')) $('#mRem').onclick = openReminders;
  if ($('#mTile')) $('#mTile').onclick = () => { closeSheet(); S.setBack = S.tab === 'vSettings' ? S.setBack : S.tab; setTab('vSettings'); setTimeout(() => { const t = $('#tiAll'); if (t) t.scrollIntoView({ block: 'center' }); }, 80); };
  if ($('#mEv')) $('#mEv').onclick = () => Ev.openList();
  if ($('#mSet')) $('#mSet').onclick = () => { closeSheet(); S.setBack = S.tab === 'vSettings' ? S.setBack : S.tab; setTab('vSettings'); };
  if ($('#mCals')) $('#mCals').onclick = () => {
    body.innerHTML = '<h3>בחר לוח</h3>' + cals.map(c => `<button class="mitem" data-c="${esc(c.id)}">${esc(c.name)} <small>(${esc(c.created || '')})</small></button>`).join('');
    body.onclick = async e => { const b = e.target.closest('[data-c]'); if (!b) return; closeSheet(); body.onclick = null; await openCal(b.dataset.c); showShell(); const p = todayPos(); goto(p[0], p[1], startTab()); planReminders(); syncTile(); };
  };
  if ($('#mDel')) $('#mDel').onclick = () => {                  // אישור בתוך הדף (ב-WebView אין confirm)
    body.innerHTML = `<h3>למחוק את "${esc(S.cal.name)}"?</h3><p>הלוח יימחק מהפלאפון בלבד. אפשר לייבא אותו שוב מהקובץ.</p>
      <div class="gact"><button class="btn" id="dNo">ביטול</button><button class="btn go" id="dYes" style="background:#d33;border-color:#d33;color:#fff">מחק</button></div>`;
    $('#dNo').onclick = closeSheet; $('#dYes').onclick = doDelete;
  };
  async function doDelete() {
    await DB.remove(S.cal.id); closeSheet(); S.cal = null;
    const rest = await DB.list(); if (rest.length) { await openCal(rest[0].id); showShell(); const p = todayPos(); goto(p[0], p[1], startTab()); } else showShell();
  }
}

/* ===== ייבוא ===== */
document.addEventListener('click', e => { if (e.target.closest('[data-import]')) { closeSheet(); $('#file').value = ''; $('#file').click(); } });
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { await importPack(f); } catch (err) { console.error(err); toast('הייבוא נכשל: ' + (err.message || err), 6000); }
});
async function importPack(file) {
  toast('קורא את הקובץ…', 0);
  const zip = await JSZip.loadAsync(file);
  const mf = zip.file('manifest.json'), dt = zip.file('data.json');
  if (!mf || !dt) throw new Error('זה לא קובץ לוח תקין (חסר manifest)');
  const m = JSON.parse(await mf.async('string'));
  if (m.format !== 1) throw new Error('גרסת קובץ לא נתמכת — עדכן את האפליקציה');
  const data = JSON.parse(await dt.async('string'));
  const wf = zip.file('words.json'); const words = wf ? JSON.parse(await wf.async('string')) : {};
  const pages = {}; const names = Object.keys(zip.files).filter(n => /^pages\/\d+\.webp$/.test(n));
  let i = 0;
  for (const n of names) {
    const buf = await zip.file(n).async('arraybuffer');
    pages[n.match(/(\d+)/)[1]] = new Blob([buf], { type: 'image/webp' });
    toast(`קורא עמודים… ${++i}/${names.length}`, 0);
  }
  const pn = data.personal_notes || {}; delete data.personal_notes;
  for (const [k, v] of Object.entries(pn)) if (v && !S.notes[k]) { S.notes[k] = v; await DB.noteSet(k, v); }   // לא דורסים הערות שנכתבו בפלאפון
  Ev.queueSync();
  const id = `${m.name}|${m.hebrew_year}`;
  const cal = { id, name: m.name, hebrew_year: m.hebrew_year, created: m.created, weeks: m.weeks, page_sizes: m.page_sizes, geo: m.geo || {}, in_israel: m.in_israel == null ? 1 : m.in_israel, data, words };
  await DB.save(cal, pages, (a, b) => toast(`שומר… ${a}/${b}`, 0));
  await openCal(id); showShell(); planReminders(); syncTile();
  const p = todayPos(); goto(p[0], p[1], startTab());
  toast(`הלוח "${m.name}" יובא בהצלחה`, 3500);
}


/* ===== אריח הגדרות מהירות: נתונים לצד אנדרואיד ===== */
const DEFAULT_ITEMS = ['הנץ החמה הנראה', 'סוף זמן ק"ש (מג"א)', 'סוף זמן ק"ש (גר"א)', 'סוף זמן תפילה (גר"א)', 'חצות יום ולילה', 'מנחה גדולה', 'הדלקת נרות', 'שקיעת החמה', 'צאת הכוכבים'];
let tileTimer = null;
function syncTile() {
  clearTimeout(tileTimer);
  tileTimer = setTimeout(() => {
    if (!S.cal || !(window.Android && window.Android.setTileData)) return;
    try {
      const c = S.cal, days = {};
      c.weeks.forEach((w, wi) => {
        for (let di = 0; di < 7; di++) {
          const d = addDays(weekStart(w), di), row = c.dayMap[wi + ':' + di], mins = dayMinutes(row), nx = addDays(d, 1);
          const t = []; for (const l of SEQ) if (mins[l] != null) t.push([l, mins[l]]);
          days[iso(d)] = { h: Heb.fmt(d.getFullYear(), d.getMonth() + 1, d.getDate()).text, hn: Heb.fmt(nx.getFullYear(), nx.getMonth() + 1, nx.getDate()).text,
            w: DAY_NAMES[di].replace(' קודש', ''), g: `${d.getDate()} ${GREG[d.getMonth() + 1]} ${d.getFullYear()}`, t };
        }
      });
      const dark = themeName() === 'dark', p = dark ? DARK : LIGHT, ac = ACCENTS[accentName()][dark ? 1 : 0];
      window.Android.setTileData(JSON.stringify(days));
      window.Android.setTileConfig(JSON.stringify({ name: c.name, items: S.tileItems, keep: !!S.opts.tileKeep, dark, text: p.text, soft: p.soft, muted: p.muted, border: p.border, bs: p.bs,
        bg: p.bar, surface: p.surface, glassS: p.glassS, accent: ac[0], accentH: ac[1], accentSoft: ac[2] }));
    } catch (e) { console.error(e); }
  }, 300);
}
function openTileItems() {
  const body = $('#sheetBody'); body.onclick = null;
  const draw = () => {
    body.innerHTML = `<h3>⏱ זמנים באריח ובחלון הקופץ</h3>
      <p class="hint">האריח בהגדרות המהירות מציג את הזמן הבא מבין הזמנים שסימנת כאן, והחלון הקופץ מציג את כולם.</p>
      ${SEQ.map((l, i) => `<div class="optrow"><div>${esc(l)}</div><label class="sw"><input type="checkbox" data-i="${i}" ${S.tileItems.includes(l) ? 'checked' : ''}><span></span></label></div>`).join('')}
      <div class="gact" style="margin-top:12px"><button class="btn" id="tDef">ברירת מחדל</button><button class="btn primary go" id="tClose">סגור</button></div>`;
    body.querySelectorAll('input[data-i]').forEach(cb => cb.onchange = () => {
      const l = SEQ[+cb.dataset.i]; S.tileItems = SEQ.filter(x => x === l ? cb.checked : S.tileItems.includes(x));
      DB.kvSet('tileitems', S.tileItems); syncTile();
    });
    $('#tDef').onclick = () => { S.tileItems = DEFAULT_ITEMS.slice(); DB.kvSet('tileitems', S.tileItems); syncTile(); draw(); };
    $('#tClose').onclick = closeSheet;
  };
  $('#sheet').hidden = false; draw();
}

/* ===== תזכורות ===== */
const SEQ = ['עמוד השחר א׳', 'עמוד השחר ב׳', 'זמן ציצית ותפילין', 'הנץ החמה (מישורי)', 'הנץ החמה הנראה', 'סוף זמן ק"ש (מג"א)', 'סוף זמן ק"ש (מג"א לחומרא)',
  'סוף זמן ק"ש (מג"א 72)', 'סוף זמן ק"ש (גר"א)', 'סוף זמן תפילה (גר"א)', 'סוף זמן תפילה (מג"א)', 'חצות יום ולילה', 'מנחה גדולה', 'סוף זמן מוסף',
  'מנחה קטנה', 'פלג המנחה', 'הדלקת נרות', 'שקיעת החמה', 'צאת הכוכבים', 'צאת הכוכבים (חזו"א)', 'צאת ר"ת (שוות)', 'צאת ר"ת (מעלות)', 'צאת שבת', 'צאת שבת (חזו"א)'];
const PM_FROM = SEQ.indexOf('מנחה קטנה');
const hasNative = () => typeof window.Android !== 'undefined' && window.Android && typeof window.Android.setReminders === 'function';
const hhmm = m => `${Math.floor(m / 60) % 24}:${pad(m % 60)}`;
function dayMinutes(row) {                      // {תווית: דקות מחצות} — אותה לוגיקה כמו quick_data.to_day_minutes בתוכנה
  const out = {}; let times = [];
  try { times = row && row[2] ? JSON.parse(row[2]) : []; } catch (e) {}
  for (const [l, v] of times) {
    const i = SEQ.indexOf(l); if (i < 0) continue;
    const mm = String(v).match(/^(\d{1,2}):(\d{2})/); if (!mm) continue;
    let m = +mm[1] * 60 + +mm[2]; if (i >= PM_FROM && m < 600) m += 720;
    out[l] = m;
  }
  return out;
}
function saveRems() { return DB.kvSet('reminders', S.rems).then(planReminders); }
function saveOpts() { return DB.kvSet('remopts', S.opts).then(planReminders); }
const MODES = { both: ['🔔', 'צליל ורטט'], sound: ['🔊', 'צליל בלבד'], vibrate: ['📳', 'רטט בלבד'], silent: ['🔕', 'שקטה (בלי צליל ורטט)'] };

/* שבת ויום טוב (בישראל: יום אחד; בחו"ל: שני ימים) */
function isHoly(d) {
  if (d.getDay() === 6) return true;
  const h = Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate()), il = !S.cal || S.cal.in_israel !== 0, x = h.d;
  switch (h.m) {
    case 7: return x === 1 || x === 2 || x === 10 || x === 15 || x === 22 || (!il && (x === 16 || x === 23));   // ר"ה, יו"כ, סוכות, שמיני עצרת
    case 1: return x === 15 || x === 21 || (!il && (x === 16 || x === 22));                                       // פסח
    case 3: return x === 6 || (!il && x === 7);                                                                    // שבועות
    default: return false;
  }
}
function planReminders() {
  const c = S.cal; if (!c) return [];
  const now = Date.now(), list = [], today = new Date(); today.setHours(0, 0, 0, 0);
  const todayIso = iso(today); let changed = false;
  for (const r of S.rems) if (r.once && r.on && r.once < todayIso) { r.on = false; changed = true; }
  if (changed) DB.kvSet('reminders', S.rems);
  const active = S.rems.filter(r => r.on); let skipped = 0;
  const minsCache = {};
  const minsOf = d => {
    const k = iso(d); if (minsCache[k]) return minsCache[k];
    const pos = posOfDate(k); return (minsCache[k] = pos ? dayMinutes(c.dayMap[pos[0] + ':' + pos[1]]) : {});
  };
  // האם רגע מסוים נופל בשבת/יום טוב: מהדלקת הנרות בערב ועד צאת הכוכבים/השבת
  const inHoly = at => {
    const D = new Date(at); D.setHours(0, 0, 0, 0); const m = new Date(at).getHours() * 60 + new Date(at).getMinutes();
    const mm = minsOf(D), next = addDays(D, 1);
    if (isHoly(D)) {
      const end = mm['צאת שבת'] != null && D.getDay() === 6 ? mm['צאת שבת'] : (mm['צאת הכוכבים'] != null ? mm['צאת הכוכבים'] : mm['צאת שבת']);
      return !(!isHoly(next) && end != null && m >= end);
    }
    if (isHoly(next)) {
      const start = mm['הדלקת נרות'] != null ? mm['הדלקת נרות'] : (mm['שקיעת החמה'] != null ? mm['שקיעת החמה'] - 18 : null);
      return start != null && m >= start;
    }
    return false;
  };
  // סוף השבת/החג שבו נופל רגע מסוים: צאת השבת/הכוכבים של היום הקדוש האחרון ברצף
  const holyEnd = at => {
    let D = new Date(at); D.setHours(0, 0, 0, 0);
    if (!isHoly(D)) D = addDays(D, 1);                           // ערב שבת/חג אחרי הדלקת נרות
    while (isHoly(addDays(D, 1))) D = addDays(D, 1);
    const mm = minsOf(D);
    let end = D.getDay() === 6 && mm['צאת שבת'] != null ? mm['צאת שבת'] : (mm['צאת הכוכבים'] != null ? mm['צאת הכוכבים'] : mm['צאת שבת']);
    if (end == null) end = mm['שקיעת החמה'] != null ? mm['שקיעת החמה'] + 40 : 20 * 60;
    return new Date(D.getFullYear(), D.getMonth(), D.getDate(), 0, end).getTime();
  };
  if (active.length) for (let off = 0; off < 366; off++) {
    const d = addDays(today, off), dk = iso(d), mins = minsOf(d);
    for (const r of active) {
      if (r.once && r.once !== dk) continue;
      const t = mins[r.label]; if (t == null) continue;
      const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, t - (r.before || 0)).getTime();
      if (at <= now) continue;
      if (S.opts.skipHoly && inHoly(at)) { skipped++; continue; }
      list.push({ at, m: r.mode || 'both', t: (MODES[r.mode || 'both'][0]) + ' ' + r.label, x: ((r.before ? `בעוד ${r.before} דקות · ` : 'עכשיו · ') + hhmm(t)) + (r.note ? '\n' + r.note : '') });
    }
  }
  // התראות לאירועים ולימי הולדת (לכל אירוע: ברירת מחדל מההגדרות, בלי, או כמה זמן לפני)
  const evDef = Ev.alertDefault(), allDay = /^\d{1,2}:\d{2}$/.test(S.opts.evAllDay || '') ? S.opts.evAllDay : '09:00';
  const horizon = now + 366 * 864e5;
  for (const ev of S.events) {
    const c = Ev.CATS[ev.cat]; if (!c) continue;
    const off = ev.alert == null ? evDef : ev.alert; if (off < 0) continue;
    for (const o of c.occ(ev)) {
      const [hh, mi] = (o.tm || allDay).split(':').map(Number), D = parseIso(o.d);
      let at = new Date(D.getFullYear(), D.getMonth(), D.getDate(), hh, mi).getTime() - off * 60000, moved = false;
      if (at > horizon) continue;
      // התראה שנופלת בשבת/חג: נדחית לזמן שנבחר אחרי צאת השבת/החג (או לא נשלחת)
      if (S.opts.skipHoly && inHoly(at)) {
        const after = S.opts.holyAfter == null ? 120 : S.opts.holyAfter;
        if (after < 0) { if (at > now) skipped++; continue; }
        at = holyEnd(at) + after * 60000; moved = true;
      }
      if (at <= now) continue;
      const when = (moved ? 'נדחה מהשבת/החג · ' : '') + (off === 0 ? (o.tm ? 'עכשיו · ' + o.tm : 'היום') : Ev.alertLabel(off).replace(' לפני', '') + ' לפני' + (o.tm ? ' · ' + o.tm : ''));
      list.push({ at, m: 'both', t: (c.icon || '📌') + ' ' + String(o.t).replace(/^🎂 /, ''), x: when + (o.x ? '\n' + String(o.x).split('\n')[0] : '') });
    }
  }
  // הרחבות (למשל תזכורות חוב של אמרגנים בגרסת החתונות): כל אחת מחזירה [{at, t, x}]
  for (const f of (window.REMINDER_EXTRA || [])) {
    let extra = []; try { extra = f(now) || []; } catch (e) { console.error(e); }
    for (const it of extra) {
      let at = it.at, moved = false;
      if (!at || at > horizon) continue;
      if (S.opts.skipHoly && inHoly(at)) {
        const after = S.opts.holyAfter == null ? 120 : S.opts.holyAfter;
        if (after < 0) continue;
        at = holyEnd(at) + after * 60000; moved = true;
      }
      if (at <= now) continue;
      list.push({ at, m: 'both', t: it.t, x: (moved ? 'נדחה מהשבת/החג · ' : '') + (it.x || '') });
    }
  }
  list.sort((a, b) => a.at - b.at);
  const out = list.slice(0, 800);              // אנדרואיד מתזמן רק את הקרובות ומשלים אוטומטית
  if (hasNative()) { try { window.Android.setReminders(JSON.stringify(out)); } catch (e) { console.error(e); } }
  S.planned = out.length; S.skipped = skipped;
  return out;
}
function openReminders() {
  const body = $('#sheetBody'), native = hasNative();
  body.onclick = null;
  const toneNative = native && typeof window.Android.getTone === 'function';
  let tone = {}; const readTone = () => { try { tone = JSON.parse(window.Android.getTone()) || {}; } catch (e) { tone = {}; } };
  if (toneNative) readTone();
  window.__tone = t => { tone = t || tone; if (!$('#sheet').hidden && $('#rClose')) draw(); toast('צליל התזכורות: ' + (tone.name || '')); };
  const draw = () => {
    const rows = S.rems.map((r, i) => {
      const when = r.once ? 'חד פעמית ' + r.once.split('-').reverse().join('/').slice(0, 5) : 'קבועה — בכל יום';
      const md = MODES[r.mode || 'both'];
      return `<div class="rem"><label class="sw"><input type="checkbox" data-t="${i}" ${r.on ? 'checked' : ''}><span></span></label>
        <div class="rt"><b>${esc(r.label)}</b> — ${r.before ? r.before + ' דקות לפני' : 'בזמן'}<small>${md[0]} ${md[1]} · ${when}${r.note ? ' · ' + esc(r.note) : ''}</small></div>
        <button class="dl" data-x="${i}" aria-label="מחק">✕</button></div>`;
    }).join('') || '<div class="muted">אין תזכורות עדיין</div>';
    body.innerHTML = `<h3>🔔 תזכורות</h3>
      <p class="hint">${native ? 'ההתראה תופיע בפלאפון לפני הזמן שבחרת, גם כשהאפליקציה סגורה.' : 'התראות בפועל פועלות רק באפליקציית האנדרואיד (כאן אפשר רק לנהל את הרשימה).'}</p>
      <div class="optrow"><div>בלי התראות בשבת וביום טוב<small>ההתראות נעצרות מהדלקת הנרות ועד צאת הכוכבים/השבת</small></div>
        <label class="sw"><input type="checkbox" id="oHoly" ${S.opts.skipHoly ? 'checked' : ''}><span></span></label></div>
      ${toneNative ? `<div class="optrow"><div>צליל התזכורות<small id="tName">${esc(tone.name || '')}</small></div>
        <button class="btn sm" id="tPick">צלילי הטלפון</button><button class="btn sm" id="tFile">קובץ</button>${tone.custom ? '<button class="btn sm icon" id="tReset" aria-label="חזרה לצליל הרגיל">↺</button>' : ''}</div>
      <div class="optrow"><div>לצלצל גם כשהטלפון על שקט או רטט<small>הצליל לא מושפע מהפרופיל של הטלפון — מתנגן כמו שעון מעורר, בעוצמת השעון המעורר</small></div>
        <label class="sw"><input type="checkbox" id="tIgn" ${tone.ignore ? 'checked' : ''}><span></span></label></div>` : ''}
      <div id="remList">${rows}</div>
      <h4 class="fh">תזכורת חדשה</h4>
      <div class="gsel"><label>זמן</label><select id="rLab">${SEQ.map(l => `<option ${l === 'שקיעת החמה' ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="gsel"><label>לפני</label><input id="rBef" type="number" min="0" max="240" value="15"><span style="color:var(--muted);font-size:13px">דקות</span></div>
      <div class="gsel"><label>התראה</label><select id="rMode">${Object.entries(MODES).map(([k, v]) => `<option value="${k}" ${k === (S.opts.lastMode || 'both') ? 'selected' : ''}>${v[0]} ${v[1]}</option>`).join('')}</select></div>
      <div class="gsel"><label>מתי</label><select id="rKind"><option value="d">קבועה — בכל יום</option><option value="o">חד פעמית — בתאריך</option></select></div>
      <div class="gsel" id="rDateRow" hidden><label>תאריך</label><input id="rDate" type="date" value="${iso(new Date())}"></div>
      <div class="gsel"><label>הערה</label><input id="rNote" type="text" placeholder="לא חובה"></div>
      <div class="gact"><button class="btn" id="rClose">סגור</button>${native ? '<button class="btn" id="rTest">בדיקה</button>' : ''}<button class="btn primary go" id="rAdd">הוסף</button></div>
      <div class="ginfo" id="rInfo"></div>`;
    $('#rKind').onchange = e => { $('#rDateRow').hidden = e.target.value !== 'o'; };
    $('#rClose').onclick = closeSheet;
    $('#oHoly').onchange = async e => { S.opts.skipHoly = e.target.checked; await saveOpts(); info(); };
    if ($('#tPick')) $('#tPick').onclick = () => window.Android.pickTone();
    if ($('#tFile')) $('#tFile').onclick = () => window.Android.pickToneFile();
    if ($('#tReset')) $('#tReset').onclick = () => { try { tone = JSON.parse(window.Android.resetTone()); } catch (e) {} draw(); toast('חזרה לצליל ההתראות של הטלפון'); };
    if ($('#tIgn')) $('#tIgn').onchange = e => { window.Android.setIgnoreProfile(e.target.checked); tone.ignore = e.target.checked; };
    $('#rAdd').onclick = async () => {
      const r = { label: $('#rLab').value, before: Math.max(0, Math.min(240, +$('#rBef').value || 0)), note: $('#rNote').value.trim(), on: true, mode: $('#rMode').value };
      if ($('#rKind').value === 'o') { if (!$('#rDate').value) return; r.once = $('#rDate').value; }
      S.rems.push(r); S.opts.lastMode = r.mode; DB.kvSet('remopts', S.opts);
      if (native && window.Android.requestPermission) window.Android.requestPermission();
      await saveRems(); draw();
    };
    if ($('#rTest')) $('#rTest').onclick = () => {
      if (window.Android.requestPermission) window.Android.requestPermission();
      const m = $('#rMode').value; window.Android.test(MODES[m][0] + ' ' + $('#rLab').value, 'זו תזכורת לדוגמה', m);
    };
    body.querySelectorAll('input[data-t]').forEach(cb => cb.onchange = async () => { S.rems[+cb.dataset.t].on = cb.checked; await saveRems(); info(); });
    body.querySelectorAll('button[data-x]').forEach(b => b.onclick = async () => { S.rems.splice(+b.dataset.x, 1); await saveRems(); draw(); });
    info();
  };
  const info = () => {
    const e = $('#rInfo'); if (!e) return;
    e.textContent = S.rems.some(r => r.on) ? `מתוכננות ${S.planned || 0} התראות לשנה הקרובה — מתחדשות אוטומטית, בלי לפתוח את האפליקציה` + (S.skipped ? ` (${S.skipped} דולגו כי הן בשבת/חג)` : '') : '';
  };
  $('#sheet').hidden = false; planReminders(); draw();
}

/* ===== אירועים ===== */
// הכפתור בצד = הגדרות (כל השאר בתוך דף ההגדרות); בלי לוח — ייבוא
$('#btnMenu').onclick = () => {
  if (!S.cal) { openMenu(); return; }
  closeSearch(true);
  if (S.tab === 'vSettings') leaveTab(S.setBack || startTab());
  else { S.setBack = S.tab === 'vSearch' ? (S.prevTab || startTab()) : S.tab; setTab('vSettings'); }
};
$('#btnAccent').onclick = openAccent;
$('#btnTheme').onclick = () => { lsSet('theme2', themeName() === 'dark' ? 'light' : 'dark'); applyTheme(); };
$('#btnSearch').onclick = () => { if ($('#searchRow').hidden) openSearch(); else closeSearch(); };
$('#btnGoto').onclick = openGoto;
$('#btnToday').onclick = () => {
  const p = todayPos(); S.hl = null; closeSearch();
  if (S.tab === 'vMonth') { const t = new Date(); t.setHours(0, 0, 0, 0); setMonthTo(t); S.week = p[0]; S.day = p[1]; renderMonth(); return; }
  goto(p[0], p[1]);
};
if ($('#btnSet')) $('#btnSet').onclick = () => { closeSearch(true); if (S.tab === 'vSettings') leaveTab(S.setBack || startTab()); else { S.setBack = S.tab === 'vSearch' ? (S.prevTab || startTab()) : S.tab; setTab('vSettings'); } };
$('#btnPrev').onclick = () => { closeSearch(true); if (S.tab === 'vSearch') setTab(S.prevTab || 'vDay', true); goto(S.week - 1, null); };
$('#btnNext').onclick = () => { closeSearch(true); if (S.tab === 'vSearch') setTab(S.prevTab || 'vDay', true); goto(S.week + 1, null); };
$('#weekSel').onchange = e => { S.hl = null; if (S.tab === 'vSearch') setTab(S.prevTab || 'vDay', true); goto(+e.target.value, null); };
for (const id of ['#dayChips', '#pagesDays']) $(id).addEventListener('click', e => { const b = e.target.closest('button[data-d]'); if (b) selectDay(+b.dataset.d); });
$$('#tabs button').forEach(b => b.onclick = () => { if (S.tab === 'vSearch') closeSearch(); S.hl = b.dataset.tab === 'vPages' ? S.hl : null; leaveTab(b.dataset.tab); });
$('#zIn').onclick = () => setZoom(S.zoom * 1.25);
$('#zOut').onclick = () => setZoom(S.zoom / 1.25);
$('#zFit').onclick = () => { S.zoom = 1; applyZoom(); };
$('#zMode').onclick = () => { S.spread = !isSpread(); S.zoom = 1; renderPages(); };
window.addEventListener('resize', () => { if (S.tab === 'vPages') applyZoom(); });
(function swipe() {                                    // החלקה אופקית ביום = יום קודם/הבא
  let x0 = null, y0 = 0;
  const el = $('#vDay');
  el.addEventListener('touchstart', e => { if (e.target.closest('textarea')) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 90 && Math.abs(dx) > 2 * Math.abs(dy)) { const nd = S.day + (dx > 0 ? -1 : 1); if (nd >= 0 && nd <= 6) selectDay(nd); }
  }, { passive: true });
})();
window.__back = () => {                                 // כפתור "חזור" של אנדרואיד
  if (!$('#sheet').hidden) { closeSheet(); return true; }
  if (!$('#searchRow').hidden) { closeSearch(); return true; }
  if (S.cal && S.tab === 'vSettings') { if (S.setPage) { S.setPage = null; renderSettings(); $('#vSettings').scrollTop = 0; return true; } leaveTab(S.setBack || startTab()); return true; }
  if (S.cal && S.tab !== startTab()) { leaveTab(startTab()); return true; }
  return false;
};

/* ===== מעבר בין דפים (שומר על אותו תאריך בחודש וביום) ===== */
const TABS = { vMonth: 'חודש', vDay: 'יום', vPages: 'הלוח המקורי' };
const startTab = () => TABS[lsGet('startTab', '')] ? lsGet('startTab', '') : 'vMonth';
function leaveTab(t) {
  if (!S.cal) return;
  if (S.tab === 'vMonth' && t !== 'vMonth' && S.monSel) {        // מהחודש ליום/שבוע: היום שנבחר בחודש
    const p = posOfDate(S.monSel); if (p) { S.week = p[0]; S.day = p[1]; $('#weekSel').value = S.week; }
  }
  if (t === 'vMonth' && S.tab !== 'vMonth') { S.mon = null; S.monSel = null; }   // לחודש: לפי היום הנוכחי
  setTab(t);
}

/* ===== באנרים: חגים, אירועים והערות — כל קטגוריה בצבע ===== */
const NOTE_COLOR = '#43A047';
function monCats() {                                             // מה מוצג בלוח החודשי (הגדרות)
  let o = {}; try { o = JSON.parse(lsGet('monCats', '{}')) || {}; } catch (e) {}
  return k => o[k] !== false;
}
function bannerKinds() {                                         // [מפתח, שם, צבע] — לכל הקטגוריות
  const out = Object.entries(Hol.KINDS).map(([k, v]) => [k, v.label, v.color]);
  for (const [k, c] of Object.entries(Ev.CATS)) out.push([k, c.plural, c.color || '#546E7A']);
  out.push(['note', 'הערות אישיות', NOTE_COLOR]);
  return out;
}
function dayBanners(dk, filter) {
  const show = filter || (() => true), d = parseIso(dk), il = !S.cal || S.cal.in_israel !== 0, out = [];
  for (const h of Hol.of(d, il)) if (show(h.k)) out.push({ t: h.t, s: h.s, color: Hol.KINDS[h.k].color, k: h.k });
  for (const o of Ev.on(dk)) if (show(o.ev.cat)) out.push({ t: o.title, s: (o.c.short ? o.c.short(o.ev) : o.title), color: o.c.color || '#546E7A', k: o.ev.cat, ev: o.ev, sub: o.sub, icon: o.c.icon });
  if (S.notes[dk] && show('note')) out.push({ t: String(S.notes[dk]).split('\n')[0], color: NOTE_COLOR, k: 'note', full: S.notes[dk] });
  return out;
}

/* ===== לוח חודשי עברי ===== */
const hebOfDate = d => Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate());
const dateOfHebRd = rd => { const [y, m, d] = Heb.dateOfRd(rd); return new Date(y, m - 1, d); };
function setMonthTo(d) { const h = hebOfDate(d); S.mon = { y: h.y, m: h.m }; S.monSel = iso(d); }
function shiftMonth(n) {
  let { y, m } = S.mon, ord = Heb.order(y), i = ord.indexOf(m) + n;
  if (i < 0) { y--; ord = Heb.order(y); i = ord.length - 1; } else if (i >= ord.length) { y++; ord = Heb.order(y); i = 0; }
  S.mon = { y, m: ord[i] };
  const first = dateOfHebRd(Heb.toRd(y, ord[i], 1)), today = new Date(); today.setHours(0, 0, 0, 0);
  const th = hebOfDate(today);
  S.monSel = iso(th.y === y && th.m === ord[i] ? today : first);
  renderMonth();
}
function renderMonth() {
  if (!S.cal) return;
  if (!S.mon) setMonthTo(dayDate(S.cal.weeks[S.week], S.day));
  const { y, m } = S.mon, rd = Heb.toRd(y, m, 1), len = Heb.monthLen(y, m);
  const first = dateOfHebRd(rd), last = dateOfHebRd(rd + len - 1), show = monCats();
  const today = iso(new Date());
  const gr = first.getMonth() === last.getMonth() ? `${GREG[first.getMonth() + 1]} ${first.getFullYear()}`
    : `${GREG[first.getMonth() + 1]}${first.getFullYear() !== last.getFullYear() ? ' ' + first.getFullYear() : ''} – ${GREG[last.getMonth() + 1]} ${last.getFullYear()}`;
  $('#mTitle').innerHTML = `<span>${esc(Heb.monthName(y, m))} ${esc(Heb.gematria(y % 1000))}</span><small>${esc(gr)}</small>`;
  // גובה כל יום מחושב כך שכל החודש ייכנס במסך בלי גלילה
  const rows = Math.ceil((first.getDay() + len) / 7), grid = $('#mGrid');
  const avail = grid.getBoundingClientRect().height || ($('#vMonth').clientHeight - 60);
  const cellH = Math.max(40, Math.floor((avail - 18 - rows) / rows));
  grid.style.setProperty('--mcellH', cellH + 'px');
  const maxB = Math.max(1, Math.min(4, Math.floor((cellH - 20) / 14)));
  let h = DAY_LET.map((n, i) => `<div class="dn">${i === 6 ? 'שבת' : n}</div>`).join('') + '<div></div>'.repeat(first.getDay());
  for (let i = 0; i < len; i++) {
    const d = addDays(first, i), dk = iso(d), gd = d.getDate(), bs = dayBanners(dk, show);
    const cls = ['mcell', d.getDay() === 6 ? 'sat' : '', dk === today ? 'today' : '', dk === S.monSel ? 'sel' : ''].join(' ');
    h += `<button class="${cls}" data-k="${dk}"><div class="mh"><b>${Heb.gematria(i + 1, false)}</b><small>${(i === 0 || gd === 1) ? gd + '/' + (d.getMonth() + 1) : gd}</small></div>` +
      bs.slice(0, maxB).map(b => `<span class="mb" style="background:${b.color}">${esc(b.s || b.t)}</span>`).join('') +
      (bs.length > maxB ? `<span class="mmore">+${bs.length - maxB}</span>` : '') + '</button>';
  }
  h += '<div></div>'.repeat((7 - (first.getDay() + len) % 7) % 7);   // משלים את השורה האחרונה
  $('#mGrid').innerHTML = h;
  if ($('#mLegend')) $('#mLegend').innerHTML = bannerKinds().filter(([k]) => show(k)).map(([, n, c]) => `<span><i class="dot" style="background:${c}"></i>${esc(n)}</span>`).join('');
  renderMonthDay();
}
function renderMonthDay() {
  const box = $('#mDay'), dk = S.monSel; if (!box) return; if (!dk) { box.innerHTML = ''; return; }
  const d = parseIso(dk), hf = Heb.fmt(d.getFullYear(), d.getMonth() + 1, d.getDate()), pos = posOfDate(dk);
  const bs = dayBanners(dk);
  box.innerHTML = `<h4>יום ${DAY_NAMES[d.getDay()]} · ${esc(hf.text)}</h4><div class="sub">${d.getDate()} ${GREG[d.getMonth() + 1]} ${d.getFullYear()}</div>
    ${bs.map((b, i) => b.ev ? `<button class="brow" data-ev="${esc(b.ev.id)}"><i class="dot" style="background:${b.color}"></i><span>${b.icon || ''} ${esc(b.t)}${b.sub ? ` <small style="color:var(--muted)">· ${esc(b.sub)}</small>` : ''}</span></button>`
      : `<div class="brow"><i class="dot" style="background:${b.color}"></i><span>${esc(b.full || b.t)}</span></div>`).join('') || '<div class="muted">אין חגים או אירועים ביום זה</div>'}
    <div class="gact">${pos ? '<button class="btn primary go" id="mOpen">פתח את היום</button>' : ''}<button class="btn" id="mAdd">➕ הוסף אירוע</button></div>`;
  box.onclick = e => { const b = e.target.closest('[data-ev]'); if (b) Ev.openEdit(S.events.find(x => x.id === b.dataset.ev)); };
  if ($('#mOpen')) $('#mOpen').onclick = () => { S.week = pos[0]; S.day = pos[1]; $('#weekSel').value = S.week; setTab('vDay'); };
  $('#mAdd').onclick = () => Ev.openEdit(null, dk);
}
$('#mGrid').addEventListener('click', e => {
  const b = e.target.closest('.mcell'); if (!b) return;
  S.monSel = b.dataset.k;
  $$('#mGrid .mcell.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel');
  const p = posOfDate(S.monSel); if (p) { S.week = p[0]; S.day = p[1]; $('#weekSel').value = S.week; }
  renderMonthDay();
  openDaySheet(S.monSel);
});
// לחיצה על יום בלוח החודשי: חלון עם מה שיש ביום + הוספת אירוע לאותו יום
function openDaySheet(dk) {
  const d = parseIso(dk), hf = Heb.fmt(d.getFullYear(), d.getMonth() + 1, d.getDate()), pos = posOfDate(dk), bs = dayBanners(dk);
  const html = `<div class="dayhead"><h3>יום ${DAY_NAMES[d.getDay()]} · ${esc(hf.text)}</h3><div class="sub">${d.getDate()} ${GREG[d.getMonth() + 1]} ${d.getFullYear()}</div>
    ${bs.map(b => b.ev ? `<button class="brow" data-dev="${esc(b.ev.id)}"><i class="dot" style="background:${b.color}"></i><span>${b.icon || ''} ${esc(b.t)}${b.sub ? ` <small style="color:var(--muted)">· ${esc(b.sub)}</small>` : ''}</span></button>`
      : `<div class="brow"><i class="dot" style="background:${b.color}"></i><span>${esc(b.full || b.t)}</span></div>`).join('')}
    ${pos ? '<button class="btn" id="dOpen">פתח את היום וזמניו</button>' : ''}</div>`;
  Ev.openEdit(null, dk, { html, bind() {
    const body = $('#sheetBody');
    body.querySelectorAll('[data-dev]').forEach(b => b.onclick = () => Ev.openEdit(S.events.find(x => x.id === b.dataset.dev)));
    if ($('#dOpen')) $('#dOpen').onclick = () => { closeSheet(); S.week = pos[0]; S.day = pos[1]; $('#weekSel').value = S.week; setTab('vDay'); };
  } });
}
$('#tShowAll').onclick = () => { S.showAllTimes = !S.showAllTimes; renderDay(); };
$('#mPrev').onclick = () => shiftMonth(-1);
$('#mNext').onclick = () => shiftMonth(1);
(function swipeMonth() {                               // החלקה אופקית בחודש = חודש קודם/הבא
  let x0 = null, y0 = 0;
  const el = $('#vMonth');
  el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 90 && Math.abs(dx) > 2 * Math.abs(dy)) shiftMonth(dx > 0 ? -1 : 1);
  }, { passive: true });
})();
window.addEventListener('resize', () => { if (S.tab === 'vMonth') renderMonth(); });

/* ===== זמנים בדף היום: אילו מוצגים ובאיזה סדר ===== */
function allTimeLabels() {
  const c = S.cal; if (!c) return [];
  if (c._labels) return c._labels;
  const seen = [];
  for (const row of c.data.days) {
    let t = []; try { t = row && row[2] ? JSON.parse(row[2]) : []; } catch (e) {}
    for (const [l] of t) if (!seen.includes(l)) seen.push(l);
  }
  return (c._labels = seen);
}
function orderedLabels(labels) {
  const o = S.dayTimes.order, idx = l => { const i = o.indexOf(l); return i < 0 ? 1e4 : i; };
  return labels.map((l, i) => [l, i]).sort((a, b) => idx(a[0]) - idx(b[0]) || a[1] - b[1]).map(x => x[0]);
}
function applyTimesPref(times, all) {
  const hid = new Set(all ? [] : S.dayTimes.hidden), order = orderedLabels(times.map(t => t[0]));
  const by = {}; for (const t of times) by[t[0]] = t;
  return order.filter(l => !hid.has(l)).map(l => by[l]);
}
const saveDayTimes = () => DB.kvSet('daytimes', S.dayTimes);

/* ===== דף הגדרות ===== */
function tileLabels() {                                          // הזמנים שהאריח יודע להציג (מה שיש בלוח הזה), לפי סדר היום
  const have = new Set(allTimeLabels());
  const l = SEQ.filter(x => have.has(x));
  return l.length ? l : SEQ.slice();
}
/* דף ההגדרות בנוי כמו ההגדרות של אנדרואיד: רשימת קטגוריות, ולחיצה פותחת את הקטגוריה */
function settingsSections() {
  const show = monCats(), st = startTab();
  const keep = () => { const v = $('#vSettings').scrollTop; renderSettings(); $('#vSettings').scrollTop = v; };
  const secs = [];

  secs.push({ id: 'general', icon: '🏠', title: 'כללי', sub: 'דף הפתיחה: ' + TABS[st],
    html: () => `<div class="sec">דף הפתיחה</div>
      <div class="seg3" id="setStart">${Object.entries(TABS).map(([k, n]) => `<button data-t="${k}" class="${k === startTab() ? 'on' : ''}">${n}</button>`).join('')}</div>`,
    bind: () => { $('#setStart').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; lsSet('startTab', b.dataset.t); keep(); toast('דף הפתיחה: ' + TABS[b.dataset.t]); }; } });

  secs.push({ id: 'month', icon: '📅', title: 'לוח חודשי', sub: 'מה מוצג על הימים',
    html: () => bannerKinds().map(([k, n, c]) => `<div class="optrow"><div><i class="dot" style="background:${c}"></i>${esc(n)}</div><label class="sw"><input type="checkbox" data-mc="${k}" ${show(k) ? 'checked' : ''}><span></span></label></div>`).join(''),
    bind: () => $$('#setBody input[data-mc]').forEach(cb => cb.onchange = () => {
      let o = {}; try { o = JSON.parse(lsGet('monCats', '{}')) || {}; } catch (e) {}
      o[cb.dataset.mc] = cb.checked; lsSet('monCats', JSON.stringify(o));
    }) });

  const labels = orderedLabels(allTimeLabels()), hid = new Set(S.dayTimes.hidden);
  secs.push({ id: 'times', icon: '⏱', title: 'זמנים בדף היום', sub: `${labels.length - labels.filter(l => hid.has(l)).length} מתוך ${labels.length} מוצגים`,
    html: () => `<p class="hint">סמן אילו זמנים יוצגו, ושנה את הסדר בחצים. בדף היום יש כפתור "הצג את כל הזמנים" למקרה שצריך לראות גם את המוסתרים.</p>
      <div class="gact"><button class="btn" id="tAll">סמן את כל הזמנים</button><button class="btn" id="tOrig">סדר מקורי</button></div>
      <div class="tlist" id="tList">${labels.map((l, i) => `<div class="trow ${hid.has(l) ? 'off' : ''}">
        <label class="sw"><input type="checkbox" data-tl="${i}" ${hid.has(l) ? '' : 'checked'}><span></span></label>
        <span class="tl">${esc(l)}</span>
        <button class="mv" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="למעלה">▲</button><button class="mv" data-dn="${i}" ${i === labels.length - 1 ? 'disabled' : ''} aria-label="למטה">▼</button></div>`).join('') || '<div class="muted">אין זמנים בלוח זה</div>'}</div>`,
    bind: () => {
      $$('#setBody input[data-tl]').forEach(cb => cb.onchange = () => {
        const l = labels[+cb.dataset.tl], h = new Set(S.dayTimes.hidden);
        if (cb.checked) h.delete(l); else h.add(l);
        S.dayTimes.hidden = [...h]; saveDayTimes(); cb.closest('.trow').classList.toggle('off', !cb.checked);
      });
      $('#tList').onclick = e => {
        const up = e.target.closest('[data-up]'), dn = e.target.closest('[data-dn]'); if (!up && !dn) return;
        const i = +(up ? up.dataset.up : dn.dataset.dn), j = up ? i - 1 : i + 1, L = labels.slice();
        if (j < 0 || j >= L.length) return;
        [L[i], L[j]] = [L[j], L[i]]; S.dayTimes.order = L; saveDayTimes(); keep();
      };
      $('#tAll').onclick = () => { S.dayTimes.hidden = []; saveDayTimes(); keep(); toast('כל הזמנים יוצגו'); };
      $('#tOrig').onclick = () => { S.dayTimes.order = []; saveDayTimes(); keep(); toast('הסדר חזר לסדר שבלוח'); };
    } });

  const tls = tileLabels();
  secs.push({ id: 'tile', icon: '🔲', title: 'האריח בהגדרות המהירות', sub: S.tileItems.length ? S.tileItems.length + ' זמנים נבחרו' : 'לא נבחרו זמנים',
    html: () => `<p class="hint">לחיצה על האריח פותחת חלונית עם הזמן הקרוב מבין הזמנים שתסמן כאן, ושעון ספירה לאחור. למשל: אם סימנת רק הנץ ושקיעה — בשמונה בבוקר תוצג השקיעה.</p>
      ${window.Android && typeof window.Android.openAppSettings === 'function' ? `<button class="mitem" id="tiPerm">🔓 הרשאות האפליקציה (שיאומי)…</button>
      <p class="hint" style="margin:0">אם האריח לא נפתח אחרי שלא פתחת את האפליקציה זמן רב: אפשר שם "הצגת חלונות קופצים בזמן ריצה ברקע" ו"הפעלה אוטומטית", ובחיסכון בסוללה — "ללא הגבלות".</p>` : ''}
      <div class="optrow"><div>📌 שמור את האריח פעיל תמיד</div><label class="sw"><input type="checkbox" id="tiKeep" ${S.opts.tileKeep ? 'checked' : ''}><span></span></label></div>
      <p class="hint" style="margin:0">אם בבוקר האריח אפור ולא לחיץ עד שפותחים את האפליקציה — הפעל את זה. תופיע התראה שקטה קבועה עם הזמן הבא, והטלפון לא יסגור את האפליקציה ברקע.</p>
      <div class="gact"><button class="btn" id="tiAll">סמן הכל</button><button class="btn" id="tiNone">נקה הכל</button><button class="btn" id="tiDef">ברירת מחדל</button></div>
      ${tls.map((l, i) => `<div class="optrow"><div>${esc(l)}</div><label class="sw"><input type="checkbox" data-ti="${i}" ${S.tileItems.includes(l) ? 'checked' : ''}><span></span></label></div>`).join('')}`,
    bind: () => {
      const saveTile = () => { DB.kvSet('tileitems', S.tileItems); syncTile(); };
      $$('#setBody input[data-ti]').forEach(cb => cb.onchange = () => { const l = tls[+cb.dataset.ti]; S.tileItems = SEQ.filter(x => x === l ? cb.checked : S.tileItems.includes(x)); saveTile(); });
      if ($('#tiPerm')) $('#tiPerm').onclick = () => window.Android.openAppSettings();
      $('#tiKeep').onchange = e => {
        S.opts.tileKeep = e.target.checked; saveOpts(); syncTile();
        if (S.opts.tileKeep && window.Android && window.Android.requestPermission) window.Android.requestPermission();
        toast(S.opts.tileKeep ? 'האריח יישאר פעיל — תופיע התראה שקטה עם הזמן הבא' : 'בוטל');
      };
      $('#tiAll').onclick = () => { S.tileItems = tls.slice(); saveTile(); keep(); };
      $('#tiNone').onclick = () => { S.tileItems = []; saveTile(); keep(); };
      $('#tiDef').onclick = () => { S.tileItems = DEFAULT_ITEMS.slice(); saveTile(); keep(); };
    } });

  secs.push({ id: 'alerts', icon: '🔔', title: 'התראות וצליל', sub: 'אירועים: ' + Ev.alertLabel(Ev.alertDefault()),
    html: () => `<button class="mitem" id="setRem">🔔 תזכורות לזמני היום וצליל…</button>
      <div class="sec">התראות לאירועים וימי הולדת</div>
      <p class="hint">ברירת המחדל לכל אירוע חדש. בכל אירוע אפשר לבחור אחרת.</p>
      <div class="gsel"><label>כמה לפני</label><select id="setEvAlert">${Ev.alertOptions(Ev.alertDefault(), false)}</select></div>
      <div class="gsel"><label>שעה</label><input id="setEvAllDay" type="time" value="${esc(S.opts.evAllDay || '09:00')}"></div>
      <p class="hint" style="margin:0">שעת ההתראה לאירועים וימי הולדת שאין להם שעה.</p>
      <div class="gsel"><label>בשבת/חג</label><select id="setHolyAfter">${[[-1, 'לא לשלוח'], [0, 'מיד בצאת השבת/החג'], [30, 'חצי שעה אחרי הצאת'], [60, 'שעה אחרי הצאת'], [120, 'שעתיים אחרי הצאת'], [180, 'שלוש שעות אחרי הצאת']]
        .map(([m, n]) => `<option value="${m}" ${(S.opts.holyAfter == null ? 120 : S.opts.holyAfter) === m ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <p class="hint" style="margin:0">התראה שיוצאת בשבת או בחג (כשמופעל "בלי התראות בשבת וביום טוב") תגיע בזמן הזה.</p>`,
    bind: () => {
      $('#setRem').onclick = openReminders;
      $('#setEvAlert').onchange = e => { S.opts.evAlert = +e.target.value; saveOpts(); toast('ברירת מחדל: ' + Ev.alertLabel(S.opts.evAlert)); };
      $('#setHolyAfter').onchange = e => { S.opts.holyAfter = +e.target.value; saveOpts(); };
      $('#setEvAllDay').onchange = e => { if (/^\d{1,2}:\d{2}$/.test(e.target.value)) { S.opts.evAllDay = e.target.value; saveOpts(); } };
    } });

  secs.push(birthdaySection(keep));

  for (const x of (window.SETTINGS_EXTRA || [])) secs.push(Object.assign({ id: 'x' + secs.length, icon: '➕', title: 'עוד', sub: '' }, x));

  secs.push({ id: 'cats', icon: '🏷', title: 'קטגוריות אירועים', sub: Object.keys(Ev.CATS).length + ' קטגוריות',
    html: () => `<p class="hint">אפשר להוסיף קטגוריות משלך — עם שם, אייקון, צבע ושדות משלך.</p>
      ${Object.entries(Ev.CATS).map(([k, c]) => c.custom
        ? `<button class="catrow" data-cat="${esc(k)}"><i class="dot" style="background:${c.color}"></i>${c.icon} ${esc(c.label)}<small>${(c.def.fields || []).length} שדות${c.def.yearly ? ' · כל שנה' : ''} · עריכה ✎</small></button>`
        : `<div class="catrow"><i class="dot" style="background:${c.color || '#546E7A'}"></i>${c.icon} ${esc(c.label)}<small>מובנה</small></div>`).join('')}
      <button class="btn" id="catAdd">➕ קטגוריה חדשה</button>
      <button class="mitem" id="setEv">📌 כל האירועים…</button>`,
    bind: () => {
      $$('#setBody [data-cat]').forEach(b => b.onclick = () => Ev.openCatEditor(b.dataset.cat));
      $('#catAdd').onclick = () => Ev.openCatEditor(null);
      $('#setEv').onclick = () => Ev.openList();
    } });

  secs.push({ id: 'google', icon: '🔗', title: 'גוגל — יומן ואנשי קשר', sub: S.gsync.calId ? 'שיתוף ליומן פעיל' : 'לא מחובר',
    html: () => '<div id="setGoogle"></div>', bind: () => Ev.openSync($('#setGoogle')) });

  secs.push({ id: 'data', icon: '💾', title: 'לוחות ונתונים', sub: S.cal ? S.cal.name : '',
    html: () => `<button class="mitem" data-import>📥 ייבוא נתונים ממחשב…</button>
      <div id="setCals"></div>
      <button class="mitem danger" id="setDel">🗑 מחק את הלוח הנוכחי…</button>`,
    bind: () => {
      DB.list().then(cals => {
        const el = $('#setCals'); if (!el || cals.length < 2) return;
        el.innerHTML = cals.map(c => `<button class="mitem" data-swc="${esc(c.id)}">${c.id === S.cal.id ? '✓ ' : '↔ '}${esc(c.name)} <small>(${esc(c.created || '')})</small></button>`).join('');
        el.onclick = async e => { const b = e.target.closest('[data-swc]'); if (!b || b.dataset.swc === S.cal.id) return; await openCal(b.dataset.swc); showShell(); const p = todayPos(); goto(p[0], p[1], startTab()); planReminders(); syncTile(); };
      });
      $('#setDel').onclick = () => { openMenu().then(() => { const d = $('#mDel'); if (d) d.click(); }); };
    } });
  return secs;
}

function renderSettings() {
  const box = $('#setBody'), secs = settingsSections();
  const page = S.setPage && secs.find(x => x.id === S.setPage);
  if (!page) {
    S.setPage = null;
    box.innerHTML = `<h3>⚙ הגדרות</h3>
      <div class="setList">${secs.map(x => `<button class="setItem" data-sp="${esc(x.id)}"><i>${x.icon}</i><span><b>${esc(x.title)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span><em>‹</em></button>`).join('')}</div>
      <button class="btn" id="setBack" style="margin-top:10px">חזרה</button>`;
    box.querySelector('.setList').onclick = e => { const b = e.target.closest('[data-sp]'); if (!b) return; S.setPage = b.dataset.sp; renderSettings(); $('#vSettings').scrollTop = 0; };
    $('#setBack').onclick = () => leaveTab(S.setBack || startTab());
    return;
  }
  box.innerHTML = `<div class="setHead"><button class="btn sm" id="setUp">→ הגדרות</button><h3>${page.icon} ${esc(page.title)}</h3></div>${page.html()}`;
  $('#setUp').onclick = () => { S.setPage = null; renderSettings(); $('#vSettings').scrollTop = 0; };
  try { if (page.bind) page.bind(); } catch (e) { console.error(e); }
}

/* ===== ימי הולדת: הוספה מהירה מדף ההגדרות ===== */
function birthdaySection(keep) {
  const C = Ev.CATS.birthday, list = () => S.events.filter(e => e.cat === 'birthday').map(ev => ({ ev, nx: C.next(ev) })).sort((a, b) => (a.nx || '9').localeCompare(b.nx || '9'));
  const n = list().length;
  const today = iso(new Date());
  const inDays = d => { if (!d) return ''; const k = Math.round((parseIso(d) - parseIso(today)) / 864e5); return k === 0 ? 'היום' : k === 1 ? 'מחר' : `בעוד ${k} ימים`; };
  const rows = () => list().map(({ ev, nx }) => { const a = C.nextAge(ev); return `<div class="catrow"><span>🎂 <b>${esc(ev.name || '')}</b> · ${esc(C.hebText(ev))}${a > 0 ? ` · <b class="age">יום הולדת ${a}</b>` : ''}<small class="nx">${nx ? nx.split('-').reverse().map(Number).join('/') + ' · ' : ''}${inDays(nx)}</small></span>
      <button class="dl" data-bed="${esc(ev.id)}" aria-label="עריכה">✎</button><button class="dl" data-bdel="${esc(ev.id)}" aria-label="מחק">✕</button></div>`; }).join('') || '<div class="muted">אין עדיין ימי הולדת</div>';
  return { id: 'bdays', icon: '🎂', title: 'ימי הולדת', sub: n ? (n === 1 ? 'יום הולדת אחד' : n + ' ימי הולדת') + ' · הוספה מהירה' : 'הוספה מהירה',
    html: () => `<p class="hint">ממלאים שם ותאריך עברי ולוחצים "הוסף" — בלי לחפש את היום בלוח. אפשר להוסיף כמה ברצף.</p>
      <div class="bdForm">
        <div class="gsel"><label>שם</label><input id="bdName" type="text" placeholder="שם">${Ev.hasContacts() ? '<button class="btn sm" id="bdPick" style="flex:none">אנשי קשר</button>' : ''}</div>
        <div class="gsel"><label>תאריך עברי</label><button class="btn hwBtn" id="bdWheel" type="button"></button></div>
        <div hidden><select id="bdD">${Array.from({ length: 30 }, (_, i) => `<option value="${i + 1}">${Heb.gematria(i + 1)}</option>`).join('')}</select>
          <select id="bdM">${Ev.HEB_MONTHS.map(([k, nm]) => `<option value="${k}">${nm}</option>`).join('')}</select><input id="bdY" type="number"></div>
        <div class="gsel"><label>או לועזי</label><input id="bdG" type="date"></div>
        <p class="hint hwPrev" id="bdPrev"></p>
        <button class="btn primary go" id="bdAdd">➕ הוסף יום הולדת</button>
      </div>
      <div class="sec">כל ימי ההולדת</div>
      <div id="bdList" class="bdList">${rows()}</div>`,
    bind: () => {
      let contact = null;
      const show = () => {
        const d = +$('#bdD').value, m = $('#bdM').value, y = +$('#bdY').value;
        const ml = (Ev.HEB_MONTHS.find(x => x[0] === m) || ['', ''])[1];
        $('#bdWheel').textContent = '📅 ' + `${Heb.gematria(d)} ${ml}${y ? ' ' + Heb.gematria(y % 1000) : ''}`;
        $('#bdPrev').textContent = Ev.bdayPreview(d, m, y || null);
      };
      const fromGreg = g => { const d = parseIso(g), h = Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate()); $('#bdD').value = h.d; $('#bdM').value = Ev.codeOf(h); $('#bdY').value = h.y; show(); };
      $('#bdG').onchange = $('#bdG').oninput = e => { if (e.target.value) fromGreg(e.target.value); };
      $('#bdWheel').onclick = () => Ev.hebWheel({ d: +$('#bdD').value, m: $('#bdM').value, y: +$('#bdY').value || 0 }, r => {
        $('#bdD').value = r.d; $('#bdM').value = r.m; $('#bdY').value = r.y || ''; $('#bdG').value = ''; show();
      });
      show();
      if ($('#bdPick')) $('#bdPick').onclick = () => Ev.pickContact(c => {
        $('#bdName').value = c.name; contact = { name: c.name, uri: c.uri };
        if (/^\d{4}-\d{2}-\d{2}$/.test(c.bday || '')) { $('#bdG').value = c.bday; fromGreg(c.bday); toast('התאריך העברי חושב מיום ההולדת של איש הקשר'); }
      });
      $('#bdAdd').onclick = async () => {
        const name = $('#bdName').value.trim(); if (!name) { toast('חסר שם'); $('#bdName').focus(); return; }
        if ($('#bdG').value) fromGreg($('#bdG').value);                  // לועזי שהוקלד — תמיד נשמר כעברי
        const y = +$('#bdY').value;
        const ev = { id: Ev.newId(), cat: 'birthday', name, hd: +$('#bdD').value, hm: $('#bdM').value, hy: y >= 5600 && y <= 6000 ? y : null };
        if (contact && contact.name === name) { ev.contact = contact; ev.toContact = true; }
        S.events.push(ev);
        try { await DB.evPut(ev); } catch (e) { toast('השמירה נכשלה'); return; }
        Ev.changed();
        if (ev.toContact) Ev.writeContact(ev);
        toast(`נוסף: ${name} — ${C.hebText(ev)}`);
        contact = null; $('#bdName').value = ''; $('#bdY').value = ''; $('#bdG').value = ''; show();
        $('#bdList').innerHTML = rows(); $('#bdName').focus();
      };
      $('#bdList').onclick = async e => {
        const ed = e.target.closest('[data-bed]'), del = e.target.closest('[data-bdel]');
        if (ed) { Ev.openEdit(S.events.find(x => x.id === ed.dataset.bed)); return; }
        if (del) {
          if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'מחק?'; return; }
          S.events = S.events.filter(x => x.id !== del.dataset.bdel); try { await DB.evDel(del.dataset.bdel); } catch (err) {}
          Ev.changed(); $('#bdList').innerHTML = rows();
        }
      };
    } };
}

/* ===== התחלה ===== */
(async () => {
  applyTheme();
  try {
    const cals = await DB.list(); let id = null;
    try { id = localStorage.getItem('cal'); } catch (e) {}
    if (cals.length) { if (!cals.some(c => c.id === id)) id = cals[0].id; await openCal(id); }
  } catch (e) { console.error(e); }
  try { S.notes = await DB.notesAll(); } catch (e) {}
  try { S.rems = (await DB.kvGet('reminders')) || []; } catch (e) {}
  try { Object.assign(S.opts, (await DB.kvGet('remopts')) || {}); } catch (e) {}
  try { const ti = await DB.kvGet('tileitems'); if (ti) S.tileItems = ti; } catch (e) {}
  try { await Ev.load(); } catch (e) { console.error(e); }
  try { const dt = await DB.kvGet('daytimes'); if (dt) S.dayTimes = Object.assign({ order: [], hidden: [] }, dt); } catch (e) {}
  showShell();
  if (S.cal) { const p = todayPos(); goto(p[0], p[1], startTab()); planReminders(); syncTile(); }
  Ev.queueSync();
  try { const o = window.Android && typeof window.Android.takeLaunch === 'function' ? window.Android.takeLaunch() : ''; if (o) window.__open(o); } catch (e) {}
})();
// נפתח מהחלונית של האריח: דף היום של היום, גלילה לזמנים
window.__open = what => {
  if (!S.cal) return;
  closeSheet(); closeSearch();
  const p = todayPos(); S.hl = null; S.dayTab = 'times'; goto(p[0], p[1], 'vDay');
  setTimeout(() => { const g = $('#timesGrid'); if (g) g.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 120);
};
