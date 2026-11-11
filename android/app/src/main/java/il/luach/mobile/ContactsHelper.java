package il.luach.mobile;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import android.provider.ContactsContract.CommonDataKinds.Event;
import android.provider.ContactsContract.Data;
import android.provider.ContactsContract.RawContacts;

import org.json.JSONObject;

/** אנשי קשר: פרטי איש הקשר שנבחר, ורישום "יום הולדת עברי" כתאריך עם תווית (מסתנכרן לאנשי הקשר של גוגל). */
final class ContactsHelper {
    private static final String LABEL_PREFIX = "יום הולדת עברי";

    private ContactsHelper() {}

    /** JSON של איש הקשר שנבחר בבורר: {name, uri, bday}. ‏bday (יום הולדת לועזי) רק אם יש הרשאה לקרוא. */
    static String describe(Context c, Uri uri) {
        JSONObject o = new JSONObject();
        try {
            ContentResolver cr = c.getContentResolver();
            long id = -1;
            try (Cursor cur = cr.query(uri, new String[]{ContactsContract.Contacts._ID, ContactsContract.Contacts.DISPLAY_NAME}, null, null, null)) {
                if (cur != null && cur.moveToFirst()) {
                    id = cur.getLong(0);
                    o.put("name", cur.getString(1) == null ? "" : cur.getString(1));
                }
            }
            o.put("uri", uri.toString());
            if (id >= 0) {
                try (Cursor cur = cr.query(Data.CONTENT_URI, new String[]{Event.START_DATE},
                        Data.CONTACT_ID + "=? AND " + Data.MIMETYPE + "=? AND " + Event.TYPE + "=" + Event.TYPE_BIRTHDAY,
                        new String[]{String.valueOf(id), Event.CONTENT_ITEM_TYPE}, null)) {
                    if (cur != null && cur.moveToFirst() && cur.getString(0) != null) o.put("bday", cur.getString(0));
                } catch (Exception ignored) {}                    // בלי הרשאת אנשי קשר — פשוט בלי יום ההולדת
            }
        } catch (Exception ignored) {}
        return o.toString();
    }

    static String setHebBirthday(Context c, String contactUri, String label, String isoDate) {
        try {
            ContentResolver cr = c.getContentResolver();
            long contactId = -1;
            try (Cursor cur = cr.query(Uri.parse(contactUri), new String[]{ContactsContract.Contacts._ID}, null, null, null)) {
                if (cur != null && cur.moveToFirst()) contactId = cur.getLong(0);
            }
            if (contactId < 0) return "notfound";

            long raw = -1;                                        // מעדיפים את הרשומה של חשבון גוגל, כדי שיסתנכרן
            try (Cursor cur = cr.query(RawContacts.CONTENT_URI, new String[]{RawContacts._ID, RawContacts.ACCOUNT_TYPE},
                    RawContacts.CONTACT_ID + "=? AND " + RawContacts.DELETED + "=0", new String[]{String.valueOf(contactId)}, null)) {
                while (cur != null && cur.moveToNext()) {
                    if (raw < 0) raw = cur.getLong(0);
                    if ("com.google".equals(cur.getString(1))) { raw = cur.getLong(0); break; }
                }
            }
            if (raw < 0) return "notfound";

            cr.delete(Data.CONTENT_URI, Data.RAW_CONTACT_ID + "=? AND " + Data.MIMETYPE + "=? AND " + Event.LABEL + " LIKE ?",
                    new String[]{String.valueOf(raw), Event.CONTENT_ITEM_TYPE, LABEL_PREFIX + "%"});
            ContentValues v = new ContentValues();
            v.put(Data.RAW_CONTACT_ID, raw);
            v.put(Data.MIMETYPE, Event.CONTENT_ITEM_TYPE);
            v.put(Event.START_DATE, isoDate);
            v.put(Event.TYPE, Event.TYPE_CUSTOM);
            v.put(Event.LABEL, label);
            return cr.insert(Data.CONTENT_URI, v) != null ? "ok" : "err";
        } catch (SecurityException e) {
            return "perm";
        } catch (Exception e) {
            return "err";
        }
    }
}
