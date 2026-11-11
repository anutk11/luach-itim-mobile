package il.luach.mobile;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Events;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import java.util.TimeZone;

/**
 * כתיבת אירועי האפליקציה ליומן של הטלפון (שמסתנכרן לחשבון גוגל).
 * האפליקציה שולחת את רשימת הפריטים המלאה, וכאן משווים למה שכבר נכתב (מפה מפתח → מזהה אירוע + חתימה)
 * ומוסיפים / מעדכנים / מוחקים רק את ההפרש. נוגעים אך ורק באירועים שהאפליקציה עצמה יצרה.
 */
final class CalSync {
    private static final String PREFS = "calsync";

    private CalSync() {}

    static String listCalendars(Context c) {
        JSONArray arr = new JSONArray();
        String[] cols = {Calendars._ID, Calendars.CALENDAR_DISPLAY_NAME, Calendars.ACCOUNT_NAME, Calendars.ACCOUNT_TYPE, Calendars.CALENDAR_ACCESS_LEVEL};
        try (Cursor cur = c.getContentResolver().query(Calendars.CONTENT_URI, cols, null, null, null)) {
            while (cur != null && cur.moveToNext()) {
                if (cur.getInt(4) < Calendars.CAL_ACCESS_CONTRIBUTOR) continue;      // יומנים לקריאה בלבד (חגים וכד')
                JSONObject o = new JSONObject();
                o.put("id", cur.getLong(0));
                o.put("name", cur.getString(1) == null ? "" : cur.getString(1));
                o.put("account", cur.getString(2) == null ? "" : cur.getString(2));
                o.put("type", cur.getString(3) == null ? "" : cur.getString(3));
                arr.put(o);
            }
        } catch (Exception ignored) {}
        return arr.toString();
    }

    static synchronized String sync(Context c, String calIdStr, String json) {
        try {
            long calId = Long.parseLong(calIdStr);
            SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONObject map = new JSONObject(sp.getString("map", "{}"));
            ContentResolver cr = c.getContentResolver();
            int added = 0, updated = 0, removed = 0;

            if (sp.getLong("cal", -1) != calId) {                 // הוחלף יומן: מנקים את הישן ומתחילים מחדש
                removed += deleteAll(cr, map);
                map = new JSONObject();
            }

            Set<Long> present = new HashSet<>();                 // אירועים שעדיין קיימים ביומן (המשתמש יכול למחוק ידנית)
            try (Cursor cur = cr.query(Events.CONTENT_URI, new String[]{Events._ID},
                    Events.CALENDAR_ID + "=? AND " + Events.DELETED + "=0", new String[]{String.valueOf(calId)}, null)) {
                while (cur != null && cur.moveToNext()) present.add(cur.getLong(0));
            }

            JSONArray items = new JSONArray(json);
            Set<String> keep = new HashSet<>();
            for (int i = 0; i < items.length(); i++) {
                JSONObject it = items.getJSONObject(i);
                String k = it.getString("k");
                ContentValues v = values(it, calId);
                if (v == null) continue;
                keep.add(k);
                String sig = it.optString("t") + "\u0001" + it.optString("x") + "\u0001" + it.optString("d") + "\u0001" + it.optString("tm");
                String h = Integer.toHexString(sig.hashCode()) + ":" + sig.length();
                JSONObject m = map.optJSONObject(k);
                if (m != null && present.contains(m.optLong("id"))) {
                    if (h.equals(m.optString("h"))) continue;
                    v.remove(Events.CALENDAR_ID);
                    cr.update(ContentUris.withAppendedId(Events.CONTENT_URI, m.optLong("id")), v, null, null);
                    m.put("h", h);
                    updated++;
                    continue;
                }
                Uri u = cr.insert(Events.CONTENT_URI, v);
                if (u != null) {
                    map.put(k, new JSONObject().put("id", ContentUris.parseId(u)).put("h", h));
                    added++;
                }
            }

            List<String> gone = new ArrayList<>();
            for (Iterator<String> it = map.keys(); it.hasNext(); ) {
                String k = it.next();
                if (!keep.contains(k)) gone.add(k);
            }
            for (String k : gone) {
                JSONObject m = map.optJSONObject(k);
                if (m != null && present.contains(m.optLong("id"))) {
                    cr.delete(ContentUris.withAppendedId(Events.CONTENT_URI, m.optLong("id")), null, null);
                    removed++;
                }
                map.remove(k);
            }

            sp.edit().putString("map", map.toString()).putLong("cal", calId).apply();
            return new JSONObject().put("ok", true).put("added", added).put("updated", updated).put("removed", removed).put("total", map.length()).toString();
        } catch (SecurityException e) {
            return "{\"ok\":false,\"err\":\"perm\"}";
        } catch (Exception e) {
            return "{\"ok\":false,\"err\":\"err\"}";
        }
    }

    static synchronized int clear(Context c) {
        try {
            SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            int n = deleteAll(c.getContentResolver(), new JSONObject(sp.getString("map", "{}")));
            sp.edit().remove("map").remove("cal").apply();
            return n;
        } catch (Exception e) {
            return -1;
        }
    }

    private static int deleteAll(ContentResolver cr, JSONObject map) {
        int n = 0;
        for (Iterator<String> it = map.keys(); it.hasNext(); ) {
            JSONObject m = map.optJSONObject(it.next());
            if (m == null) continue;
            n += cr.delete(ContentUris.withAppendedId(Events.CONTENT_URI, m.optLong("id")), null, null);
        }
        return n;
    }

    /** d = yyyy-mm-dd; tm = "HH:MM" לאירוע עם שעה (שעה אחת), או ריק לאירוע של יום שלם */
    private static ContentValues values(JSONObject it, long calId) {
        try {
            String[] p = it.getString("d").split("-");
            int y = Integer.parseInt(p[0]), mo = Integer.parseInt(p[1]), d = Integer.parseInt(p[2]);
            String tm = it.optString("tm", "");
            ContentValues v = new ContentValues();
            v.put(Events.CALENDAR_ID, calId);
            v.put(Events.TITLE, it.optString("t"));
            v.put(Events.DESCRIPTION, it.optString("x"));
            if (tm.matches("\\d{1,2}:\\d{2}")) {
                String[] hm = tm.split(":");
                Calendar cal = Calendar.getInstance();
                cal.clear();
                cal.set(y, mo - 1, d, Integer.parseInt(hm[0]), Integer.parseInt(hm[1]));
                v.put(Events.DTSTART, cal.getTimeInMillis());
                v.put(Events.DTEND, cal.getTimeInMillis() + 3600000L);
                v.put(Events.EVENT_TIMEZONE, TimeZone.getDefault().getID());
                v.put(Events.ALL_DAY, 0);
            } else {
                Calendar cal = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
                cal.clear();
                cal.set(y, mo - 1, d);
                v.put(Events.DTSTART, cal.getTimeInMillis());
                v.put(Events.DTEND, cal.getTimeInMillis() + 86400000L);
                v.put(Events.EVENT_TIMEZONE, "UTC");
                v.put(Events.ALL_DAY, 1);
            }
            return v;
        } catch (Exception e) {
            return null;
        }
    }
}
