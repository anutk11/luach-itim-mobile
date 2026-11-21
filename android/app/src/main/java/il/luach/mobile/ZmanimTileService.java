package il.luach.mobile;

import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/** אריח "זמני היום" בהגדרות המהירות: מציג את הזמן הבא; לחיצה פותחת חלונית עם הזמן הקרוב וספירה לאחור. */
public class ZmanimTileService extends TileService {

    @Override
    public void onTileAdded() {
        update();
    }

    @Override
    public void onStartListening() {
        retries = 0;
        update();
        try { TileTick.schedule(this); } catch (Throwable ignored) {}
    }

    /** שגיאה כאן הייתה משאירה את האריח אפור ולא לחיץ — לכן הכל בתוך try */
    private void update() {
        try { doUpdate(); } catch (Throwable e) {
            try { Tile t = getQsTile(); if (t != null) { t.setLabel("זמני היום"); t.setState(Tile.STATE_INACTIVE); t.updateTile(); } } catch (Throwable ignored) {}
        }
    }

    private int retries = 0;
    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());

    private void doUpdate() {
        Tile t = getQsTile();
        if (t == null) {
            // האריח עוד לא מוכן — בלי updateTile המערכת משאירה אותו אפור ולא לחיץ, אז מנסים שוב
            if (retries++ < 5) handler.postDelayed(this::update, 300);
            return;
        }
        retries = 0;
        TileData.Next n = TileData.next(this, System.currentTimeMillis());
        if (n == null) {
            t.setLabel("זמני היום");
            if (Build.VERSION.SDK_INT >= 29) t.setSubtitle("פתח את האפליקציה");
            t.setState(Tile.STATE_INACTIVE);
        } else {
            String time = (n.dayOffset > 0 ? "מחר " : "") + TileData.fmt(n.min);
            if (Build.VERSION.SDK_INT >= 29) {
                t.setLabel(n.label);
                t.setSubtitle(time);
            } else {
                t.setLabel(n.label + " · " + time);
            }
            t.setState(Tile.STATE_ACTIVE);
        }
        t.updateTile();
    }

    @Override
    public void onClick() {
        update();
        if (isLocked()) {
            // מסך נעול: פעילות שמוצגת על מסך הנעילה; רק המעבר לאפליקציה מבקש לפתוח את הנעילה
            launch(new Intent(this, PopupActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return;
        }
        // מסך פתוח: חלון ישיר מהאריח (Dialog) — לא "פתיחת חלון מהרקע", ולכן עובד גם כשהאפליקציה
        // לא נפתחה הרבה זמן (שיאומי חוסמת פתיחת פעילויות מאפליקציה שלא בשימוש)
        try {
            final android.app.Dialog d = new android.app.Dialog(this);
            d.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE);
            final PopupCard card = new PopupCard(this, () -> {
                d.dismiss();
                launch(new Intent(this, MainActivity.class).putExtra(MainActivity.EXTRA_OPEN, "day")
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
            });
            d.setContentView(card.build());
            android.view.Window w = d.getWindow();
            if (w != null) {
                w.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(android.graphics.Color.TRANSPARENT));
                w.setLayout(card.width(), android.view.ViewGroup.LayoutParams.WRAP_CONTENT);
            }
            d.setCanceledOnTouchOutside(true);
            d.setOnShowListener(x -> card.start());
            d.setOnDismissListener(x -> card.stop());
            showDialog(d);
        } catch (Throwable t) {
            launch(new Intent(this, PopupActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
    }

    private void launch(Intent in) {
        if (Build.VERSION.SDK_INT >= 34) {
            PendingIntent pi = PendingIntent.getActivity(this, 0, in, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            startActivityAndCollapse(pi);
        } else {
            startActivityAndCollapse(in);
        }
    }
}
