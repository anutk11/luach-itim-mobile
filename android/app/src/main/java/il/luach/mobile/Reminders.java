package il.luach.mobile;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** תזמון התראות תזכורת: הדף (JS) מחשב את רשימת ההתראות הקרובות, כאן מתזמנים אותן במערכת. */
public final class Reminders {
    static final String CHANNEL = "reminders";
    static final String ACTION = "il.luach.mobile.REMIND";
    private static final String PREFS = "reminders";
    private static final int MAX = 200;

    private Reminders() {}

    /** שומר את הרשימה (כדי לתזמן מחדש אחרי הפעלה מחדש של הפלאפון) ומתזמן */
    public static void save(Context ctx, String json) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("list", json).apply();
    }

    public static void schedule(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        // ביטול ההתראות שתוזמנו קודם
        int prev = sp.getInt("count", 0);
        for (int i = 0; i < prev; i++) {
            PendingIntent old = pending(ctx, i, null, null, PendingIntent.FLAG_NO_CREATE);
            if (old != null) { am.cancel(old); old.cancel(); }
        }

        List<JSONObject> items = new ArrayList<>();
        long now = System.currentTimeMillis();
        try {
            JSONArray arr = new JSONArray(sp.getString("list", "[]"));
            for (int i = 0; i < arr.length() && items.size() < MAX; i++) {
                JSONObject o = arr.getJSONObject(i);
                if (o.getLong("at") > now) items.add(o);
            }
        } catch (Exception ignored) {}

        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        for (int i = 0; i < items.size(); i++) {
            JSONObject o = items.get(i);
            PendingIntent pi = pending(ctx, i, o.optString("t"), o.optString("x"), PendingIntent.FLAG_UPDATE_CURRENT);
            long at = o.optLong("at");
            try {
                if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } catch (SecurityException e) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        }
        sp.edit().putInt("count", items.size()).apply();
    }

    private static PendingIntent pending(Context ctx, int code, String title, String text, int flag) {
        Intent in = new Intent(ctx, ReminderReceiver.class).setAction(ACTION);
        if (title != null) { in.putExtra("t", title); in.putExtra("x", text); in.putExtra("id", code); }
        return PendingIntent.getBroadcast(ctx, code, in, flag | PendingIntent.FLAG_IMMUTABLE);
    }

    public static void notifyNow(Context ctx, int id, String title, String text) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "תזכורות", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("תזכורות לפני זמני היום");
            nm.createNotificationChannel(ch);
            b = new Notification.Builder(ctx, CHANNEL);
        } else {
            b = new Notification.Builder(ctx).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        }
        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        b.setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(tap)
                .setAutoCancel(true);
        try {
            nm.notify(id, b.build());
        } catch (SecurityException ignored) {}   // אין הרשאת התראות
    }
}
