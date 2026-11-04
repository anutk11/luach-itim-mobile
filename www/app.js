'use strict';
/* ===== אחסון (IndexedDB) ===== */
const DB = (() => {
  let _db;
  const open = () => _db ? Promise.resolve(_db) : new Promise((res, rej) => {
    const r = indexedDB.open('luach-mobile', 2);
    r.onupgradeneeded = () => {
      const d = r.result, has = n => d.objectStoreNames.contains(n);
      if (!has('cals')) d.createObjectStore('cals', { keyPath: 'id' });
      if (!has('pages')) d.createObjectStore('pages');
      if (!has('notes')) d.createObjectStore('notes');     // הערות אישיות: מפתח = תאריך yyyy-mm-dd
      if (!has('kv')) d.createObjectStore('kv');           // הגדרות (תזכורות)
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
const S = { notes: {}, rems: [], cal: null, week: 0, day: 0, tab: 'vDay', zoom: 1, spread: null, hl: null, urls: [], pageReq: 0 };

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
  $('#btnGoto').hidden = $('#btnToday').hidden = $('.nav').hidden = !has;
  if (!has) $('#title').textContent = 'לוח עיתים לבינה';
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
  S.tab = t;
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $$('.view').forEach(v => v.hidden = v.id !== t);
  if (!silent) render();
}

/* ===== תצוגה ===== */
function render() {
  if (!S.cal) return;
  if (S.tab === 'vDay') renderDay();
  else if (S.tab === 'vPages') renderPages();
  else if (S.tab === 'vNotes') renderNotes();
}
function dayDate(w, di) { return addDays(weekStart(w), di); }
function renderDay() {
  const c = S.cal, w = c.weeks[S.week], today = iso(new Date());
  $('#dayChips').innerHTML = DAY_NAMES.map((n, i) => {
    const d = dayDate(w, i);
    return `<button data-d="${i}" class="${i === S.day ? 'on' : ''} ${iso(d) === today ? 'today' : ''} ${S.notes[iso(d)] ? 'hasnote' : ''}">${DAY_LET[i]}<b>${d.getDate()}</b></button>`;
  }).join('');
  const d = dayDate(w, S.day), h = Heb.fmt(d.getFullYear(), d.getMonth() + 1, d.getDate());
  $('#dayTitle').textContent = `יום ${DAY_NAMES[S.day]} · ${h.text}`;
  $('#daySub').textContent = `${d.getDate()} ${GREG[d.getMonth() + 1]} ${d.getFullYear()} · ${weekLabel(w)} · עמודים ${w.pr}–${w.pl}`;
  const row = c.dayMap[S.week + ':' + S.day];
  let times = []; try { times = row && row[2] ? JSON.parse(row[2]) : []; } catch (e) {}
  $('#timesGrid').innerHTML = times.map(([l, v]) => `<div class="tc ${KEY_TIMES.includes(l) ? 'key' : ''}"><small>${esc(l)}</small><span>${esc(v)}</span></div>`).join('') ||
    '<div class="muted" style="grid-column:1/-1">אין זמנים ליום זה</div>';
  const cards = [];
  if (row && row[3]) cards.push(['לימוד יומי', row[3].split(' | ').map(esc).join('<br>')]);
  if (row && row[5]) cards.push(['יארצייטים', esc(row[5]).replace(/\n/g, '<br>')]);
  if (row && row[6]) cards.push(['מנהגים והערות', esc(row[6]).replace(/\n/g, '<br>')]);
  const dk = iso(d);
  $('#dayCards').innerHTML = cards.map(([t, b]) => `<div class="card"><h4>${t}</h4>${b}</div>`).join('') +
    `<div class="card"><h4>הערה אישית</h4><textarea id="pnote" rows="3" placeholder="כתוב הערה ליום הזה…"></textarea></div>`;
  const ta = $('#pnote'); ta.value = S.notes[dk] || ''; let nt;
  const save = () => {
    clearTimeout(nt); const v = ta.value.trim();
    if ((S.notes[dk] || '') === v) return;
    if (v) S.notes[dk] = v; else delete S.notes[dk];
    if (S.cal) S.cal._corpus = null;
    DB.noteSet(dk, v).catch(() => toast('שמירת ההערה נכשלה'));
    const chip = $(`#dayChips button[data-d="${S.day}"]`); if (chip) chip.classList.toggle('hasnote', !!v);
  };
  ta.addEventListener('input', () => { clearTimeout(nt); nt = setTimeout(save, 500); });
  ta.addEventListener('blur', save);
}
function renderNotes() {
  const w = S.cal.weeks[S.week];
  let html = S.cal.data.notes[String(S.week)] || '';
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
  $('#notesBox').innerHTML = html || `<div class="muted">אין הלכות ומנהגים לשבוע זה</div>`;
}
function isSpread() { return S.spread != null ? S.spread : window.innerWidth >= 900; }
async function renderPages() {
  const c = S.cal, w = c.weeks[S.week], box = $('#pagesBox'), req = ++S.pageReq;
  const spread = isSpread();
  $('#zMode').textContent = spread ? 'ספר' : 'עמוד אחד';
  box.className = spread ? 'spread' : '';
  S.urls.forEach(u => URL.revokeObjectURL(u)); S.urls = [];
  box.innerHTML = '';
  const order = spread ? [w.pl, w.pr] : [w.pr, w.pl];      // בספר: הימני מימין (RTL מסדר מימין לשמאל לפי סדר ה-DOM)
  const ord = spread ? [w.pr, w.pl] : [w.pr, w.pl];
  const els = {};
  for (const p of ord) {
    const sz = c.page_sizes[p] || [595, 842, 1, 1];
    const el = document.createElement('div'); el.className = 'pg'; el.dataset.p = p; el.dataset.ar = sz[1] / sz[0];
    el.innerHTML = '<div class="ph">טוען…</div>'; box.appendChild(el); els[p] = el;
  }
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
  const first = $('.hl'); if (first && S.hl && S.hl.scroll) { first.scrollIntoView({ block: 'center', inline: 'center' }); S.hl.scroll = false; }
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
  const sc = $('#pagesScroll'), avail = sc.clientWidth - 20;
  return isSpread() ? (avail - 10) / 2 : avail;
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
  c._corpus = out; return out;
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
  const hlTerms = (s) => esc(s).replace(new RegExp('(' + terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g'), '<mark>$1</mark>');
  if (!hits.length) { box.innerHTML = '<div class="muted">לא נמצאו תוצאות</div>'; return; }
  box.innerHTML = hits.slice(0, 120).map((h, i) => {
    const w = c.weeks[h.w];
    const where = h.kind === 'page' ? `עמוד ${h.p}` : h.kind === 'day' ? `יום ${DAY_NAMES[h.d]}` : 'הלכות השבוע';
    return `<button class="res" data-i="${i}"><small>${esc(weekLabel(w))} · ${where}</small>${hlTerms(h.text)}</button>`;
  }).join('') + (hits.length > 120 ? `<div class="muted">מוצגות 120 מתוך ${hits.length}</div>` : '');
  box._hits = hits; box._terms = terms;
}
$('#results').addEventListener('click', e => {
  const b = e.target.closest('.res'); if (!b) return;
  const box = $('#results'), h = box._hits[+b.dataset.i];
  S.hl = h.kind === 'page' || true ? { terms: box._terms, scroll: true } : null;
  if (h.kind === 'day') goto(h.w, h.d, 'vDay');
  else if (h.kind === 'notes') goto(h.w, null, 'vNotes');
  else goto(h.w, null, 'vPages');
});
let qt; $('#q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => doSearch(e.target.value.trim()), 180); });

/* ===== דלג לתאריך ===== */
function openGoto() {
  const c = S.cal, lo = parseIso(c.weeks[0].start), hi = parseIso(c.weeks[c.weeks.length - 1].end);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let sel = today >= lo && today <= hi ? today : addDays(weekStart(c.weeks[S.week]), S.day);
  let view = new Date(sel.getFullYear(), sel.getMonth(), 1);
  const clamp = d => d < lo ? lo : d > hi ? hi : d;
  const body = $('#sheetBody');
  body.innerHTML = `<h3>דלג לתאריך</h3>
  <div class="gsel"><label>לועזי</label><select id="gM"></select><input id="gY" type="number" min="1900" max="2200"></div>
  <div class="gsel"><label>עברי</label><select id="hM"></select><input id="hY" type="number" min="5600" max="6000"></div>
  <div class="gnav"><button id="gPrev">→ חודש קודם</button><button id="gToday">היום</button><button id="gNext">חודש הבא ←</button></div>
  <div class="gtitle" id="gT"></div><div class="cal" id="gCal"></div><div class="ginfo" id="gI"></div>
  <div class="gact"><button class="btn" id="gCancel">ביטול</button><button class="btn go" id="gGo">דלג לתאריך</button></div>`;
  $('#sheet').hidden = false;
  const gM = $('#gM'), gY = $('#gY'), hM = $('#hM'), hY = $('#hY');
  gM.innerHTML = GREG.slice(1).map((m, i) => `<option value="${i}">${m}</option>`).join('');
  let busy = false;
  function draw() {
    busy = true;
    gM.value = view.getMonth(); gY.value = view.getFullYear();
    const mid = Heb.fmt(view.getFullYear(), view.getMonth() + 1, 15);
    hY.value = mid.y; hM.innerHTML = Heb.order(mid.y).map(m => `<option value="${m}">${Heb.monthName(mid.y, m)}</option>`).join(''); hM.value = mid.m;
    busy = false;
    const first = view, last = new Date(view.getFullYear(), view.getMonth() + 1, 0);
    const ha = Heb.fmt(first.getFullYear(), first.getMonth() + 1, 1), hb = Heb.fmt(last.getFullYear(), last.getMonth() + 1, last.getDate());
    $('#gT').textContent = `${GREG[first.getMonth() + 1]} ${first.getFullYear()} · ${ha.m === hb.m ? ha.name : ha.name + ' – ' + hb.name} ${Heb.gematria(hb.y % 1000)}`;
    let h = DAY_LET.map((n, i) => `<div class="dn">${i === 6 ? 'שבת' : n}</div>`).join('');
    h += '<div></div>'.repeat(first.getDay());
    for (let d = 1; d <= last.getDate(); d++) {
      const dt = new Date(first.getFullYear(), first.getMonth(), d), hd = Heb.fmt(dt.getFullYear(), dt.getMonth() + 1, d);
      const cls = (dt.getTime() === sel.getTime() ? 'sel ' : '') + (dt.getTime() === today.getTime() ? 'today' : '');
      h += `<button class="${cls}" data-t="${dt.getTime()}" ${dt < lo || dt > hi ? 'disabled' : ''}>${d}<small>${Heb.gematria(hd.d, false)}</small></button>`;
    }
    $('#gCal').innerHTML = h;
    const hs = Heb.fmt(sel.getFullYear(), sel.getMonth() + 1, sel.getDate());
    $('#gI').textContent = `נבחר: יום ${DAY_NAMES[sel.getDay()]}, ${sel.getDate()} ${GREG[sel.getMonth() + 1]} ${sel.getFullYear()} | ${hs.text}`;
  }
  gM.onchange = gY.onchange = () => { if (busy) return; const y = +gY.value; if (y >= 1900 && y <= 2200) { view = new Date(y, +gM.value, 1); draw(); } };
  hM.onchange = hY.onchange = () => {
    if (busy) return; const y = +hY.value; if (y < 5600 || y > 6000) return;
    let m = +hM.value; const ord = Heb.order(y); if (!ord.includes(m)) m = ord[0];
    let rd = Heb.newYear(y); for (const mm of ord) { if (mm === m) break; rd += Heb.monthLen(y, mm); }
    const [gy, gm] = Heb.dateOfRd(rd); view = new Date(gy, gm - 1, 1); draw();
  };
  $('#gPrev').onclick = () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); draw(); };
  $('#gNext').onclick = () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); draw(); };
  $('#gToday').onclick = () => { sel = clamp(today); view = new Date(sel.getFullYear(), sel.getMonth(), 1); draw(); };
  $('#gCal').onclick = e => { const b = e.target.closest('button[data-t]'); if (b) { sel = new Date(+b.dataset.t); draw(); } };
  $('#gCancel').onclick = closeSheet;
  $('#gGo').onclick = () => {
    closeSheet();
    const t = iso(sel); let i = c.weeks.findIndex(w => w.start <= t && t <= w.end); if (i < 0) i = 0;
    S.hl = null; goto(i, sel.getDay());
    if (S.tab === 'vPages') render();
  };
  draw();
}
function closeSheet() { $('#sheet').hidden = true; }
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });

/* ===== תפריט ===== */
async function openMenu() {
  const cals = await DB.list(), body = $('#sheetBody');
  body.innerHTML = `<h3>תפריט</h3>
  ${S.cal ? '<button class="mitem" id="mRem">🔔 תזכורות…</button>' : ''}
  <button class="mitem" data-import>ייבוא נתונים ממחשב…</button>
  ${cals.length > 1 ? '<button class="mitem" id="mCals">החלף לוח…</button>' : ''}
  <button class="mitem" id="mTheme">ערכת נושא: ${({ auto: 'אוטומטית', light: 'בהירה', dark: 'כהה' })[themePref()]}</button>
  ${S.cal ? '<button class="mitem danger" id="mDel">מחק את הלוח הנוכחי</button>' : ''}
  <button class="mitem" id="mClose">סגור</button>`;
  $('#sheet').hidden = false;
  $('#mClose').onclick = closeSheet;
  if ($('#mRem')) $('#mRem').onclick = openReminders;
  $('#mTheme').onclick = () => { const o = ['auto', 'light', 'dark']; setTheme(o[(o.indexOf(themePref()) + 1) % 3]); openMenu(); };
  if ($('#mCals')) $('#mCals').onclick = () => {
    body.innerHTML = '<h3>בחר לוח</h3>' + cals.map(c => `<button class="mitem" data-c="${esc(c.id)}">${esc(c.name)} <small>(${esc(c.created || '')})</small></button>`).join('');
    body.onclick = async e => { const b = e.target.closest('[data-c]'); if (!b) return; closeSheet(); body.onclick = null; await openCal(b.dataset.c); showShell(); const p = todayPos(); goto(p[0], p[1], 'vDay'); };
  };
  if ($('#mDel')) $('#mDel').onclick = () => {                  // אישור בתוך הדף (ב-WebView אין confirm)
    body.innerHTML = `<h3>למחוק את "${esc(S.cal.name)}"?</h3><p>הלוח יימחק מהפלאפון בלבד. אפשר לייבא אותו שוב מהקובץ.</p>
      <div class="gact"><button class="btn" id="dNo">ביטול</button><button class="btn go" id="dYes" style="background:#d33;border-color:#d33">מחק</button></div>`;
    $('#dNo').onclick = closeSheet; $('#dYes').onclick = doDelete;
  };
  async function doDelete() {
    await DB.remove(S.cal.id); closeSheet(); S.cal = null;
    const rest = await DB.list(); if (rest.length) { await openCal(rest[0].id); showShell(); const p = todayPos(); goto(p[0], p[1], 'vDay'); } else showShell();
  }
}
function themePref() { try { return localStorage.getItem('theme') || 'auto'; } catch (e) { return 'auto'; } }
function setTheme(t) { try { localStorage.setItem('theme', t); } catch (e) {} applyTheme(); }
function applyTheme() { const t = themePref(); if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); }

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
  const id = `${m.name}|${m.hebrew_year}`;
  const cal = { id, name: m.name, hebrew_year: m.hebrew_year, created: m.created, weeks: m.weeks, page_sizes: m.page_sizes, data, words };
  await DB.save(cal, pages, (a, b) => toast(`שומר… ${a}/${b}`, 0));
  await openCal(id); showShell(); planReminders();
  const p = todayPos(); goto(p[0], p[1], 'vDay');
  toast(`הלוח "${m.name}" יובא בהצלחה`, 3500);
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
function planReminders() {
  const c = S.cal; if (!c) return [];
  const now = Date.now(), list = [], today = new Date(); today.setHours(0, 0, 0, 0);
  const todayIso = iso(today); let changed = false;
  for (const r of S.rems) if (r.once && r.on && r.once < todayIso) { r.on = false; changed = true; }
  if (changed) DB.kvSet('reminders', S.rems);
  const active = S.rems.filter(r => r.on);
  if (active.length) for (let off = 0; off < 30; off++) {
    const d = addDays(today, off), dk = iso(d), pos = posOfDate(dk); if (!pos) continue;
    const mins = dayMinutes(c.dayMap[pos[0] + ':' + pos[1]]);
    for (const r of active) {
      if (r.once && r.once !== dk) continue;
      const t = mins[r.label]; if (t == null) continue;
      const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, t - (r.before || 0)).getTime();
      if (at <= now) continue;
      list.push({ at, t: '🔔 ' + r.label, x: ((r.before ? `בעוד ${r.before} דקות · ` : 'עכשיו · ') + hhmm(t)) + (r.note ? '\n' + r.note : '') });
    }
  }
  list.sort((a, b) => a.at - b.at);
  const out = list.slice(0, 200);
  if (hasNative()) { try { window.Android.setReminders(JSON.stringify(out)); } catch (e) { console.error(e); } }
  S.planned = out.length;
  return out;
}
function openReminders() {
  const body = $('#sheetBody'), native = hasNative();
  const draw = () => {
    const rows = S.rems.map((r, i) => {
      const when = r.once ? 'חד פעמית ' + r.once.split('-').reverse().join('/').slice(0, 5) : 'קבועה — בכל יום';
      return `<div class="rem"><label class="sw"><input type="checkbox" data-t="${i}" ${r.on ? 'checked' : ''}><span></span></label>
        <div class="rt"><b>${esc(r.label)}</b> — ${r.before ? r.before + ' דקות לפני' : 'בזמן'}<small>${when}${r.note ? ' · ' + esc(r.note) : ''}</small></div>
        <button class="ib dl" data-x="${i}" aria-label="מחק">✕</button></div>`;
    }).join('') || '<div class="muted">אין תזכורות עדיין</div>';
    body.innerHTML = `<h3>🔔 תזכורות</h3>
      <p class="hint">${native ? 'ההתראה תופיע בפלאפון לפני הזמן שבחרת, גם כשהאפליקציה סגורה.' : 'התראות בפועל פועלות רק באפליקציית האנדרואיד (כאן אפשר רק לנהל את הרשימה).'}</p>
      <div id="remList">${rows}</div>
      <h4 class="fh">תזכורת חדשה</h4>
      <div class="gsel"><label>זמן</label><select id="rLab">${SEQ.map(l => `<option ${l === 'שקיעת החמה' ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="gsel"><label>לפני</label><input id="rBef" type="number" min="0" max="240" value="15"><span style="color:var(--muted);font-size:13px">דקות</span></div>
      <div class="gsel"><label>מתי</label><select id="rKind"><option value="d">קבועה — בכל יום</option><option value="o">חד פעמית — בתאריך</option></select></div>
      <div class="gsel" id="rDateRow" hidden><label>תאריך</label><input id="rDate" type="date" value="${iso(new Date())}"></div>
      <div class="gsel"><label>הערה</label><input id="rNote" type="text" placeholder="לא חובה"></div>
      <div class="gact"><button class="btn" id="rClose">סגור</button>${native ? '<button class="btn" id="rTest">בדיקה</button>' : ''}<button class="btn go" id="rAdd">הוסף</button></div>
      <div class="ginfo" id="rInfo"></div>`;
    $('#rKind').onchange = e => { $('#rDateRow').hidden = e.target.value !== 'o'; };
    $('#rClose').onclick = closeSheet;
    $('#rAdd').onclick = async () => {
      const r = { label: $('#rLab').value, before: Math.max(0, Math.min(240, +$('#rBef').value || 0)), note: $('#rNote').value.trim(), on: true };
      if ($('#rKind').value === 'o') { if (!$('#rDate').value) return; r.once = $('#rDate').value; }
      S.rems.push(r);
      if (native && window.Android.requestPermission) window.Android.requestPermission();
      await saveRems(); draw();
    };
    if ($('#rTest')) $('#rTest').onclick = () => { if (window.Android.requestPermission) window.Android.requestPermission(); window.Android.test('🔔 ' + $('#rLab').value, 'זו תזכורת לדוגמה'); };
    body.querySelectorAll('input[data-t]').forEach(cb => cb.onchange = async () => { S.rems[+cb.dataset.t].on = cb.checked; await saveRems(); info(); });
    body.querySelectorAll('button[data-x]').forEach(b => b.onclick = async () => { S.rems.splice(+b.dataset.x, 1); await saveRems(); draw(); });
    info();
  };
  const info = () => { const e = $('#rInfo'); if (e) e.textContent = S.rems.some(r => r.on) ? `מתוזמנות ${S.planned || 0} התראות ל־30 הימים הקרובים (מתעדכן בכל פתיחה של האפליקציה)` : ''; };
  $('#sheet').hidden = false; planReminders(); draw();
}

/* ===== אירועים ===== */
$('#btnMenu').onclick = openMenu;
$('#btnGoto').onclick = openGoto;
$('#btnToday').onclick = () => { const p = todayPos(); S.hl = null; goto(p[0], p[1]); };
$('#btnPrev').onclick = () => goto(S.week - 1, null);
$('#btnNext').onclick = () => goto(S.week + 1, null);
$('#weekSel').onchange = e => { S.hl = null; goto(+e.target.value, null); };
$('#dayChips').addEventListener('click', e => { const b = e.target.closest('button[data-d]'); if (b) { S.day = +b.dataset.d; renderDay(); } });
$$('#tabs button').forEach(b => b.onclick = () => { if (b.dataset.tab !== 'vPages' && S.hl && b.dataset.tab !== 'vSearch') {} setTab(b.dataset.tab); if (b.dataset.tab === 'vSearch') setTimeout(() => $('#q').focus(), 50); });
$('#zIn').onclick = () => setZoom(S.zoom * 1.25);
$('#zOut').onclick = () => setZoom(S.zoom / 1.25);
$('#zFit').onclick = () => { S.zoom = 1; applyZoom(); };
$('#zMode').onclick = () => { S.spread = !isSpread(); S.zoom = 1; renderPages(); };
window.addEventListener('resize', () => { if (S.tab === 'vPages') applyZoom(); });
(function swipe() {                                    // החלקה אופקית ביום/הלכות = שבוע קודם/הבא
  let x0 = null, y0 = 0;
  for (const id of ['vDay', 'vNotes']) {
    const el = $('#' + id);
    el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    el.addEventListener('touchend', e => {
      if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 90 && Math.abs(dx) > 2 * Math.abs(dy)) { if (id === 'vDay') { const nd = S.day + (dx > 0 ? -1 : 1); if (nd >= 0 && nd <= 6) { S.day = nd; renderDay(); } } else goto(S.week + (dx > 0 ? 1 : -1), null); }
    }, { passive: true });
  }
})();
window.__back = () => {                                 // כפתור "חזור" של אנדרואיד
  if (!$('#sheet').hidden) { closeSheet(); return true; }
  if (S.cal && S.tab !== 'vDay') { setTab('vDay'); return true; }
  return false;
};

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
  showShell();
  if (S.cal) { const p = todayPos(); goto(p[0], p[1], 'vDay'); planReminders(); }
})();
