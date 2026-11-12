package il.luach.mobile;

import android.webkit.JavascriptInterface;

/** הגשר בין הדף לבין המערכת: window.Android.* */
public class ReminderBridge {
    private final MainActivity act;

    ReminderBridge(MainActivity act) { this.act = act; }

    @JavascriptInterface
    public void setReminders(String json) {
        Reminders.save(act, json);
        Reminders.schedule(act);
    }

    @JavascriptInterface
    public void requestPermission() {
        act.runOnUiThread(act::askNotificationPermission);
    }

    @JavascriptInterface
    public void test(String title, String text, String mode) {
        Reminders.notifyNow(act, 9999, title, text, mode);
    }

    /** צליל התזכורות: {name, custom, ignore} */
    @JavascriptInterface
    public String getTone() {
        return Reminders.toneInfo(act);
    }

    /** בחירה מצלילי הטלפון; התשובה חוזרת ב-window.__tone({...}) */
    @JavascriptInterface
    public void pickTone() {
        act.runOnUiThread(act::pickTone);
    }

    /** בחירת קובץ שמע מהטלפון; התשובה חוזרת ב-window.__tone({...}) */
    @JavascriptInterface
    public void pickToneFile() {
        act.runOnUiThread(act::pickToneFile);
    }

    @JavascriptInterface
    public String resetTone() {
        Reminders.setTone(act, null);
        return Reminders.toneInfo(act);
    }

    /** true = הצליל לא מושפע ממצב שקט/רטט של הטלפון (מתנגן כמו שעון מעורר) */
    @JavascriptInterface
    public void setIgnoreProfile(boolean on) {
        Reminders.setIgnoreProfile(act, on);
    }

    @JavascriptInterface
    public void stopTest() {
        Reminders.stopSound();
    }

    /** צבע שורת הסטטוס/הניווט של המערכת בהתאם לערכת הנושא */
    @JavascriptInterface
    public void setBars(final String hex, final boolean darkIcons) {
        act.runOnUiThread(() -> act.setBars(hex, darkIcons));
    }

    /** אם האפליקציה נפתחה מהחלונית של האריח — איזה דף לפתוח ("day"), אחרת ריק */
    @JavascriptInterface
    public String takeLaunch() {
        String o = act.takeLaunch();
        return o == null ? "" : o;
    }

    /** זמני כל הימים (JSON) לאריח ולחלון הקופץ */
    @JavascriptInterface
    public void setTileData(String json) {
        TileData.saveDays(act, json);
    }

    /** הגדרות האריח: שם הלוח, הזמנים שנבחרו וצבעי העיצוב */
    @JavascriptInterface
    public void setTileConfig(String json) {
        TileData.saveCfg(act, json);
        TileTick.schedule(act);
        TileTick.refreshTile(act);
    }
}
