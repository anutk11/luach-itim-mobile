'use strict';
/* ===== אירועים, ימי הולדת עבריים ושיתוף עם יומן גוגל =====
   נטען לפני app.js; משתמש ב-S, DB, $, Heb וכו' רק בזמן ריצה.
   כל קטגוריה היא רשומה ב-CATS — כדי להוסיף קטגוריה חדשה מספיק להוסיף רשומה. */
const Ev = (() => {
  const YEARS_AHEAD = 20;                                   // לכמה שנים קדימה נכתבים ימי הולדת ליומן
  const CONTACT_LABEL = 'יום הולדת עברי';
  const HEB_MONTHS = [['7', 'תשרי'], ['8', 'חשוון'], ['9', 'כסלו'], ['10', 'טבת'], ['11', 'שבט'], ['12', 'אדר'], ['12a', 'אדר א׳'], ['12b', 'אדר ב׳'],
    ['1', 'ניסן'], ['2', 'אייר'], ['3', 'סיוון'], ['4', 'תמוז'], ['5', 'אב'], ['6', 'אלול']];
  const monthLabel = hm => (HEB_MONTHS.find(x => x[0] === hm) || ['', ''])[1];
  const native = () => (typeof window.AndroidCal !== 'undefined' && window.AndroidCal) || null;
  const val = id => { const e = $(id); return e ? e.value.trim() : ''; };
  const newId = () => 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const todayIso = () => iso(new Date());

  /* --- התראה לאירוע: ברירת מחדל (מההגדרות), בלי, או כמה דקות לפני --- */
  const ALERTS = [[0, 'בזמן האירוע'], [15, '15 דקות לפני'], [30, 'חצי שעה לפני'], [60, 'שעה לפני'], [120, 'שעתיים לפני'],
    [1440, 'יום לפני'], [2880, 'יומיים לפני'], [10080, 'שבוע לפני']];
  const alertLabel = m => m < 0 ? 'בלי התראה' : ((ALERTS.find(a => a[0] === m) || [0, m + ' דקות לפני'])[1]);
  const alertDefault = () => (S.opts && S.opts.evAlert != null ? S.opts.evAlert : 60);
  const alertOptions = (sel, withDef) => (withDef ? `<option value="def" ${sel == null ? 'selected' : ''}>ברירת מחדל (${alertLabel(alertDefault())})</option>` : '') +
    `<option value="-1" ${sel === -1 ? 'selected' : ''}>בלי התראה</option>` + ALERTS.map(([m, n]) => `<option value="${m}" ${sel === m ? 'selected' : ''}>${n}</option>`).join('');
  const alertField = ev => `<div class="gsel"><label>התראה</label><select id="eAlert">${alertOptions(ev.alert, true)}</select></div>`;
  const readAlert = ev => { const v = val('#eAlert'); if (v === 'def' || v === '') delete ev.alert; else ev.alert = +v; };

  /* --- תאריך עברי שחוזר כל שנה --- */
  // אדר: מי שנולד באדר של שנה פשוטה — בשנה מעוברת באדר ב׳; אדר א׳ נשאר אדר א׳; אדר ב׳ נשאר אדר ב׳
  const monthIn = (hm, hy) => hm === '12a' ? 12 : (hm === '12' || hm === '12b') ? (Heb.isLeap(hy) ? 13 : 12) : +hm;
  const codeOf = h => h.m === 13 ? '12b' : h.m === 12 ? (Heb.isLeap(h.y) ? '12a' : '12') : String(h.m);
  // יום ל׳ בחודש שיש בו רק כ״ט באותה שנה — גולש לא׳ בחודש שאחריו
  const hebIso = (hm, hd, hy) => { const [y, m, d] = Heb.dateOfRd(Heb.toRd(hy, monthIn(hm, hy), hd)); return `${y}-${pad(m)}-${pad(d)}`; };
  const hebYearOf = dk => { const d = parseIso(dk); return Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate()).y; };

  /* --- גלגלת לבחירת תאריך עברי (יום / חודש / שנה) --- */
  function hebWheel(init, done) {
    let ov = document.getElementById('hwOv');
    if (!ov) { ov = document.createElement('div'); ov.id = 'hwOv'; ov.className = 'overlay hw'; document.body.appendChild(ov); }
    const IH = 40, y0 = hebYearOf(todayIso());
    const days = Array.from({ length: 30 }, (_, i) => [i + 1, Heb.gematria(i + 1)]);
    const years = [[0, 'ללא שנה']].concat(Array.from({ length: y0 + 1 - 5660 + 1 }, (_, i) => { const y = y0 + 1 - i; return [y, Heb.gematria(y % 1000)]; }));
    const col = (id, items) => `<div class="hwCol" id="${id}"><div class="hwPad"></div>${items.map(([v, t]) => `<div class="hwIt" data-v="${v}">${t}</div>`).join('')}<div class="hwPad"></div></div>`;
    ov.innerHTML = `<div class="hwBox"><div class="hwTitle">${esc(init.title || 'בחר תאריך עברי')}</div>
      <div class="hwHead"><span>יום</span><span>חודש</span><span>שנה</span></div>
      <div class="hwCols"><div class="hwBand"></div>${col('hwD', days)}${col('hwM', HEB_MONTHS)}${col('hwY', years)}</div>
      <div class="gact"><button class="btn" id="hwX">ביטול</button><button class="btn primary go" id="hwOk">בחירה</button></div></div>`;
    ov.hidden = false;
    const its = c => c.querySelectorAll('.hwIt');
    const idx = c => Math.max(0, Math.min(its(c).length - 1, Math.round(c.scrollTop / IH)));
    const mark = c => { const i = idx(c); its(c).forEach((e, k) => e.classList.toggle('on', k === i)); };
    const setTo = (id, v) => { const c = document.getElementById(id); let i = [...its(c)].findIndex(e => e.dataset.v === String(v)); if (i < 0) i = 0; c.scrollTop = i * IH; mark(c); };
    ['hwD', 'hwM', 'hwY'].forEach(id => {
      const c = document.getElementById(id);
      c.onscroll = () => mark(c);
      c.onclick = e => { const it = e.target.closest('.hwIt'); if (it) c.scrollTo({ top: [...its(c)].indexOf(it) * IH, behavior: 'smooth' }); };
    });
    requestAnimationFrame(() => { setTo('hwD', init.d || 1); setTo('hwM', init.m || '7'); setTo('hwY', init.y || 0); });
    const pick = id => { const c = document.getElementById(id); return its(c)[idx(c)].dataset.v; };
    const close = () => { ov.hidden = true; };
    $('#hwX').onclick = close;
    ov.onclick = e => { if (e.target === ov) close(); };
    $('#hwOk').onclick = () => { const r = { d: +pick('hwD'), m: pick('hwM'), y: +pick('hwY') || null }; close(); done(r); };
  }
  const fmtG = dk => dk ? dk.split('-').reverse().map(Number).join('/') : '';
  // "השנה: 15/3/2027 · יום הולדת 25" — כדי לראות מה יוצא בלועזי
  function bdayPreview(hd, hm, hy) {
    if (!hd || !hm) return '';
    const t = todayIso(), y0 = hebYearOf(t), out = [];
    for (let y = y0; y < y0 + 3 && out.length < 2; y++) {
      if (hy && y < hy) continue;
      const d = hebIso(hm, hd, y); if (d < t) continue;
      out.push(`${out.length ? 'שנה אחריה' : 'הבא'}: ${fmtG(d)}${hy ? ` (יום הולדת ${y - hy})` : ''}`);
    }
    return out.join(' · ');
  }

  /* --- קטגוריות --- */
  const noteBox = ev => `<textarea id="eNote" class="evnote" rows="3" placeholder="הערות">${esc(ev.note || '')}</textarea>`;
  const dated = {                                           // התנהגות משותפת לאירוע עם תאריך לועזי קבוע
    on(ev, dk) { return ev.date === dk ? { title: this.title(ev), sub: this.sub(ev) } : null; },
    occ(ev) { return ev.date ? [{ d: ev.date, t: this.title(ev), x: this.desc(ev), tm: ev.time || '' }] : []; },
    next(ev) { return ev.date || ''; },
  };
  const CATS = {
    event: Object.assign({}, dated, {
      label: 'אירוע', plural: 'אירועים', icon: '📌', color: '#1E88E5',
      title: ev => ev.title || '',
      sub: ev => [ev.time, ev.note].filter(Boolean).join(' · '),
      desc: ev => ev.note || '',
      form: ev => `
        <div class="gsel"><label>כותרת</label><input id="eTitle" type="text" value="${esc(ev.title || '')}"></div>
        <div class="gsel"><label>תאריך</label><input id="eDate" type="date" value="${esc(ev.date || '')}"></div>
        <div class="gsel"><label>שעה</label><input id="eTime" type="time" value="${esc(ev.time || '')}"><span class="unit">לא חובה</span></div>
        ${noteBox(ev)}`,
      read(ev) {
        ev.title = val('#eTitle'); ev.date = val('#eDate'); ev.time = val('#eTime'); ev.note = val('#eNote');
        return !ev.title ? 'חסרה כותרת' : !ev.date ? 'חסר תאריך' : '';
      },
    }),
    birthday: {
      label: 'יום הולדת', plural: 'ימי הולדת', icon: '🎂', color: '#8E24AA',
      hebText: ev => `${Heb.gematria(ev.hd)} ${monthLabel(ev.hm)}`,
      short: ev => { const t = todayIso(), y = hebYearOf(t); let a = ev.hy ? y - ev.hy : 0; if (a > 0 && hebIso(ev.hm, ev.hd, y) < t) a++; return '🎂 ' + (ev.name || '') + (a > 0 ? ' ' + a : ''); },
      // "יום הולדת 25 למשה" — הגיל שהוא נהיה (כשידועה שנת הלידה)
      title(ev, hy) { const age = ev.hy && hy ? hy - ev.hy : 0; return age > 0 ? `יום הולדת ${age} ל${ev.name || ''}` : `יום הולדת ל${ev.name || ''}`; },
      nextAge(ev) { if (!ev.hy) return 0; const o = this.occ(ev); return o.length ? o[0].y - ev.hy : 0; },
      on(ev, dk, h) {
        if (ev.hy && h.y < ev.hy) return null;
        return hebIso(ev.hm, ev.hd, h.y) === dk ? { title: this.title(ev, h.y), sub: [this.hebText(ev), ev.note].filter(Boolean).join(' · ') } : null;
      },
      occ(ev) {
        const out = [], y0 = hebYearOf(todayIso()), t = todayIso();
        for (let y = y0; y < y0 + YEARS_AHEAD; y++) {
          if (ev.hy && y < ev.hy) continue;
          const d = hebIso(ev.hm, ev.hd, y); if (d < t) continue;
          out.push({ d, y, t: '🎂 ' + this.title(ev, y), x: [this.hebText(ev) + ' ' + Heb.gematria(y % 1000), ev.note].filter(Boolean).join('\n'), tm: '' });
        }
        return out;
      },
      next(ev) { const o = this.occ(ev); return o.length ? o[0].d : ''; },
      form(ev) {
        const days = Array.from({ length: 30 }, (_, i) => `<option value="${i + 1}" ${ev.hd === i + 1 ? 'selected' : ''}>${Heb.gematria(i + 1)}</option>`).join('');
        const months = HEB_MONTHS.map(([k, n]) => `<option value="${k}" ${ev.hm === k ? 'selected' : ''}>${n}</option>`).join('');
        return `
        <div class="gsel"><label>שם</label><input id="eName" type="text" value="${esc(ev.name || '')}">${native() ? '<button class="btn sm pick" id="ePick">אנשי קשר</button>' : ''}</div>
        <div class="gsel"><label>תאריך עברי</label><button class="btn hwBtn" id="eWheel" type="button"></button></div>
        <div hidden><select id="eHd">${days}</select><select id="eHm">${months}</select><input id="eHy" type="number" value="${ev.hy || ''}"></div>
        <p class="hint hwPrev" id="ePrev"></p>
        <h4 class="fh">או לפי התאריך הלועזי — יומר לעברי, וכל שנה יחושב מחדש</h4>
        <div class="gsel"><label>לועזי</label><input id="eG" type="date"></div>
        <div class="optrow"><div>נולד אחרי השקיעה<small>התאריך העברי הוא של היום שאחרי</small></div><label class="sw"><input type="checkbox" id="eNight"><span></span></label></div>
        <div class="optrow" id="eCRow" ${ev.contact ? '' : 'hidden'}><div>לרשום את התאריך העברי בהערות של איש הקשר<small id="eCName">${esc(ev.contact ? ev.contact.name : '')}</small></div>
          <label class="sw"><input type="checkbox" id="eToC" ${ev.toContact ? 'checked' : ''}><span></span></label></div>
        ${noteBox(ev)}`;
      },
      bind(ev) {
        const show = () => {
          const d = +val('#eHd'), m = val('#eHm'), y = +val('#eHy');
          $('#eWheel').textContent = '📅 ' + `${Heb.gematria(d)} ${monthLabel(m)}${y ? ' ' + Heb.gematria(y % 1000) : ''}`;
          $('#ePrev').textContent = bdayPreview(d, m, y || null);
        };
        const calc = () => {
          const g = val('#eG'); if (!g) return;
          const d = addDays(parseIso(g), $('#eNight').checked ? 1 : 0), h = Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate());
          $('#eHd').value = h.d; $('#eHm').value = codeOf(h); $('#eHy').value = h.y; show();
        };
        ev._calc = calc;
        $('#eG').onchange = calc; $('#eG').oninput = calc; $('#eNight').onchange = calc;
        $('#eWheel').onclick = () => hebWheel({ d: +val('#eHd'), m: val('#eHm'), y: +val('#eHy') || 0 }, r => {
          $('#eHd').value = r.d; $('#eHm').value = r.m; $('#eHy').value = r.y || ''; $('#eG').value = ''; show();
        });
        show();
        if ($('#ePick')) $('#ePick').onclick = () => {
          window.__contact = c => {
            if (!$('#eName')) return;
            if (!c) return;                                   // בוטל
            if (!c.name) { toast('לא הצלחתי לקרוא את איש הקשר — צריך לאשר לאפליקציה גישה לאנשי הקשר', 4500); return; }
            $('#eName').value = c.name; ev.contact = { name: c.name, uri: c.uri };
            $('#eCRow').hidden = false; $('#eCName').textContent = c.name; $('#eToC').checked = true;
            if (/^\d{4}-\d{2}-\d{2}$/.test(c.bday || '')) { $('#eG').value = c.bday; calc(); toast('התאריך העברי חושב מיום ההולדת הלועזי של איש הקשר'); }
          };
          // קודם הרשאה לאנשי הקשר (בשיאומי בלעדיה אי אפשר לקרוא את השם), ואז הבורר — גם אם לא אושרה, מנסים
          withPerm('contacts', () => { try { native().pickContact(); } catch (e) { toast('לא ניתן לפתוח את אנשי הקשר'); } });
        };
      },
      read(ev) {
        if (val('#eG') && ev._calc) ev._calc();             // תאריך לועזי שהוקלד — הופך לעברי גם אם לא יצאו מהשדה
        delete ev._calc;
        ev.name = val('#eName'); ev.hd = +val('#eHd'); ev.hm = val('#eHm'); ev.note = val('#eNote');
        const y = +val('#eHy'); ev.hy = y >= 5600 && y <= 6000 ? y : null;
        ev.toContact = !!(ev.contact && $('#eToC') && $('#eToC').checked);
        return !ev.name ? 'חסר שם' : (!ev.hd || !ev.hm) ? 'חסר תאריך עברי' : '';
      },
      seed(ev, dk) { const d = parseIso(dk), h = Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate()); ev.hd = h.d; ev.hm = codeOf(h); },
      after(ev) { if (ev.toContact && ev.contact && native()) writeContact(ev); },
    },
  };

  /* --- קטגוריות שהמשתמש מגדיר (שם, אייקון, צבע, שדות, חוזר כל שנה) --- */
  const yearlyMix = {                                       // חוזר כל שנה לפי התאריך העברי של התאריך שנבחר
    on(ev, dk, h) {
      if (!ev.hm || (ev.hy && h.y < ev.hy)) return null;
      return hebIso(ev.hm, ev.hd, h.y) === dk ? { title: this.title(ev), sub: this.sub(ev) } : null;
    },
    occ(ev) {
      const out = [], y0 = hebYearOf(todayIso()), t = todayIso(); if (!ev.hm) return out;
      for (let y = y0; y < y0 + YEARS_AHEAD; y++) {
        if (ev.hy && y < ev.hy) continue;
        const d = hebIso(ev.hm, ev.hd, y); if (d < t) continue;
        out.push({ d, y, t: this.title(ev), x: this.desc(ev), tm: ev.time || '' });
      }
      return out;
    },
    next(ev) { const o = this.occ(ev); return o.length ? o[0].d : ''; },
  };
  const FTYPES = { text: 'טקסט', num: 'מספר', money: 'סכום ₪', phone: 'טלפון' };
  const fmtVal = (f, v) => f.type === 'money' && v !== '' && isFinite(+v) ? (+v).toLocaleString('he-IL') + ' ₪' : v;
  function customCat(def) {
    const fields = def.fields || [];
    const vals = ev => fields.map(f => [f, (ev.f || {})[f.id]]).filter(([, v]) => v != null && v !== '');
    return Object.assign({}, def.yearly ? yearlyMix : dated, {
      custom: true, def,
      label: def.name, plural: def.name, icon: def.icon || '🏷', color: def.color || '#546E7A',
      title: ev => ev.title || '',
      short: ev => (def.icon ? def.icon + ' ' : '') + (ev.title || ''),
      sub: ev => [ev.time, ...vals(ev).slice(0, 2).map(([f, v]) => fmtVal(f, v))].filter(Boolean).join(' · '),
      desc: ev => vals(ev).map(([f, v]) => `${f.name}: ${fmtVal(f, v)}`).concat(ev.note ? [ev.note] : []).join('\n'),
      form: ev => `
        <div class="gsel"><label>כותרת</label><input id="eTitle" type="text" value="${esc(ev.title || '')}"></div>
        <div class="gsel"><label>תאריך</label><input id="eDate" type="date" value="${esc(ev.date || '')}"></div>
        ${def.yearly ? '<p class="hint" style="margin:0">חוזר כל שנה באותו תאריך עברי.</p>' : ''}
        <div class="gsel"><label>שעה</label><input id="eTime" type="time" value="${esc(ev.time || '')}"><span class="unit">לא חובה</span></div>
        ${fields.map(f => `<div class="gsel w"><label>${esc(f.name)}</label><input data-f="${esc(f.id)}" type="${f.type === 'num' || f.type === 'money' ? 'number' : f.type === 'phone' ? 'tel' : 'text'}" ${f.type === 'num' || f.type === 'money' ? 'inputmode="decimal"' : ''} value="${esc((ev.f || {})[f.id] || '')}">${f.type === 'money' ? '<span class="unit">₪</span>' : ''}</div>`).join('')}
        ${noteBox(ev)}`,
      read(ev) {
        ev.title = val('#eTitle'); ev.date = val('#eDate'); ev.time = val('#eTime'); ev.note = val('#eNote');
        ev.f = {}; $$('#sheetBody input[data-f]').forEach(i => { if (i.value.trim()) ev.f[i.dataset.f] = i.value.trim(); });
        if (def.yearly && ev.date) { const d = parseIso(ev.date), h = Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate()); ev.hm = codeOf(h); ev.hd = h.d; ev.hy = h.y; }
        return !ev.title ? 'חסרה כותרת' : !ev.date ? 'חסר תאריך' : '';
      },
    });
  }
  function registerCustom() {
    for (const k of Object.keys(CATS)) if (CATS[k].custom) delete CATS[k];
    for (const def of S.customCats || []) CATS[def.id] = customCat(def);
  }
  async function saveCustom() { await DB.kvSet('customcats', S.customCats); registerCustom(); changed(); }

  const PALETTE = ['#1E88E5', '#8E24AA', '#43A047', '#E53935', '#FB8C00', '#00897B', '#6D4C41', '#3949AB', '#D81B60', '#7CB342', '#546E7A', '#B8860B'];
  function openCatEditor(id) {
    const old = (S.customCats || []).find(c => c.id === id);
    const cur = old ? JSON.parse(JSON.stringify(old)) : { id: 'c' + Date.now().toString(36), name: '', icon: '🏷', color: PALETTE[(S.customCats || []).length % PALETTE.length], yearly: false, fields: [] };
    const body = $('#sheetBody'); body.onclick = null;
    const readForm = () => {
      cur.name = val('#cName'); cur.icon = val('#cIcon').slice(0, 4) || '🏷'; cur.yearly = $('#cYearly').checked;
      cur.fields = $$('#cFields .cf').map(r => ({ id: r.dataset.id, name: r.querySelector('.cfn').value.trim(), type: r.querySelector('.cft').value })).filter(f => f.name);
    };
    const draw = () => {
      const used = S.events.filter(e => e.cat === cur.id).length;
      body.innerHTML = `<h3>${old ? 'עריכת קטגוריה' : 'קטגוריה חדשה'}</h3>
        <div class="gsel"><label>שם</label><input id="cName" type="text" placeholder="למשל: שיעור, סעודה, תשלום" value="${esc(cur.name)}"></div>
        <div class="gsel"><label>אייקון</label><input id="cIcon" type="text" value="${esc(cur.icon)}" style="max-width:80px;text-align:center"></div>
        <div class="gsel"><label>צבע</label><div class="pal">${PALETTE.map(c => `<button class="sw-c ${c === cur.color ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="צבע"></button>`).join('')}</div></div>
        <div class="optrow"><div>חוזר כל שנה<small>לפי התאריך העברי (כמו יום הולדת או יארצייט)</small></div><label class="sw"><input type="checkbox" id="cYearly" ${cur.yearly ? 'checked' : ''}><span></span></label></div>
        <h4 class="fh">שדות</h4>
        <p class="hint" style="margin:0">לכל אירוע בקטגוריה יש כותרת, תאריך, שעה והערות. כאן מוסיפים שדות משלך.</p>
        <div id="cFields">${cur.fields.map(f => `<div class="cf" data-id="${esc(f.id)}"><input class="cfn" type="text" placeholder="שם השדה" value="${esc(f.name)}">
          <select class="cft">${Object.entries(FTYPES).map(([k, n]) => `<option value="${k}" ${k === f.type ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="dl" data-rm="${esc(f.id)}" aria-label="הסר">✕</button></div>`).join('')}</div>
        <button class="btn sm" id="cAddF" style="flex:none;align-self:flex-start">➕ הוסף שדה</button>
        <div class="gact" style="margin-top:12px"><button class="btn" id="cCancel">ביטול</button>${old ? `<button class="btn" id="cDel" style="color:#d33">מחק</button>` : ''}<button class="btn primary go" id="cSave">שמור</button></div>
        ${old && used ? `<p class="hint">יש ${used} אירועים בקטגוריה הזאת.</p>` : ''}`;
      body.querySelector('.pal').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; cur.color = b.dataset.c; $$('.pal .sw-c').forEach(x => x.classList.toggle('on', x === b)); };
      $('#cAddF').onclick = () => { readForm(); cur.fields.push({ id: 'f' + Date.now().toString(36), name: '', type: 'text' }); draw(); const l = $$('#cFields .cfn'); if (l.length) l[l.length - 1].focus(); };
      $('#cFields').onclick = e => { const b = e.target.closest('[data-rm]'); if (!b) return; readForm(); cur.fields = cur.fields.filter(f => f.id !== b.dataset.rm); draw(); };
      $('#cCancel').onclick = closeSheet;
      if ($('#cDel')) $('#cDel').onclick = async e => {
        if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = used ? `בטוח? גם ${used} האירועים יימחקו` : 'בטוח? מחק'; return; }
        for (const ev of S.events.filter(x => x.cat === cur.id)) { try { await DB.evDel(ev.id); } catch (err) {} }
        S.events = S.events.filter(x => x.cat !== cur.id);
        S.customCats = (S.customCats || []).filter(c => c.id !== cur.id);
        await saveCustom(); closeSheet(); toast('הקטגוריה נמחקה');
      };
      $('#cSave').onclick = async () => {
        readForm(); if (!cur.name) { toast('חסר שם לקטגוריה'); return; }
        S.customCats = S.customCats || [];
        const i = S.customCats.findIndex(c => c.id === cur.id);
        if (i >= 0) S.customCats[i] = cur; else S.customCats.push(cur);
        if (cur.yearly) for (const ev of S.events.filter(x => x.cat === cur.id && x.date && !x.hm)) {   // אירועים קיימים שהפכו לשנתיים
          const d = parseIso(ev.date), h = Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate()); ev.hm = codeOf(h); ev.hd = h.d; ev.hy = h.y; DB.evPut(ev);
        }
        await saveCustom(); closeSheet(); toast('הקטגוריה נשמרה');
      };
    };
    $('#sheet').hidden = false; draw();
  }

  /* --- נתונים --- */
  async function load() {
    try { S.customCats = (await DB.kvGet('customcats')) || []; } catch (e) { S.customCats = []; }
    registerCustom();
    try { S.events = (await DB.evAll()) || []; } catch (e) { S.events = []; }
    setTimeout(() => { try { cleanContactsOnce(false); } catch (e) {} }, 2500);
    try { const g = await DB.kvGet('gsync'); if (g) S.gsync = Object.assign({ calId: '', cats: {} }, g); } catch (e) {}
  }
  function on(dk) {
    if (!S.events.length) return [];
    const d = parseIso(dk), h = Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate()), out = [];
    for (const ev of S.events) { const c = CATS[ev.cat]; if (!c) continue; const o = c.on(ev, dk, h); if (o) out.push(Object.assign({ ev, c }, o)); }
    return out.sort((a, b) => (a.ev.time || '').localeCompare(b.ev.time || ''));
  }
  const has = dk => on(dk).length > 0;
  function corpus() {
    const out = [];
    for (const ev of S.events) { const c = CATS[ev.cat]; if (!c) continue; for (const o of c.occ(ev)) out.push({ dk: o.d, text: `${c.label}: ${o.t}${o.x ? ' · ' + o.x.replace(/\n/g, ' · ') : ''}` }); }
    return out;
  }
  function changed() {
    if (S.cal) { S.cal._corpus = null; render(); }
    queueSync();
    try { planReminders(); } catch (e) {}
  }

  /* --- תצוגה במסך "יום" --- */
  function renderDay(dk) {
    const box = $('#evList'); if (!box) return;
    box.innerHTML = on(dk).map(o => `<button class="evrow" data-id="${esc(o.ev.id)}"><i>${o.c.icon}</i><span><b>${esc(o.title)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span></button>`).join('');
    box.onclick = e => { const b = e.target.closest('[data-id]'); if (b) openEdit(S.events.find(x => x.id === b.dataset.id)); };
    $('#evAdd').onclick = () => openEdit(null, dk);
  }

  /* --- עריכה --- */
  // extra: { html, bind() } — תוכן שמוצג מעל הטופס (למשל מה כבר יש באותו יום)
  function openEdit(ev, dk, extra) {
    const isNew = !ev, seedDk = dk || todayIso();
    const fresh = cat => { const e = { id: newId(), cat, date: seedDk }; if (CATS[cat].seed) CATS[cat].seed(e, seedDk); return e; };
    let cur = ev ? JSON.parse(JSON.stringify(ev)) : fresh('event');
    const body = $('#sheetBody'); body.onclick = null;
    const draw = () => {
      const c = CATS[cur.cat];
      body.innerHTML = (extra && extra.html ? extra.html : '') + `<h3>${c.icon} ${isNew ? c.label + ' — הוספה' : c.label + ' — עריכה'}</h3>
        ${isNew ? `<div class="gsel"><label>סוג</label><select id="eCat">${Object.entries(CATS).map(([k, x]) => `<option value="${k}" ${k === cur.cat ? 'selected' : ''}>${x.icon} ${x.label}</option>`).join('')}</select></div>` : ''}
        ${c.form(cur)}
        ${alertField(cur)}
        <p class="hint" style="margin:0">אירוע בלי שעה — ההתראה לפי השעה שבהגדרות (${esc((S.opts && S.opts.evAllDay) || '09:00')}).</p>
        <div class="gact" style="margin-top:12px"><button class="btn" id="eCancel">ביטול</button>${isNew ? '' : '<button class="btn" id="eDel" style="color:#d33">מחק</button>'}<button class="btn primary go" id="eSave">שמור</button></div>`;
      if ($('#eCat')) $('#eCat').onchange = e => { cur = Object.assign(fresh(e.target.value), { id: cur.id }); draw(); };
      if (c.bind) c.bind(cur);
      if (extra && extra.bind) extra.bind();
      $('#eCancel').onclick = closeSheet;
      if ($('#eDel')) $('#eDel').onclick = async e => {
        if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'בטוח? מחק'; return; }   // ב-WebView אין confirm
        S.events = S.events.filter(x => x.id !== cur.id);
        try { await DB.evDel(cur.id); } catch (err) { toast('המחיקה נכשלה'); }
        closeSheet(); changed();
      };
      $('#eSave').onclick = async () => {
        const err = c.read(cur); if (err) { toast(err); return; }
        readAlert(cur);
        const i = S.events.findIndex(x => x.id === cur.id);
        if (i >= 0) S.events[i] = cur; else S.events.push(cur);
        try { await DB.evPut(cur); } catch (e) { toast('השמירה נכשלה'); return; }
        closeSheet(); changed(); toast('נשמר'); afterSave(cur);
        if (c.after) c.after(cur);
      };
    };
    $('#sheet').hidden = false; draw();
  }

  /* --- רשימת כל האירועים (מהתפריט) --- */
  function openList() {
    const body = $('#sheetBody'); body.onclick = null;
    const fmtD = d => d ? d.split('-').reverse().join('/') : '';
    const rows = S.events.map(ev => ({ ev, c: CATS[ev.cat] })).filter(x => x.c).map(x => Object.assign(x, { nx: x.c.next(x.ev) }))
      .sort((a, b) => (a.nx || '9').localeCompare(b.nx || '9'));
    body.innerHTML = `<h3>📌 אירועים וימי הולדת</h3>
      <div class="evall">${rows.map(r => `<button class="evrow" data-id="${esc(r.ev.id)}"><i>${r.c.icon}</i><span><b>${esc(r.c.title(r.ev))}</b><small>${esc([r.c.hebText ? r.c.hebText(r.ev) : '', fmtD(r.nx)].filter(Boolean).join(' · '))}</small></span></button>`).join('') || '<div class="muted">אין אירועים עדיין</div>'}</div>
      <div class="gact" style="margin-top:12px"><button class="btn" id="lClose">סגור</button><button class="btn primary go" id="lAdd">➕ הוסף</button></div>`;
    $('#sheet').hidden = false;
    $('#lClose').onclick = closeSheet;
    $('#lAdd').onclick = () => openEdit(null, S.cal ? iso(dayDate(S.cal.weeks[S.week], S.day)) : todayIso());
    body.querySelector('.evall').onclick = e => { const b = e.target.closest('[data-id]'); if (b) openEdit(S.events.find(x => x.id === b.dataset.id)); };
  }

  /* --- הרשאות (התשובה חוזרת מאנדרואיד דרך window.__perm) --- */
  const permWait = {};
  window.__perm = (kind, ok) => { const f = permWait[kind]; delete permWait[kind]; if (f) f(!!ok); };
  function withPerm(kind, fn) {
    const n = native(); if (!n) return fn(false);
    if (n.hasPerm(kind)) return fn(true);
    permWait[kind] = fn; n.requestPerm(kind);
  }

  /* --- אנשי קשר --- */
  // ניקוי חד-פעמי: גרסה קודמת שמרה את התאריך העברי כ"אירוע" באיש הקשר, וגוגל הציג אותו כל שנה באותו תאריך לועזי
  function cleanContactsOnce(force) {
    const n = native(); if (!n || typeof n.clearContactHebEvents !== 'function') return;
    let done = false; try { done = localStorage.getItem('ctClean1') === '1'; } catch (e) {}
    if (done && !force) return;
    if (!n.hasPerm('contacts')) { if (force) withPerm('contacts', ok => { if (ok) cleanContactsOnce(true); }); return; }
    const k = n.clearContactHebEvents();
    try { localStorage.setItem('ctClean1', '1'); } catch (e) {}
    if (k > 0) toast(`הוסרו ${k} תאריכים עבריים ישנים מאנשי הקשר (בגוגל הם הופיעו בתאריך לועזי קבוע). ימי ההולדת עצמם נשארים ביומן.`, 6000);
    else if (force) toast(k === 0 ? 'אין מה לנקות — אנשי הקשר נקיים' : 'הניקוי נכשל', 3500);
    // התאריך העברי עובר להערות של איש הקשר
    for (const ev of S.events) if (ev.cat === 'birthday' && ev.toContact && ev.contact) writeContact(ev, true);
  }
  function writeContact(ev, quiet) {
    withPerm('contacts', ok => {
      if (!ok) { toast('אין הרשאה לאנשי הקשר — התאריך לא נרשם באיש הקשר', 4000); return; }
      const c = CATS.birthday;
      const date = ev.hy ? hebIso(ev.hm, ev.hd, ev.hy) : (c.next(ev) || todayIso());
      let r = 'err'; try { r = native().setContactHebBirthday(ev.contact.uri, `${CONTACT_LABEL}: ${c.hebText(ev)}${ev.hy ? ' ' + Heb.gematria(ev.hy % 1000) : ''}`, date); } catch (e) {}
      if (quiet) return;
      toast(r === 'ok' ? `התאריך העברי נרשם אצל ${ev.contact.name}` : 'לא הצלחתי לרשום את התאריך באיש הקשר', 3500);
    });
  }

  /* --- שיתוף עם יומן גוגל (דרך היומן של הטלפון) --- */
  // קטגוריה שלא נקבעה = משותפת (חוץ מהערות אישיות) — כך גם קטגוריה חדשה, כמו חתונות, עוברת לגוגל בלי לזכור להדליק
  const catOn = k => (S.gsync.cats[k] !== undefined ? !!S.gsync.cats[k] : k !== 'note');
  const syncCats = () => [['note', 'הערות אישיות', '📝']].concat(Object.entries(CATS).map(([k, c]) => [k, c.plural, c.icon]));
  function calItems() {
    const out = [];
    if (catOn('note')) for (const [dk, t] of Object.entries(S.notes)) out.push({ k: 'note:' + dk, t: '📝 ' + String(t).split('\n')[0].slice(0, 60), x: t, d: dk, tm: '' });
    for (const ev of S.events) {
      const c = CATS[ev.cat]; if (!c || !catOn(ev.cat)) continue;
      for (const o of c.occ(ev)) out.push({ k: ev.id + (o.y ? ':' + o.y : ''), t: o.t, x: o.x || '', d: o.d, tm: o.tm || '' });
    }
    return out;
  }
  let syncT = null, syncManual = false, syncAfterSave = null;
  function queueSync() { clearTimeout(syncT); syncT = setTimeout(() => sync(false), 1500); }
  // אחרי שמירת אירוע: אומרים למשתמש אם הוא עבר ליומן גוגל, ואם לא — למה
  function afterSave(ev) {
    const n = native(), g = S.gsync; if (!n) return;
    const why = !g.calId ? 'לא נבחר יומן גוגל (הגדרות ⚙ ← גוגל)' : !n.hasPerm('calendar') ? 'אין לאפליקציה גישה ליומן (הגדרות ⚙ ← גוגל)'
      : !catOn(ev.cat) ? `השיתוף של "${(CATS[ev.cat] || {}).plural || ''}" כבוי בהגדרות` : '';
    if (why) { setTimeout(() => toast('לא נשלח ליומן גוגל: ' + why, 4500), 700); return; }
    syncAfterSave = ev; clearTimeout(syncT); syncT = setTimeout(() => sync(false), 300);
  }
  function sync(manual) {
    const n = native(), g = S.gsync; if (!n) return;
    if (!g.calId) { if (manual) toast('צריך לבחור יומן קודם'); return; }
    if (!n.hasPerm('calendar')) { if (manual) toast('אין הרשאה ליומן'); return; }
    syncManual = manual;
    try { n.sync(String(g.calId), JSON.stringify(calItems())); } catch (e) { console.error(e); }
  }
  window.__calSync = r => {
    const g = S.gsync;
    if (r && r.ok) {
      g.last = { at: Date.now(), n: r.total }; DB.kvSet('gsync', g);
      if (syncManual) toast(`היומן עודכן: ${r.added} נוספו, ${r.updated} עודכנו, ${r.removed} הוסרו`, 3500);
      else if (syncAfterSave) toast('נשלח ליומן גוגל ✓', 2500);
    }
    else if (syncManual || syncAfterSave || (r && r.err === 'perm')) toast('העדכון ליומן נכשל' + (r && r.err === 'perm' ? ' — אין הרשאה' : ''), 4000);
    syncManual = false; syncAfterSave = null;
    const e = $('#sInfo'); if (e) e.textContent = statusText();
  };
  function statusText() {
    const l = S.gsync.last; if (!l) return '';
    const d = new Date(l.at);
    return `עדכון אחרון: ${d.getDate()}/${d.getMonth() + 1} ${d.getHours()}:${pad(d.getMinutes())} · ${l.n} פריטים ביומן`;
  }
  // box: מכולה בדף ההגדרות (בלי כפתור סגור); בלעדיה — בחלון
  function openSync(box) {
    const inline = !!box, body = box || $('#sheetBody'), n = native(), g = S.gsync; body.onclick = null;
    const save = () => DB.kvSet('gsync', g);
    const draw = () => {
      const perm = !!(n && n.hasPerm('calendar'));
      let cals = []; if (perm) { try { cals = JSON.parse(n.calendars()) || []; } catch (e) {} }
      const cperm = !!(n && n.hasPerm('contacts'));
      body.innerHTML = `${inline ? '' : '<h3>📅 שיתוף עם יומן גוגל</h3>'}
        <p class="hint">מה שתסמן כאן נכתב אוטומטית ליומן של הטלפון, והטלפון מסנכרן אותו לחשבון הגוגל שלך. ימי הולדת עבריים נכתבים ל-${YEARS_AHEAD} השנים הקרובות, כל שנה בתאריך הלועזי שלה.</p>
        ${!n ? '<p class="hint"><b>זמין רק באפליקציית האנדרואיד.</b></p>' : !perm ? '<button class="btn primary" id="sPerm" style="width:100%;margin-bottom:10px">אפשר גישה ליומן</button>' : `
        <div class="gsel"><label>יומן</label><select id="sCal"><option value="">— בחר יומן —</option>${cals.map(c => `<option value="${esc(c.id)}" ${String(c.id) === String(g.calId) ? 'selected' : ''}>${esc(c.name)}${c.account && c.account !== c.name ? ' (' + esc(c.account) + ')' : ''}</option>`).join('')}</select></div>
        ${cals.length ? '' : '<p class="hint">לא נמצא יומן שאפשר לכתוב אליו. צריך לחבר חשבון גוגל בהגדרות הטלפון ולהפעיל בו סנכרון יומן.</p>'}
        ${syncCats().map(([k, name, ic]) => `<div class="optrow"><div>${ic} ${esc(name)}</div><label class="sw"><input type="checkbox" data-cat="${k}" ${catOn(k) ? 'checked' : ''}><span></span></label></div>`).join('')}
        <div class="ginfo" id="sInfo">${esc(statusText())}</div>`}
        <div class="gact" style="margin-top:12px">${inline ? '' : '<button class="btn" id="sClose">סגור</button>'}${perm ? '<button class="btn" id="sClear" style="color:#d33">הסר הכל מהיומן</button><button class="btn primary go" id="sNow">עדכן עכשיו</button>' : ''}</div>
        ${n ? `<div class="optrow" style="margin-top:10px"><div>👥 אנשי קשר<small>${cperm ? 'יש גישה — אפשר לבחור ימי הולדת מאנשי הקשר ולרשום בהם תאריך עברי' : 'אין גישה עדיין'}</small></div>
          ${cperm ? '<span class="ok">✓</span>' : '<button class="btn sm" id="sCPerm">אפשר גישה</button>'}</div>
        <button class="mitem" id="sCClean">🧹 נקה מאנשי הקשר תאריכים עבריים ישנים (מגרסה קודמת)</button>` : ''}`;
      if ($('#sClose')) $('#sClose').onclick = closeSheet;
      if ($('#sCClean')) $('#sCClean').onclick = () => cleanContactsOnce(true);
      if ($('#sCPerm')) $('#sCPerm').onclick = () => withPerm('contacts', ok => { if (!ok) toast('לא ניתנה הרשאה לאנשי הקשר'); draw(); });
      if ($('#sPerm')) $('#sPerm').onclick = () => withPerm('calendar', ok => { if (!ok) toast('לא ניתנה הרשאה ליומן'); draw(); });
      if ($('#sCal')) $('#sCal').onchange = e => { g.calId = e.target.value; save(); if (g.calId) sync(true); };
      body.querySelectorAll('input[data-cat]').forEach(cb => cb.onchange = () => { g.cats[cb.dataset.cat] = cb.checked; save(); sync(true); });
      if ($('#sNow')) $('#sNow').onclick = () => sync(true);
      if ($('#sClear')) $('#sClear').onclick = e => {
        if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'בטוח? הסר'; return; }
        let r = -1; try { r = n.clear(); } catch (err) {}
        g.cats = {}; g.last = null; save(); draw();
        toast(r >= 0 ? `הוסרו ${r} פריטים מהיומן, והשיתוף כובה` : 'ההסרה נכשלה', 3500);
      };
    };
    if (!inline) $('#sheet').hidden = false;
    draw();
  }

  // בחירת איש קשר (עם בקשת הרשאה) — לשימוש גם מדף ההגדרות
  function pickContact(cb) {
    window.__contact = c => {
      if (!c) return;
      if (!c.name) { toast('לא הצלחתי לקרוא את איש הקשר — צריך לאשר לאפליקציה גישה לאנשי הקשר', 4500); return; }
      cb(c);
    };
    withPerm('contacts', () => { try { native().pickContact(); } catch (e) { toast('לא ניתן לפתוח את אנשי הקשר'); } });
  }
  const hasContacts = () => !!native();
  return { hebWheel, bdayPreview, HEB_MONTHS, pickContact, hasContacts, newId, writeContact, openCatEditor, registerCustom, ALERTS, alertLabel, alertDefault, alertOptions, CATS, load, on, has, corpus, renderDay, openEdit, openList, openSync, queueSync, sync, changed, hebIso, monthIn, codeOf };
})();
