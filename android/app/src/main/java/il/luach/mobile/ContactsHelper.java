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
            o.put("uri", uri.toString());
            long id = -1;
            String name = null;
            // 1) ישירות מהכתובת שהבורר החזיר (עובד ברוב הטלפונים גם בלי הרשאה)
            try (Cursor cur = cr.query(uri, null, null, null, null)) {
                if (cur != null && cur.moveToFirst()) {
                    int ci = cur.getColumnIndex(ContactsContract.Contacts._ID);
                    int ni = cur.getColumnIndex(ContactsContract.Contacts.DISPLAY_NAME);
                    if (ni < 0) ni = cur.getColumnIndex(ContactsContract.Contacts.DISPLAY_NAME_PRIMARY);
                    if (ci >= 0) id = cur.getLong(ci);
                    if (ni >= 0) name = cur.getString(ni);
                }
            } catch (Exception ignored) {}
            // 2) לפי המזהה שבכתובת (צריך הרשאת אנשי קשר — בשיאומי זה המקרה הרגיל)
            if (id < 0) {
                try { id = Long.parseLong(uri.getLastPathSegment()); } catch (Exception ignored) {}
            }
            if (name == null && id >= 0) {
                try (Cursor cur = cr.query(ContactsContract.Contacts.CONTENT_URI, new String[]{ContactsContract.Contacts.DISPLAY_NAME},
                        ContactsContract.Contacts._ID + "=?", new String[]{String.valueOf(id)}, null)) {
                    if (cur != null && cur.moveToFirst()) name = cur.getString(0);
                } catch (Exception ignored) {}
            }
            if (name == null) {                                   // כתובת מסוג lookup
                try {
                    Uri cu = ContactsContract.Contacts.lookupContact(cr, uri);
                    if (cu != null) {
                        try (Cursor cur = cr.query(cu, new String[]{ContactsContract.Contacts._ID, ContactsContract.Contacts.DISPLAY_NAME}, null, null, null)) {
                            if (cur != null && cur.moveToFirst()) { id = cur.getLong(0); name = cur.getString(1); o.put("uri", cu.toString()); }
                        }
                    }
                } catch (Exception ignored) {}
            }
            o.put("name", name == null ? "" : name);
            if (id >= 0) {
                o.put("id", id);
                try (Cursor cur = cr.query(Data.CONTENT_URI, new String[]{Event.START_DATE},
                        Data.CONTACT_ID + "=? AND " + Data.MIMETYPE + "=? AND " + Event.TYPE + "=" + Event.TYPE_BIRTHDAY,
                        new String[]{String.valueOf(id), Event.CONTENT_ITEM_TYPE}, null)) {
                    if (cur != null && cur.moveToFirst() && cur.getString(0) != null) o.put("bday", cur.getString(0));
                } catch (Exception ignored) {}                    // בלי הרשאת אנשי קשר — פשוט בלי יום ההולדת
            }
        } catch (Exception ignored) {}
        return o.toString();
    }

    /** מוחק מכל אנשי הקשר את ה"אירועים" בתווית "יום הולדת עברי…" שנכתבו בגרסה קודמת (בגוגל הם חזרו לפי לועזי). מחזיר כמה נמחקו, או -1 */
    static int clearHebEvents(Context c) {
        try {
            return c.getContentResolver().delete(Data.CONTENT_URI, Data.MIMETYPE + "=? AND " + Event.LABEL + " LIKE ?",
                    new String[]{Event.CONTENT_ITEM_TYPE, LABEL_PREFIX + "%"});
        } catch (Exception e) {
            return -1;
        }
    }

    static String setHebBirthday(Context c, String contactUri, String label, String isoDate) {
        try {
            ContentResolver cr = c.getContentResolver();
            long contactId = -1;
            try (Cursor cur = cr.query(Uri.parse(contactUri), new String[]{ContactsContract.Contacts._ID}, null, null, null)) {
                if (cur != null && cur.moveToFirst()) contactId = cur.getLong(0);
            } catch (Exception ignored) {}
            if (contactId < 0) {
                try { contactId = Long.parseLong(Uri.parse(contactUri).getLastPathSegment()); } catch (Exception ignored) {}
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

            // תאריך שנשמר כ"אירוע" באיש הקשר חוזר בגוגל כל שנה באותו תאריך לועזי — לא נכון ליום הולדת עברי.
            // לכן מוחקים אירוע כזה (אם נשאר מגרסה קודמת) וכותבים את התאריך העברי בהערות של איש הקשר.
            cr.delete(Data.CONTENT_URI, Data.RAW_CONTACT_ID + "=? AND " + Data.MIMETYPE + "=? AND " + Event.LABEL + " LIKE ?",
                    new String[]{String.valueOf(raw), Event.CONTENT_ITEM_TYPE, LABEL_PREFIX + "%"});
            String noteMime = ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE, noteCol = ContactsContract.CommonDataKinds.Note.NOTE;
            long noteId = -1; String old = "";
            try (Cursor cur = cr.query(Data.CONTENT_URI, new String[]{Data._ID, noteCol},
                    Data.RAW_CONTACT_ID + "=? AND " + Data.MIMETYPE + "=?", new String[]{String.valueOf(raw), noteMime}, null)) {
                if (cur != null && cur.moveToFirst()) { noteId = cur.getLong(0); old = cur.getString(1) == null ? "" : cur.getString(1); }
            }
            StringBuilder sb = new StringBuilder();
            for (String line : old.split("\n")) if (!line.trim().isEmpty() && !line.startsWith(LABEL_PREFIX)) sb.append(line).append('\n');
            sb.append(label);
            ContentValues v = new ContentValues();
            v.put(noteCol, sb.toString());
            if (noteId >= 0) return cr.update(android.content.ContentUris.withAppendedId(Data.CONTENT_URI, noteId), v, null, null) > 0 ? "ok" : "err";
            v.put(Data.RAW_CONTACT_ID, raw);
            v.put(Data.MIMETYPE, noteMime);
            return cr.insert(Data.CONTENT_URI, v) != null ? "ok" : "err";
        } catch (SecurityException e) {
            return "perm";
        } catch (Exception e) {
            return "err";
        }
    }
}
