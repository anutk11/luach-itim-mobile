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

    /** צבע שורת הסטטוס/הניווט של המערכת בהתאם לערכת הנושא */
    @JavascriptInterface
    public void setBars(final String hex, final boolean darkIcons) {
        act.runOnUiThread(() -> act.setBars(hex, darkIcons));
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
