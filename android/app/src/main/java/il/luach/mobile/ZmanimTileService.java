package il.luach.mobile;

import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/** אריח "זמני היום" בהגדרות המהירות: מציג את הזמן הבא; לחיצה פותחת חלון קופץ עם כל זמני היום. */
public class ZmanimTileService extends TileService {

    @Override
    public void onTileAdded() {
        update();
    }

    @Override
    public void onStartListening() {
        update();
        TileTick.schedule(this);
    }

    private void update() {
        Tile t = getQsTile();
        if (t == null) return;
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
        final Intent in = new Intent(this, PopupActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (isLocked()) {
            unlockAndRun(new Runnable() { @Override public void run() { launch(in); } });
        } else {
            launch(in);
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
