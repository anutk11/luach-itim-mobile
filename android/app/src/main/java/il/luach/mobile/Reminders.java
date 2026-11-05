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
    /** מצבי התראה: sound=צליל, vibrate=רטט, both=צליל ורטט, silent=שקטה (מופיעה בלי צליל ובלי רטט) */
    static String channelFor(String mode) {
        if ("vibrate".equals(mode)) return "rem_vibrate";
        if ("sound".equals(mode)) return "rem_sound";
        if ("silent".equals(mode)) return "rem_silent";
        return "rem_both";
    }
    static final String ACTION = "il.luach.mobile.REMIND";
    private static final String PREFS = "reminders";
    private static final int MAX = 100;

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
            PendingIntent old = pending(ctx, i, null, null, null, 0, PendingIntent.FLAG_NO_CREATE);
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
            long at = o.optLong("at");
            PendingIntent pi = pending(ctx, i, o.optString("t"), o.optString("x"), o.optString("m", "both"), (int) ((at / 60000L) % 1000000L), PendingIntent.FLAG_UPDATE_CURRENT);
            try {
                if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } catch (SecurityException e) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        }
        sp.edit().putInt("count", items.size()).apply();
    }

    private static PendingIntent pending(Context ctx, int code, String title, String text, String mode, int notifId, int flag) {
        Intent in = new Intent(ctx, ReminderReceiver.class).setAction(ACTION);
        if (title != null) { in.putExtra("t", title); in.putExtra("x", text); in.putExtra("id", notifId); in.putExtra("m", mode); }
        return PendingIntent.getBroadcast(ctx, code, in, flag | PendingIntent.FLAG_IMMUTABLE);
    }

    public static void notifyNow(Context ctx, int id, String title, String text, String mode) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (mode == null) mode = "both";
        boolean snd = mode.equals("sound") || mode.equals("both");
        boolean vib = mode.equals("vibrate") || mode.equals("both");
        String chId = channelFor(mode);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            ensureChannels(nm);
            b = new Notification.Builder(ctx, chId);
        } else {
            b = new Notification.Builder(ctx);
            int def = 0;
            if (snd) def |= Notification.DEFAULT_SOUND;
            if (vib) def |= Notification.DEFAULT_VIBRATE;
            b.setDefaults(def).setPriority(mode.equals("silent") ? Notification.PRIORITY_LOW : Notification.PRIORITY_HIGH);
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

    private static void ensureChannels(NotificationManager nm) {
        if (Build.VERSION.SDK_INT < 26) return;
        long[] pattern = new long[]{0, 400, 200, 400};
        android.net.Uri snd = android.provider.Settings.System.DEFAULT_NOTIFICATION_URI;
        android.media.AudioAttributes aa = new android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION).build();

        NotificationChannel both = new NotificationChannel("rem_both", "תזכורות — צליל ורטט", NotificationManager.IMPORTANCE_HIGH);
        both.setSound(snd, aa); both.enableVibration(true); both.setVibrationPattern(pattern);

        NotificationChannel sound = new NotificationChannel("rem_sound", "תזכורות — צליל", NotificationManager.IMPORTANCE_HIGH);
        sound.setSound(snd, aa); sound.enableVibration(false);

        NotificationChannel vibrate = new NotificationChannel("rem_vibrate", "תזכורות — רטט בלבד", NotificationManager.IMPORTANCE_HIGH);
        vibrate.setSound(null, null); vibrate.enableVibration(true); vibrate.setVibrationPattern(pattern);

        NotificationChannel silent = new NotificationChannel("rem_silent", "תזכורות — שקטות", NotificationManager.IMPORTANCE_LOW);
        silent.setSound(null, null); silent.enableVibration(false);

        nm.createNotificationChannel(both);
        nm.createNotificationChannel(sound);
        nm.createNotificationChannel(vibrate);
        nm.createNotificationChannel(silent);
    }
}
