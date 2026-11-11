// המרת תאריך לועזי↔עברי (אותו אלגוריתם כמו hebdate.py בתוכנה)
const Heb = (() => {
  const EPOCH = -1373427;
  const isLeap = y => (7 * y + 1) % 19 < 7;
  const elapsed = y => {
    const months = Math.floor((235 * y - 234) / 19);
    const parts = 12084 + 13753 * months;
    const day = 29 * months + Math.floor(parts / 25920);
    return (3 * (day + 1)) % 7 < 3 ? day + 1 : day;
  };
  const delay = y => { const a = elapsed(y - 1), b = elapsed(y), c = elapsed(y + 1); return c - b === 356 ? 2 : (b - a === 382 ? 1 : 0); };
  const newYear = y => EPOCH + elapsed(y) + delay(y);
  const yearDays = y => newYear(y + 1) - newYear(y);
  const monthLen = (y, m) => {
    if ([2, 4, 6, 10, 13].includes(m)) return 29;
    if (m === 12) return isLeap(y) ? 30 : 29;
    if (m === 8) return yearDays(y) % 10 === 5 ? 30 : 29;
    if (m === 9) return yearDays(y) % 10 === 3 ? 29 : 30;
    return 30;
  };
  const MONTHS = {1:'ניסן',2:'אייר',3:'סיוון',4:'תמוז',5:'אב',6:'אלול',7:'תשרי',8:'חשוון',9:'כסלו',10:'טבת',11:'שבט',12:'אדר',13:'אדר ב׳'};
  const monthName = (y, m) => (m === 12 && isLeap(y)) ? 'אדר א׳' : MONTHS[m];
  const order = y => [7,8,9,10,11,12].concat(isLeap(y) ? [13] : [], [1,2,3,4,5,6]);
  // RD של תאריך לועזי (שנה, חודש 1-12, יום) — כמו date.toordinal() בפייתון
  const rdOf = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 86400000) + 719163;
  const dateOfRd = rd => { const t = new Date((rd - 719163) * 86400000); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; };
  const fromGreg = (y, m, d) => {
    const rd = rdOf(y, m, d);
    let hy = Math.floor((rd - EPOCH) * 98496 / 35975351) + 1;
    while (newYear(hy + 1) <= rd) hy++;
    while (newYear(hy) > rd) hy--;
    let day = rd - newYear(hy);
    for (const mm of order(hy)) { const n = monthLen(hy, mm); if (day < n) return { y: hy, m: mm, d: day + 1 }; day -= n; }
    throw new Error('overflow');
  };
  // RD של תאריך עברי (יום שגדול מאורך החודש גולש ליום הראשון של החודש הבא)
  const toRd = (y, m, d) => { let rd = newYear(y); for (const mm of order(y)) { if (mm === m) break; rd += monthLen(y, mm); } return rd + d - 1; };
  const ONES = ['', 'א','ב','ג','ד','ה','ו','ז','ח','ט'], TENS = ['', 'י','כ','ל','מ','נ','ס','ע','פ','צ'], HUND = ['', 'ק','ר','ש','ת'];
  const gematria = (n, quote = true) => {
    let s = ''; if (n >= 1000) n %= 1000;
    while (n >= 400) { s += 'ת'; n -= 400; }
    if (n >= 100) s += HUND[Math.floor(n / 100)];
    n %= 100;
    if (n === 15 || n === 16) s += 'ט' + (n === 15 ? 'ו' : 'ז'); else s += TENS[Math.floor(n / 10)] + ONES[n % 10];
    if (!quote) return s;
    return s.length === 1 ? s + '׳' : s.slice(0, -1) + '״' + s.slice(-1);
  };
  const fmt = (y, m, d) => { const h = fromGreg(y, m, d); return { ...h, name: monthName(h.y, h.m), text: `${gematria(h.d)} ${monthName(h.y, h.m)} ${gematria(h.y % 1000)}` }; };
  return { isLeap, newYear, monthLen, monthName, order, fromGreg, fmt, gematria, rdOf, dateOfRd, toRd };
})();
