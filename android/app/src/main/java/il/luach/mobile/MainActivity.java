package il.luach.mobile;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.view.View;
import android.Manifest;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

/** מעטפת WebView: טוענת את האפליקציה מתיקיית assets, ופותחת את סייר הקבצים לייבוא נתונים. */
public class MainActivity extends Activity {
    private static final int REQ_FILE = 1001, REQ_CONTACT = 1002, REQ_TONE = 1003, REQ_TONE_FILE = 1004;
    private static final int PERM_CALENDAR = 2003, PERM_CONTACTS = 2004;
    static final String EXTRA_OPEN = "open";
    private WebView web;
    private ValueCallback<Uri[]> filePathCallback;
    private String launchOpen;                                   // "day" כשנפתח מהחלונית של האריח

    /** הדף שביקשו לפתוח (נלקח פעם אחת) */
    String takeLaunch() { String o = launchOpen; launchOpen = null; return o; }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String o = intent.getStringExtra(EXTRA_OPEN);
        if (o != null) js("window.__open&&window.__open('" + o.replaceAll("[^a-z]", "") + "')");
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        launchOpen = getIntent() != null ? getIntent().getStringExtra(EXTRA_OPEN) : null;

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setBuiltInZoomControls(false);
        s.setSupportZoom(false);
        s.setMediaPlaybackRequiresUserGesture(true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");                                   // סיומת .luachpack לא מוכרת למערכת
                try {
                    startActivityForResult(i, REQ_FILE);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        web.addJavascriptInterface(new ReminderBridge(this), "Android");
        web.addJavascriptInterface(new CalendarBridge(this), "AndroidCal");
        web.loadUrl("https://appassets.androidplatform.net/index.html");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_TONE || requestCode == REQ_TONE_FILE) {
            if (resultCode == RESULT_OK && data != null) {
                Uri u;
                if (requestCode == REQ_TONE) {
                    u = data.getParcelableExtra(android.media.RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
                } else {
                    u = data.getData();
                    if (u != null) {
                        try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) {}
                    }
                }
                if (requestCode == REQ_TONE || u != null) Reminders.setTone(this, u);
            }
            js("window.__tone&&window.__tone(" + Reminders.toneInfo(this) + ")");
            return;
        }
        if (requestCode == REQ_CONTACT) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                js("window.__contact&&window.__contact(" + ContactsHelper.describe(this, data.getData()) + ")");
            }
            return;
        }
        if (requestCode != REQ_FILE || filePathCallback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null && data.getData() != null) {
            result = new Uri[]{data.getData()};
        }
        filePathCallback.onReceiveValue(result);
        filePathCallback = null;
    }

    void setBars(String hex, boolean darkIcons) {
        try {
            int c = Color.parseColor(hex);
            getWindow().setStatusBarColor(c);
            getWindow().setNavigationBarColor(c);
            web.setBackgroundColor(c);
            View d = getWindow().getDecorView();
            int f = d.getSystemUiVisibility();
            if (darkIcons) f |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR; else f &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) {
                if (darkIcons) f |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR; else f &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            d.setSystemUiVisibility(f);
        } catch (Exception ignored) {}
    }

    /** אנדרואיד 13+: הרשאת התראות (נשאלת כשמוסיפים תזכורת) */
    void askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 2002);
        }
    }

    /* ===== יומן ואנשי קשר ===== */
    void js(final String code) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    private static String[] permsOf(String kind) {
        return "contacts".equals(kind)
                ? new String[]{Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS}
                : new String[]{Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR};
    }

    boolean hasPerm(String kind) {
        for (String p : permsOf(kind)) {
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    void askPerm(String kind) {
        if (hasPerm(kind)) { permResult(kind, true); return; }
        requestPermissions(permsOf(kind), "contacts".equals(kind) ? PERM_CONTACTS : PERM_CALENDAR);
    }

    private void permResult(String kind, boolean ok) {
        js("window.__perm&&window.__perm('" + kind + "'," + ok + ")");
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != PERM_CALENDAR && requestCode != PERM_CONTACTS) return;
        boolean ok = grantResults.length > 0;
        for (int r : grantResults) if (r != PackageManager.PERMISSION_GRANTED) ok = false;
        permResult(requestCode == PERM_CONTACTS ? "contacts" : "calendar", ok);
    }

    void pickTone() {
        Intent i = new Intent(android.media.RingtoneManager.ACTION_RINGTONE_PICKER);
        i.putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_TYPE, android.media.RingtoneManager.TYPE_ALL);
        i.putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_TITLE, "צליל לתזכורות");
        i.putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
        i.putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI, android.provider.Settings.System.DEFAULT_NOTIFICATION_URI);
        i.putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
        Uri cur = Reminders.toneUri(this);
        i.putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, cur != null ? cur : android.provider.Settings.System.DEFAULT_NOTIFICATION_URI);
        try {
            startActivityForResult(i, REQ_TONE);
        } catch (Exception e) {
            pickToneFile();                                   // אין בורר צלילים — בוחרים קובץ שמע
        }
    }

    void pickToneFile() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("audio/*");
        try {
            startActivityForResult(i, REQ_TONE_FILE);
        } catch (Exception e) {
            js("window.__tone&&window.__tone(" + Reminders.toneInfo(this) + ")");
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        Reminders.stopSound();                                 // נכנסו לאפליקציה (למשל מלחיצה על ההתראה) — מפסיקים לצלצל
        // האריח: אם המערכת (שיאומי) עצרה את האפליקציה אחרי זמן בלי שימוש, האריח נשאר אפור ולא לחיץ
        // עד שמבקשים ממנה לחבר אותו מחדש — עושים את זה בכל כניסה, ומחדשים את התזמונים שבוטלו
        TileTick.refreshTile(this);
        TileTick.schedule(this);
        Reminders.schedule(this);
        KeepService.sync(this);
    }

    void pickContact() {
        try {
            startActivityForResult(new Intent(Intent.ACTION_PICK, android.provider.ContactsContract.Contacts.CONTENT_URI), REQ_CONTACT);
        } catch (Exception e) {
            js("window.__contact&&window.__contact(null)");
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.__back && window.__back()", value -> {
            if (!"true".equals(value)) finish();
        });
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
