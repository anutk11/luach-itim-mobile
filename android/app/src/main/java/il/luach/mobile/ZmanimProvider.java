package il.luach.mobile;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;

/**
 * חושף לאפליקציות אחרות במכשיר (למשל שעון מעורר) את הזמן הבא — אותו זמן שמופיע בהתראה הקבועה ובאריח.
 * קריאה בלבד, בלי אינטרנט: הנתונים הם אלה שהאפליקציה כבר שמרה במכשיר.
 *
 *   content://il.luach.mobile.zmanim/next
 *
 * עמודות: label (שם הזמן), minute (דקה ביום, 0–1439), day_offset (0 היום, 1 מחר…), at_millis (מתי בדיוק).
 * אם אין לוח שמור — מחזיר סמן ריק.
 */
public class ZmanimProvider extends ContentProvider {
    static final String[] COLUMNS = {"label", "minute", "day_offset", "at_millis"};

    @Override
    public boolean onCreate() { return true; }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        MatrixCursor out = new MatrixCursor(COLUMNS);
        if (getContext() == null) return out;
        String path = uri.getLastPathSegment();
        if (path == null || "next".equals(path)) {
            try {
                TileData.Next n = TileData.next(getContext(), System.currentTimeMillis());
                if (n != null) out.addRow(new Object[]{n.label, n.min, n.dayOffset, n.atMillis});
            } catch (Throwable ignored) {}
        }
        return out;
    }

    @Override
    public String getType(Uri uri) { return "vnd.android.cursor.item/vnd.il.luach.zman"; }

    @Override
    public Uri insert(Uri uri, ContentValues values) { return null; }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) { return 0; }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { return 0; }
}
