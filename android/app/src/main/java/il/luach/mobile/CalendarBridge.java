package il.luach.mobile;

import android.webkit.JavascriptInterface;

/** הגשר ליומן ולאנשי הקשר של הטלפון: window.AndroidCal.* */
public class CalendarBridge {
    private final MainActivity act;

    CalendarBridge(MainActivity act) { this.act = act; }

    /** kind: "calendar" או "contacts" */
    @JavascriptInterface
    public boolean hasPerm(String kind) {
        return act.hasPerm(kind);
    }

    /** התשובה חוזרת לדף ב-window.__perm(kind, ok) */
    @JavascriptInterface
    public void requestPerm(final String kind) {
        act.runOnUiThread(() -> act.askPerm(kind));
    }

    /** היומנים שאפשר לכתוב אליהם: [{id, name, account, type}] */
    @JavascriptInterface
    public String calendars() {
        return CalSync.listCalendars(act);
    }

    /** מביא את היומן למצב הרצוי (JSON של כל הפריטים); התשובה חוזרת ב-window.__calSync({...}) */
    @JavascriptInterface
    public void sync(final String calId, final String json) {
        new Thread(() -> act.js("window.__calSync&&window.__calSync(" + CalSync.sync(act, calId, json) + ")")).start();
    }

    /** מוחק מהיומן את כל מה שהאפליקציה כתבה; מחזיר כמה נמחקו, או -1 בשגיאה */
    @JavascriptInterface
    public int clear() {
        return CalSync.clear(act);
    }

    /** פותח את בורר אנשי הקשר; התשובה חוזרת ב-window.__contact({name, uri, bday}) */
    @JavascriptInterface
    public void pickContact() {
        act.runOnUiThread(act::pickContact);
    }

    /** ניקוי "יום הולדת עברי" שנשמר כאירוע באנשי הקשר בגרסה קודמת; מחזיר כמה נמחקו או -1 */
    @JavascriptInterface
    public int clearContactHebEvents() {
        return ContactsHelper.clearHebEvents(act);
    }

    /** רושם באיש הקשר תאריך בתווית "יום הולדת עברי…"; מחזיר "ok" / "perm" / "notfound" / "err" */
    @JavascriptInterface
    public String setContactHebBirthday(String contactUri, String label, String isoDate) {
        return ContactsHelper.setHebBirthday(act, contactUri, label, isoDate);
    }
}
