package il.luach.mobile;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.Window;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** החלון הקופץ של האריח: תאריך עברי, ורשימת זמני היום (הזמן הבא מודגש) — בעיצוב השיש של התוכנה במחשב. */
public class PopupActivity extends Activity {
    private int cText, cSoft, cMuted, cBorder, cAccent, cAccentSoft, cGlassS;
    private float dp;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setFinishOnTouchOutside(true);
        dp = getResources().getDisplayMetrics().density;
        try {
            build();
        } catch (Throwable t) {                                  // במקום חלון ריק/קריסה: מציגים מה השתבש
            TextView tv = new TextView(this);
            tv.setText("לא ניתן להציג את זמני היום.\nפתח את האפליקציה פעם אחת ונסה שוב.\n\n" + t);
            tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            tv.setTextColor(Color.BLACK);
            tv.setBackgroundColor(Color.WHITE);
            tv.setPadding(px(20), px(18), px(20), px(18));
            tv.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            show(tv);
        }
    }

    private void build() {

        JSONObject cfg = TileData.cfg(this);
        boolean dark = cfg.optBoolean("dark", false);
        cText = parse(cfg.optString("text", dark ? "#E6E9F0" : "#25221E"));
        cSoft = parse(cfg.optString("soft", dark ? "#BDC4D2" : "#4A453E"));
        cMuted = parse(cfg.optString("muted", dark ? "#8790A2" : "#8A847A"));
        cBorder = parse(cfg.optString("bs", dark ? "#394155" : "#C8C3B9"));
        cAccent = parse(cfg.optString("accent", dark ? "#7C98F5" : "#3B5BDB"));
        cAccentSoft = parse(cfg.optString("accentSoft", dark ? "rgba(124, 152, 245, 0.16)" : "#EDF1FD"));
        cGlassS = parse(cfg.optString("glassS", dark ? "rgba(34, 40, 54, 0.92)" : "rgba(255, 255, 255, 0.92)"));
        int surface = parse(cfg.optString("surface", dark ? "#1A1F2A" : "#F8F7F4"));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        card.setPadding(px(20), px(18), px(20), px(16));
        card.setBackground(marble(dark, surface));
        card.setClipToOutline(true);
        card.setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View v, Outline o) { o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), 22 * dp); }
        });
        card.setElevation(16 * dp);

        long now = System.currentTimeMillis();
        JSONObject days = TileData.days(this);
        JSONObject today = days == null ? null : days.optJSONObject(TileData.key(now, 0));

        if (today == null) {
            card.addView(text("אין נתונים", 22, cText, true));
            card.addView(text("פתח את האפליקציה פעם אחת כדי לטעון את זמני הלוח לאריח.", 14, cMuted, false), lp(0, 6, 0, 10));
            addFooter(card, cfg);
            show(card);
            return;
        }

        card.addView(text(today.optString("h"), 26, cText, true));
        card.addView(text("יום " + today.optString("w") + "  ·  " + today.optString("g"), 14, cMuted, false), lp(0, 2, 0, 0));

        // אחרי השקיעה: התאריך העברי של מחר
        int nowMin = TileData.minuteOfDay(now);
        for (TileData.Item it : TileData.items(this, today, false)) {
            if (it.label.equals("שקיעת החמה") && nowMin >= it.min) {
                card.addView(text("מהשקיעה: " + today.optString("hn"), 14, cAccent, false), lp(0, 4, 0, 0));
                break;
            }
        }

        card.addView(divider(), lp(0, 12, 0, 8));

        // הרשימה: היום, או מחר אם כבר עברו כל הזמנים שנבחרו
        TileData.Next next = TileData.next(this, now);
        int off = next == null ? 0 : next.dayOffset;
        JSONObject day = days.optJSONObject(TileData.key(now, off));
        if (off > 0 && day != null) {
            card.addView(text((off == 1 ? "זמני מחר" : "הזמנים הבאים") + " — יום " + day.optString("w"), 14, cAccent, false), lp(0, 0, 0, 6));
        }
        List<TileData.Item> list = TileData.items(this, day, true);

        LinearLayout rows = new LinearLayout(this);
        rows.setOrientation(LinearLayout.VERTICAL);
        if (list.isEmpty()) {
            rows.addView(text("לא נבחרו זמנים. אפשר לבחור באפליקציה: ⋮ ← זמנים באריח.", 14, cMuted, false));
        }
        for (TileData.Item it : list) {
            boolean isNext = next != null && next.dayOffset == off && it.min == next.min && it.label.equals(next.label);
            boolean past = off == 0 && it.min <= nowMin;
            rows.addView(row(it.label, TileData.fmt(it.min), isNext, past));
        }
        ScrollView sv = new ScrollView(this);
        sv.setVerticalScrollBarEnabled(false);
        sv.addView(rows);
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int maxH = (int) (dm.heightPixels * 0.52f);
        int want = list.size() * px(40) + px(8);
        card.addView(sv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(px(48), Math.min(want, maxH))));

        addFooter(card, cfg);
        show(card);
    }

    /** מסך מלא שקוף עם הכרטיס במרכז (ולא חלון "צף" של דיאלוג — בשיאומי חלון צף נפתח לפעמים ריק) */
    private void show(View card) {
        Window w = getWindow();
        w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(0x73000000);
        root.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { finish(); } });
        card.setClickable(true);                                  // לחיצה על הכרטיס לא סוגרת
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int width = Math.min((int) (dm.widthPixels * 0.92f), px(420));
        android.widget.FrameLayout.LayoutParams lp = new android.widget.FrameLayout.LayoutParams(width, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        root.addView(card, lp);
        setContentView(root);
        w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

    private void addFooter(LinearLayout card, JSONObject cfg) {
        LinearLayout foot = new LinearLayout(this);
        foot.setOrientation(LinearLayout.HORIZONTAL);
        foot.setGravity(Gravity.CENTER_VERTICAL);
        foot.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        TextView name = text(cfg.optString("name", ""), 13, cMuted, false);
        name.setSingleLine(true);
        foot.addView(name, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        TextView open = pill("פתח לוח מלא");
        open.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                startActivity(new Intent(PopupActivity.this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP));
                finish();
            }
        });
        TextView close = pill("סגור");
        close.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { finish(); } });
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, px(38));
        p.setMarginStart(px(8));
        foot.addView(open, p);
        foot.addView(close, p);
        card.addView(foot, lp(0, 12, 0, 0));
    }

    private View row(String label, String time, boolean highlight, boolean past) {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.HORIZONTAL);
        r.setGravity(Gravity.CENTER_VERTICAL);
        r.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        r.setPadding(px(10), 0, px(10), 0);
        if (highlight) {
            GradientDrawable g = new GradientDrawable();
            g.setColor(cAccentSoft);
            g.setCornerRadius(8 * dp);
            r.setBackground(g);
        }
        int color = highlight ? cAccent : (past ? cMuted : cText);
        TextView l = text(label, 17, color, highlight);
        TextView t = text(time, 17, color, highlight);
        t.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        t.setGravity(Gravity.START);
        r.addView(l, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        r.addView(t, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        r.setMinimumHeight(px(40));
        return r;
    }

    private TextView pill(String s) {
        TextView t = text(s, 14, cSoft, false);
        t.setGravity(Gravity.CENTER);
        t.setPadding(px(16), 0, px(16), 0);
        GradientDrawable g = new GradientDrawable();
        g.setColor(cGlassS);
        g.setCornerRadius(19 * dp);
        g.setStroke(Math.max(1, px(1)), cBorder);
        t.setBackground(g);
        t.setClickable(true);
        return t;
    }

    private View divider() {
        View v = new View(this);
        v.setBackgroundColor(cBorder);
        v.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, px(1))));
        return v;
    }

    private TextView text(String s, int sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setTypeface(Typeface.DEFAULT, bold ? Typeface.BOLD : Typeface.NORMAL);
        t.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        t.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
        return t;
    }

    private LinearLayout.LayoutParams lp(int l, int t, int r, int b) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.setMargins(px(l), px(t), px(r), px(b));
        return p;
    }

    private int px(int v) { return (int) (v * dp + 0.5f); }

    /** רקע שיש (אותה תמונה כמו בתוכנה) מרוצף, ועליו שכבת "זכוכית" שקופה למחצה */
    private Drawable marble(boolean dark, int surface) {
        Bitmap bmp = BitmapFactory.decodeResource(getResources(), dark ? R.drawable.marble_dark : R.drawable.marble_light);
        BitmapDrawable bd = new BitmapDrawable(getResources(), bmp);
        bd.setTileModeXY(Shader.TileMode.REPEAT, Shader.TileMode.REPEAT);
        ColorDrawable glass = new ColorDrawable((surface & 0x00FFFFFF) | (0xD1 << 24));
        return new LayerDrawable(new Drawable[]{bd, glass});
    }

    /** #RRGGBB או rgba(r, g, b, a) */
    static int parse(String s) {
        try {
            if (s.startsWith("rgba")) {
                Matcher m = Pattern.compile("rgba\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*([0-9.]+)\\s*\\)").matcher(s);
                if (m.find()) {
                    int a = Math.round(Float.parseFloat(m.group(4)) * 255f);
                    return Color.argb(a, Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3)));
                }
            }
            return Color.parseColor(s);
        } catch (Exception e) {
            return Color.GRAY;
        }
    }
}
