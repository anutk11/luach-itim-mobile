package il.luach.mobile;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.Locale;

/**
 * החלון הקופץ של האריח — חלונית קטנה באמצע המסך:
 * הזמן הקרוב (מבין הזמנים שנבחרו בהגדרות), השעה שלו, שעון ספירה לאחור, הזמן שאחריו,
 * וכפתור שפותח את האפליקציה בדף זמני היום. לחיצה מחוץ לחלונית סוגרת.
 * בנוי בכוונה פשוט: צבעים אחידים, בלי תמונות ובלי חלון "צף" (בשיאומי חלון צף נפתח לפעמים ריק).
 */
public class PopupActivity extends Activity {
    private final Handler tick = new Handler(Looper.getMainLooper());
    private float dp;
    private int cText, cMuted, cSurface, cBorder, cAccent, cAccentSoft;
    private TextView vLabel, vTime, vWhen, vCount, vAfter, vHead;
    private TileData.Next next;

    private final Runnable every = new Runnable() {
        @Override public void run() {
            updateCountdown();
            tick.postDelayed(this, 1000 - (System.currentTimeMillis() % 1000));
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // מוצג גם על מסך הנעילה (בלי לפתוח את הנעילה)
        if (android.os.Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true);
        else getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        dp = getResources().getDisplayMetrics().density;
        readColors();
        try {
            setContentView(build());
        } catch (Throwable t) {                                   // לעולם לא חלון ריק: מציגים מה השתבש
            TextView tv = text("לא ניתן להציג את הזמנים.\n" + t, 14, Color.BLACK, false);
            tv.setBackgroundColor(Color.WHITE);
            tv.setPadding(px(20), px(18), px(20), px(18));
            setContentView(wrap(tv));
        }
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
    }

    @Override protected void onResume() { super.onResume(); refresh(); tick.post(every); }
    @Override protected void onPause() { super.onPause(); tick.removeCallbacks(every); }

    /* ---------- בנייה ---------- */

    private View build() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        card.setPadding(px(22), px(18), px(22), px(18));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(cSurface);
        bg.setCornerRadius(px(26));
        bg.setStroke(Math.max(1, px(1)), cBorder);
        card.setBackground(bg);
        card.setElevation(px(14));
        card.setClickable(true);                                  // לחיצה על החלונית לא סוגרת

        vHead = text("", 13, cMuted, false);
        vLabel = text("", 21, cText, true);
        vLabel.setPadding(0, px(10), 0, 0);
        vTime = text("", 48, cAccent, true);
        vTime.setIncludeFontPadding(false);
        vWhen = text("", 13, cMuted, false);
        vCount = text("", 20, cText, true);
        vCount.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.BOLD));
        GradientDrawable cb = new GradientDrawable();
        cb.setColor(cAccentSoft);
        cb.setCornerRadius(px(14));
        vCount.setBackground(cb);
        vCount.setPadding(px(16), px(6), px(16), px(6));
        vAfter = text("", 13, cMuted, false);
        vAfter.setPadding(0, px(12), 0, 0);

        TextView open = text("פתח את זמני היום באפליקציה", 15, Color.WHITE, true);
        GradientDrawable ob = new GradientDrawable();
        ob.setColor(cAccent);
        ob.setCornerRadius(px(16));
        open.setBackground(ob);
        open.setPadding(px(18), px(11), px(18), px(11));
        open.setOnClickListener(v -> openApp());

        card.addView(vHead);
        card.addView(vLabel);
        card.addView(vTime);
        card.addView(vWhen);
        LinearLayout.LayoutParams lpc = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lpc.topMargin = px(10);
        card.addView(vCount, lpc);
        card.addView(vAfter);
        LinearLayout.LayoutParams lpo = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lpo.topMargin = px(16);
        card.addView(open, lpo);
        return wrap(card);
    }

    /** רקע מעומעם במסך מלא, החלונית במרכז */
    private View wrap(View card) {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0x80000000);
        root.setOnClickListener(v -> finish());
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int w = Math.min((int) (dm.widthPixels * 0.84f), px(360));
        root.addView(card, new FrameLayout.LayoutParams(w, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        return root;
    }

    /* ---------- תוכן ---------- */

    private void refresh() {
        if (vLabel == null) return;
        long now = System.currentTimeMillis();
        JSONObject days = TileData.days(this);
        JSONObject today = days == null ? null : days.optJSONObject(TileData.key(now, 0));
        String head = "הזמן הקרוב";
        if (today != null) head += " · יום " + today.optString("w") + " · " + today.optString("h");
        vHead.setText(head);

        if (days == null) {
            show(false);
            vLabel.setText("אין עדיין נתונים");
            vWhen.setText("פתח את האפליקציה פעם אחת אחרי ייבוא הלוח");
            return;
        }
        next = TileData.next(this, now);
        if (next == null) {
            show(false);
            vLabel.setText("לא נבחרו זמנים");
            vWhen.setText("בחר זמנים בהגדרות ⚙ ← \"האריח בהגדרות המהירות\"");
            return;
        }
        show(true);
        vLabel.setText(next.label);
        vTime.setText(TileData.fmt(next.min));
        vWhen.setText(next.dayOffset == 0 ? "היום" : next.dayOffset == 1 ? "מחר" : "בעוד " + next.dayOffset + " ימים");
        TileData.Next after = TileData.next(this, next.atMillis + 30000);
        vAfter.setText(after == null ? "" : "אחריו: " + after.label + " · " + (after.dayOffset > next.dayOffset ? "מחר " : "") + TileData.fmt(after.min));
        updateCountdown();
    }

    private void updateCountdown() {
        if (next == null || vCount == null) return;
        long left = next.atMillis - System.currentTimeMillis();
        if (left <= 0) { refresh(); return; }                     // הזמן עבר — עוברים לזמן הבא
        long s = left / 1000, h = s / 3600, m = (s % 3600) / 60, sec = s % 60;
        vCount.setText("בעוד " + (h > 0 ? h + ":" + String.format(Locale.US, "%02d", m) : String.valueOf(m)) + ":" + String.format(Locale.US, "%02d", sec));
    }

    private void show(boolean has) {
        vTime.setVisibility(has ? View.VISIBLE : View.GONE);
        vCount.setVisibility(has ? View.VISIBLE : View.GONE);
        vAfter.setVisibility(has ? View.VISIBLE : View.GONE);
    }

    /** מעבר לאפליקציה: אם המסך נעול — קודם מבקשים לפתוח את הנעילה, ורק אז נפתחת האפליקציה */
    private void openApp() {
        final Intent in = new Intent(this, MainActivity.class)
                .putExtra(MainActivity.EXTRA_OPEN, "day")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        android.app.KeyguardManager km = (android.app.KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (km != null && km.isKeyguardLocked() && android.os.Build.VERSION.SDK_INT >= 26) {
            km.requestDismissKeyguard(this, new android.app.KeyguardManager.KeyguardDismissCallback() {
                @Override public void onDismissSucceeded() { startActivity(in); finish(); }
                @Override public void onDismissCancelled() { /* נשארים בחלונית */ }
                @Override public void onDismissError() { /* נשארים בחלונית */ }
            });
            return;
        }
        if (km != null && km.isKeyguardLocked()) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        startActivity(in);
        finish();
    }

    /* ---------- עזרים ---------- */

    private void readColors() {
        JSONObject c = TileData.cfg(this);
        boolean dark = c.optBoolean("dark", false);
        cText = color(c.optString("text"), dark ? 0xFFE6E9F0 : 0xFF25221E);
        cMuted = color(c.optString("muted"), dark ? 0xFF8790A2 : 0xFF8A847A);
        cSurface = color(c.optString("surface"), dark ? 0xFF1A1F2A : 0xFFF8F7F4);
        cBorder = color(c.optString("border"), dark ? 0xFF2A3140 : 0xFFDAD6CE);
        cAccent = color(c.optString("accent"), 0xFF3B5BDB);
        cAccentSoft = color(c.optString("accentSoft"), dark ? 0xFF243056 : 0xFFEDF1FD);
        cSurface |= 0xFF000000;                                   // החלונית תמיד אטומה
    }

    private static int color(String s, int def) {
        if (s == null || !s.startsWith("#")) return def;
        try { return Color.parseColor(s); } catch (Exception e) { return def; }
    }

    private TextView text(String s, float sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        t.setTextDirection(View.TEXT_DIRECTION_RTL);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private int px(float v) { return Math.round(v * dp); }
}
