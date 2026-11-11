package il.luach.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (Reminders.ACTION_STOP.equals(intent.getAction())) {          // "השתק" / החלקת ההתראה
            Reminders.stopSound();
            int nid = intent.getIntExtra("nid", -1);
            android.app.NotificationManager nm = (android.app.NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nid >= 0) nm.cancel(nid);
            return;
        }
        String t = intent.getStringExtra("t");
        String x = intent.getStringExtra("x");
        int id = intent.getIntExtra("id", 0);
        String m = intent.getStringExtra("m");
        final PendingResult pr = goAsync();    // משאירים את התהליך חי כמה שניות, כדי שהצליל יספיק להתנגן
        Reminders.notifyNow(context, 1000 + id, t == null ? "תזכורת" : t, x == null ? "" : x, m);
        Reminders.schedule(context);          // משלים את ההתראות הקרובות — כך הן ממשיכות שנה שלמה בלי לפתוח את האפליקציה
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(pr::finish, 6000);
    }
}
