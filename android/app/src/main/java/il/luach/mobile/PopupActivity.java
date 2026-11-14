package il.luach.mobile;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.TextView;

/**
 * החלונית של האריח כשהמסך נעול (מוצגת על מסך הנעילה). כשהמסך פתוח האריח מציג את אותו כרטיס בחלון ישיר (Dialog),
 * בלי לפתוח פעילות — כך זה עובד גם כשהאפליקציה לא נפתחה הרבה זמן (בשיאומי חוסמים פתיחת חלונות מהרקע).
 */
public class PopupActivity extends Activity {
    private PopupCard card;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (android.os.Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true);
        else getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        card = new PopupCard(this, this::openApp);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0x80000000);
        root.setOnClickListener(v -> finish());
        View c;
        try {
            c = card.build();
        } catch (Throwable t) {                                   // לעולם לא חלון ריק
            TextView tv = new TextView(this);
            tv.setText("לא ניתן להציג את הזמנים.\n" + t);
            tv.setTextColor(Color.BLACK);
            tv.setBackgroundColor(Color.WHITE);
            tv.setPadding(40, 36, 40, 36);
            c = tv;
        }
        root.addView(c, new FrameLayout.LayoutParams(card.width(), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        setContentView(root);
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
    }

    @Override protected void onResume() { super.onResume(); card.start(); }
    @Override protected void onPause() { super.onPause(); card.stop(); }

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

}
