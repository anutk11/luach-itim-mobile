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
        return "silent".equals(mode) ? "rem2_silent" : "rem2_alert";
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
        if (Build.VERSION.SDK_INT >= 26) {
            if (snd) playSound(ctx);
            if (vib) vibrate(ctx);
        }
    }

    /** הצליל מנוגן ישירות (צליל ההתראות של הטלפון, בעוצמת ההתראות) ולא דרך הערוץ —
     *  כך הוא עובד גם בשיאומי, שמכבה את הצליל של ערוצי התראות חדשים. במצב שקט/רטט של הטלפון לא מנגנים. */
    private static android.media.Ringtone playing;      // הפניה חיה כדי שהצליל לא ייעצר באמצע

    static void playSound(Context ctx) {
        try {
            android.media.AudioManager am = (android.media.AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            if (am != null && am.getRingerMode() != android.media.AudioManager.RINGER_MODE_NORMAL) return;
            android.net.Uri uri = android.media.RingtoneManager.getActualDefaultRingtoneUri(ctx, android.media.RingtoneManager.TYPE_NOTIFICATION);
            if (uri == null) uri = android.provider.Settings.System.DEFAULT_NOTIFICATION_URI;
            android.media.Ringtone r = android.media.RingtoneManager.getRingtone(ctx.getApplicationContext(), uri);
            if (r == null) return;
            r.setAudioAttributes(new android.media.AudioAttributes.Builder()
                    .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            if (playing != null) { try { playing.stop(); } catch (Exception ignored) {} }
            playing = r;
            r.play();
        } catch (Exception ignored) {}
    }

    static void vibrate(Context ctx) {
        try {
            android.media.AudioManager am = (android.media.AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            if (am != null && am.getRingerMode() == android.media.AudioManager.RINGER_MODE_SILENT) return;
            android.os.Vibrator v = (android.os.Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            v.vibrate(android.os.VibrationEffect.createWaveform(new long[]{0, 400, 200, 400}, -1));
        } catch (Exception ignored) {}
    }

    private static void ensureChannels(NotificationManager nm) {
        if (Build.VERSION.SDK_INT < 26) return;
        // הערוצים הישנים (עם צליל בתוך הערוץ) — נמחקים כדי שלא יופיעו כפולים בהגדרות
        for (String old : new String[]{"rem_both", "rem_sound", "rem_vibrate", "rem_silent"}) {
            try { nm.deleteNotificationChannel(old); } catch (Exception ignored) {}
        }
        NotificationChannel alert = new NotificationChannel("rem2_alert", "תזכורות", NotificationManager.IMPORTANCE_HIGH);
        alert.setSound(null, null); alert.enableVibration(false);         // הצליל והרטט מנוגנים מהאפליקציה
        NotificationChannel silent = new NotificationChannel("rem2_silent", "תזכורות שקטות", NotificationManager.IMPORTANCE_LOW);
        silent.setSound(null, null); silent.enableVibration(false);
        nm.createNotificationChannel(alert);
        nm.createNotificationChannel(silent);
    }
}
