package il.luach.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;

/**
 * "שמור את האריח חי": שירות קבוע עם התראה שקטה שמציגה את הזמן הבא.
 * בטלפונים שסוגרים אפליקציות ברקע (למשל בלילה), המערכת לא מצליחה להעיר את האפליקציה כשפותחים את
 * ההגדרות המהירות — והאריח נשאר אפור ולא לחיץ עד שפותחים את האפליקציה. כשהשירות רץ, האפליקציה
 * לא נסגרת והאריח תמיד מגיב. מופעל רק אם המשתמש בחר בזה בהגדרות האריח.
 */
public class KeepService extends Service {
    static final String CHANNEL = "tile_keep";
    private static final int ID = 7100;

    /** מפעיל/עוצר לפי ההגדרה */
    static void sync(Context ctx) {
        Intent in = new Intent(ctx, KeepService.class);
        try {
            if (TileData.keep(ctx)) {
                if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(in); else ctx.startService(in);
            } else {
                ctx.stopService(in);
            }
        } catch (Throwable ignored) {}
    }

    /** מעדכן את הטקסט בהתראה (נקרא בכל פעם שזמן עובר) */
    static void refresh(Context ctx) {
        if (!TileData.keep(ctx)) return;
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(ID, build(ctx));
        } catch (Throwable ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!TileData.keep(this)) { stopSelf(); return START_NOT_STICKY; }
        try { startForeground(ID, build(this)); } catch (Throwable e) { stopSelf(); return START_NOT_STICKY; }
        TileTick.schedule(this);
        TileTick.refreshTile(this);
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private static Notification build(Context ctx) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "הזמן הבא (שומר את האריח פעיל)", NotificationManager.IMPORTANCE_LOW);
                ch.setSound(null, null);
                ch.enableVibration(false);
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        }
        String title = "זמני היום", text = "פתח את האפליקציה";
        TileData.Next n = TileData.next(ctx, System.currentTimeMillis());
        if (n != null) {
            title = n.label;
            text = (n.dayOffset > 0 ? "מחר " : "") + TileData.fmt(n.min);
        }
        Intent open = new Intent(ctx, MainActivity.class).putExtra(MainActivity.EXTRA_OPEN, "day")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 7101, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(ctx, CHANNEL) : new Notification.Builder(ctx);
        b.setSmallIcon(R.drawable.ic_tile)
                .setContentTitle(title)
                .setContentText(text)
                .setContentIntent(pi)
                .setOngoing(true)
                .setShowWhen(false)
                .setOnlyAlertOnce(true);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_LOW);
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }
}
