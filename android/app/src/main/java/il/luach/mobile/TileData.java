package il.luach.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** הנתונים של האריח: זמני כל הימים (מועתקים מהאפליקציה — אותם זמנים בדיוק) והגדרות העיצוב/הבחירה. */
final class TileData {
    private static final String PREFS = "tile";
    private static final String[] DEFAULT_ITEMS = {
            "הנץ החמה הנראה", "סוף זמן ק\"ש (מג\"א)", "סוף זמן ק\"ש (גר\"א)", "סוף זמן תפילה (גר\"א)",
            "חצות יום ולילה", "מנחה גדולה", "הדלקת נרות", "שקיעת החמה", "צאת הכוכבים"};

    private static String cachedDaysStr, cachedCfgStr;
    private static JSONObject cachedDays, cachedCfg;

    private TileData() {}

    static final class Item {
        final String label;
        final int min;
        Item(String l, int m) { label = l; min = m; }
    }

    static final class Next {
        final String label;
        final int min;
        final int dayOffset;      // 0 = היום, 1 = מחר ...
        final long atMillis;
        Next(String l, int m, int off, long at) { label = l; min = m; dayOffset = off; atMillis = at; }
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static void saveDays(Context c, String json) { prefs(c).edit().putString("days", json).apply(); }
    static void saveCfg(Context c, String json) { prefs(c).edit().putString("cfg", json).apply(); }

    /** האם להשאיר את האפליקציה פעילה עם התראה קבועה (כדי שהאריח לא יהיה אפור אחרי לילה) */
    static boolean keep(Context c) { return cfg(c).optBoolean("keep", false); }

    static synchronized JSONObject days(Context c) {
        String s = prefs(c).getString("days", null);
        if (s == null) return null;
        if (!s.equals(cachedDaysStr)) {
            try { cachedDays = new JSONObject(s); cachedDaysStr = s; } catch (Exception e) { return null; }
        }
        return cachedDays;
    }

    static synchronized JSONObject cfg(Context c) {
        String s = prefs(c).getString("cfg", null);
        if (s == null) return new JSONObject();
        if (!s.equals(cachedCfgStr)) {
            try { cachedCfg = new JSONObject(s); cachedCfgStr = s; } catch (Exception e) { return new JSONObject(); }
        }
        return cachedCfg;
    }

    static String key(long millis, int offsetDays) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(millis);
        cal.add(Calendar.DAY_OF_MONTH, offsetDays);
        return String.format(Locale.US, "%04d-%02d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH));
    }

    static long midnight(long millis, int offsetDays) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(millis);
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        cal.add(Calendar.DAY_OF_MONTH, offsetDays);
        return cal.getTimeInMillis();
    }

    static int minuteOfDay(long millis) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(millis);
        return cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
    }

    static String fmt(int min) {
        return ((min / 60) % 24) + ":" + String.format(Locale.US, "%02d", min % 60);
    }

    private static Set<String> selected(Context c) {
        Set<String> out = new HashSet<>();
        JSONArray a = cfg(c).optJSONArray("items");
        if (a == null) {
            Collections.addAll(out, DEFAULT_ITEMS);
        } else {
            for (int i = 0; i < a.length(); i++) out.add(a.optString(i));
        }
        return out;
    }

    /** זמני היום (לפי הבחירה האישית, או כולם) ממוינים לפי שעה */
    static List<Item> items(Context c, JSONObject day, boolean onlySelected) {
        List<Item> out = new ArrayList<>();
        if (day == null) return out;
        Set<String> sel = onlySelected ? selected(c) : null;
        JSONArray t = day.optJSONArray("t");
        if (t == null) return out;
        for (int i = 0; i < t.length(); i++) {
            JSONArray p = t.optJSONArray(i);
            if (p == null) continue;
            String label = p.optString(0);
            if (sel != null && !sel.contains(label)) continue;
            out.add(new Item(label, p.optInt(1)));
        }
        Collections.sort(out, (a, b) -> Integer.compare(a.min, b.min));
        return out;
    }

    /** הזמן הבא שמתקרב; אחרי האחרון של היום — הזמן הראשון של מחר (לפי הבחירה האישית) */
    static Next next(Context c, long now) {
        JSONObject days = days(c);
        if (days == null) return null;
        int nowMin = minuteOfDay(now);
        for (int off = 0; off <= 10; off++) {
            JSONObject day = days.optJSONObject(key(now, off));
            if (day == null) continue;
            List<Item> list = items(c, day, true);
            for (Item it : list) {
                if (off == 0 && it.min <= nowMin) continue;
                return new Next(it.label, it.min, off, midnight(now, off) + it.min * 60000L);
            }
        }
        return null;
    }
}
