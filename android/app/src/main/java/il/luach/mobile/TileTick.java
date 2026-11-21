package il.luach.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.TileService;

/** מתזמן עדכון של האריח ברגע שכל זמן עובר (גם כשהאפליקציה סגורה). */
final class TileTick {
    private static final String ACTION = "il.luach.mobile.TILE_TICK";

    private TileTick() {}

    private static PendingIntent pending(Context ctx) {
        Intent in = new Intent(ctx, TileTickReceiver.class).setAction(ACTION);
        return PendingIntent.getBroadcast(ctx, 7001, in, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static void schedule(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long now = System.currentTimeMillis();
        TileData.Next n = TileData.next(ctx, now);
        long at = (n != null) ? n.atMillis + 1000 : now + 6 * 3600 * 1000L;
        // לפחות כל שעתיים (גם בלילה): כל השכמה מבקשת מהמערכת לחבר מחדש את האריח,
        // כדי שבבוקר הוא לא יהיה אפור אחרי שהאפליקציה נסגרה ברקע
        long cap = now + 2 * 3600 * 1000L;
        if (at > cap) at = cap;
        PendingIntent pi = pending(ctx);
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        try {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    /** מבקש מהמערכת לרענן את האריח עכשיו (גם בלי לפתוח את הפאנל) */
    static void refreshTile(Context ctx) {
        try {
            TileService.requestListeningState(ctx, new ComponentName(ctx, ZmanimTileService.class));
        } catch (Exception ignored) {}
    }
}
