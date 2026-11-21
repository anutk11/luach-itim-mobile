package il.luach.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class TileTickReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        TileTick.refreshTile(context);   // onStartListening של האריח מעדכן אותו
        TileTick.schedule(context);      // והתזמון הבא
        Reminders.schedule(context);     // וגם משלים את ההתראות הקרובות (כך הן ממשיכות שנה שלמה)
        KeepService.sync(context);       // אם נבחר "שמור את האריח פעיל" — מוודא שהשירות רץ
        KeepService.refresh(context);    // ומעדכן בהתראה את הזמן הבא
    }
}
