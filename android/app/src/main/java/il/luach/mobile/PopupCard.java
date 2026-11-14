package il.luach.mobile;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.Locale;

/**
 * כרטיס "הזמן הקרוב" של האריח: הזמן הבא מבין הזמנים שנבחרו, השעה, ספירה לאחור, הזמן שאחריו,
 * וכפתור לפתיחת האפליקציה. משמש גם בחלון שהאריח פותח ישירות (Dialog) וגם בפעילות שעל מסך הנעילה.
 */
final class PopupCard {
    interface Host { void openApp(); }

    private final Context ctx;
    private final Host host;
    private final Handler tick = new Handler(Looper.getMainLooper());
    private final float dp;
    private int cText, cMuted, cSurface, cBorder, cAccent, cAccentSoft;
    private TextView vLabel, vTime, vWhen, vCount, vAfter, vHead;
    private TileData.Next next;

    private final Runnable every = new Runnable() {
        @Override public void run() {
            updateCountdown();
            tick.postDelayed(this, 1000 - (System.currentTimeMillis() % 1000));
        }
    };

    PopupCard(Context ctx, Host host) {
        this.ctx = ctx;
        this.host = host;
        dp = ctx.getResources().getDisplayMetrics().density;
        readColors();
    }

    void start() { refresh(); tick.removeCallbacks(every); tick.post(every); }
    void stop() { tick.removeCallbacks(every); }

    int width() {
        int w = ctx.getResources().getDisplayMetrics().widthPixels;
        return Math.min((int) (w * 0.84f), px(360));
    }

    /** הכרטיס עצמו (בלי רקע) */
    View build() {
        LinearLayout card = new LinearLayout(ctx);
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
        open.setOnClickListener(v -> host.openApp());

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
        return card;
    }


    void refresh() {
        if (vLabel == null) return;
        long now = System.currentTimeMillis();
        JSONObject days = TileData.days(ctx);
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
        next = TileData.next(ctx, now);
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
        TileData.Next after = TileData.next(ctx, next.atMillis + 30000);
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

    private void readColors() {
        JSONObject c = TileData.cfg(ctx);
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

    TextView text(String s, float sp, int color, boolean bold) {
        TextView t = new TextView(ctx);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        t.setTextDirection(View.TEXT_DIRECTION_RTL);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    int px(float v) { return Math.round(v * dp); }
}
