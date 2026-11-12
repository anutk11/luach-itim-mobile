'use strict';
/* ===== חגים, מועדים, צומות וראשי חודשים — מחושבים מהתאריך העברי (לא תלוי בנתוני הלוח) =====
   k: hol = חג (יום טוב) · minor = מועד / חול המועד / חנוכה ופורים · fast = צום · rc = ראש חודש */
const Hol = (() => {
  const KINDS = {
    hol:   { label: 'חגים',         color: '#C62828' },
    minor: { label: 'מועדים',       color: '#E07B00' },
    fast:  { label: 'צומות',        color: '#6D4C41' },
    rc:    { label: 'ראשי חודשים',  color: '#00897B' },
  };
  const g = n => Heb.gematria(n);

  // d: Date; il: בארץ ישראל (יום טוב אחד)
  function of(d, il) {
    const h = Heb.fromGreg(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const y = h.y, m = h.m, x = h.d, dow = d.getDay(), leap = Heb.isLeap(y), out = [];
    const add = (t, k, sh) => out.push({ t, k, s: sh || t });

    if (x === 30) {
      const n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), hn = Heb.fromGreg(n.getFullYear(), n.getMonth() + 1, n.getDate());
      add('ראש חודש ' + Heb.monthName(hn.y, hn.m), 'rc', 'ר״ח');
    }
    if (x === 1 && m !== 7) add('ראש חודש ' + Heb.monthName(y, m), 'rc', 'ר״ח');

    switch (m) {
      case 7:                                                             // תשרי
        if (x === 1 || x === 2) add('ראש השנה', 'hol');
        if ((x === 3 && dow !== 6) || (x === 4 && dow === 0)) add('צום גדליה', 'fast');
        if (x === 9) add('ערב יום הכיפורים', 'minor', 'עיוה״כ');
        if (x === 10) add('יום הכיפורים', 'hol', 'יוה״כ');
        if (x === 14) add('ערב סוכות', 'minor');
        if (x === 15) add('סוכות', 'hol');
        if (x === 16) add(il ? 'חול המועד סוכות' : 'סוכות (יום ב׳)', il ? 'minor' : 'hol', il ? 'חוה״מ' : 'סוכות ב׳');
        if (x >= 17 && x <= 20) add('חול המועד סוכות', 'minor', 'חוה״מ');
        if (x === 21) add('הושענא רבה', 'minor');
        if (x === 22) add(il ? 'שמיני עצרת · שמחת תורה' : 'שמיני עצרת', 'hol', 'שמ״ע');
        if (x === 23 && !il) add('שמחת תורה', 'hol');
        break;
      case 9:                                                             // כסלו
        if (x >= 25) add(`חנוכה · נר ${g(x - 24)}`, 'minor', `חנוכה ${g(x - 24)}`);
        break;
      case 10: {                                                          // טבת
        const n = Heb.monthLen(y, 9) - 24 + x;                            // היום בחנוכה
        if (n <= 8) add(n === 8 ? 'זאת חנוכה' : `חנוכה · נר ${g(n)}`, 'minor', n === 8 ? 'זאת חנוכה' : `חנוכה ${g(n)}`);
        if (x === 10) add('עשרה בטבת', 'fast');
        break;
      }
      case 11:                                                            // שבט
        if (x === 15) add('ט״ו בשבט', 'minor');
        break;
      case 12: case 13: {                                                 // אדר / אדר ב׳
        const purimMonth = leap ? 13 : 12;
        if (m === purimMonth) {
          if ((x === 13 && dow !== 6) || (x === 11 && dow === 4)) add('תענית אסתר', 'fast');
          if (x === 14) add('פורים', 'minor');
          if (x === 15) add('שושן פורים', 'minor');
        } else {
          if (x === 14) add('פורים קטן', 'minor');
          if (x === 15) add('שושן פורים קטן', 'minor');
        }
        break;
      }
      case 1:                                                             // ניסן
        if (x === 14) add('ערב פסח', 'minor');
        if (x === 15) add('פסח', 'hol');
        if (x === 16) add(il ? 'חול המועד פסח' : 'פסח (יום ב׳)', il ? 'minor' : 'hol', il ? 'חוה״מ' : 'פסח ב׳');
        if (x >= 17 && x <= 20) add('חול המועד פסח', 'minor', 'חוה״מ');
        if (x === 21) add('שביעי של פסח', 'hol', 'שביעי פסח');
        if (x === 22 && !il) add('אחרון של פסח', 'hol');
        break;
      case 2:                                                             // אייר
        if (x === 14) add('פסח שני', 'minor');
        if (x === 18) add('ל״ג בעומר', 'minor');
        break;
      case 3:                                                             // סיוון
        if (x === 5) add('ערב שבועות', 'minor');
        if (x === 6) add('שבועות', 'hol');
        if (x === 7 && !il) add('שבועות (יום ב׳)', 'hol');
        break;
      case 4:                                                             // תמוז
        if ((x === 17 && dow !== 6) || (x === 18 && dow === 0)) add('שבעה עשר בתמוז', 'fast', 'י״ז בתמוז');
        break;
      case 5:                                                             // אב
        if ((x === 9 && dow !== 6) || (x === 10 && dow === 0)) add('תשעה באב', 'fast');
        if (x === 15) add('ט״ו באב', 'minor');
        break;
      case 6:                                                             // אלול
        if (x === 29) add('ערב ראש השנה', 'minor');
        break;
    }
    const rank = { hol: 0, fast: 1, minor: 2, rc: 3 };
    return out.sort((a, b) => rank[a.k] - rank[b.k]);
  }
  return { of, KINDS };
})();
