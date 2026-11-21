package il.luach.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** אחרי הפעלה מחדש של הפלאפון (או עדכון האפליקציה) מתזמנים מחדש את התזכורות השמורות */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Reminders.schedule(context);
        TileTick.schedule(context);
        TileTick.refreshTile(context);
        KeepService.sync(context);
    }
}
