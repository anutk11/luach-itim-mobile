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
    public void test(String title, String text) {
        Reminders.notifyNow(act, 9999, title, text);
    }
}
