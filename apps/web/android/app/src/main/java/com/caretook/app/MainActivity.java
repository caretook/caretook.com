package com.caretook.app;

import android.os.Bundle;
import android.view.View;
import android.view.ViewTreeObserver;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    /** The longest the logo waits for a page that doesn't come. */
    private static final long LOGO_MOST_MS = 5000;

    private boolean pageShown = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TextCapturePlugin.class);
        registerPlugin(PhotoFilePlugin.class);
        registerPlugin(PagePrinterPlugin.class);
        registerPlugin(SaveFilePlugin.class);
        registerPlugin(AgeSignalPlugin.class);
        registerPlugin(DictationPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        ReminderChannel.make(this);
        keepLogoUntilPage();
    }

    /** Nothing is drawn over the logo before the page is there: an empty web view is black on a dark phone. */
    private void keepLogoUntilPage() {
        if (bridge == null) return;
        View content = findViewById(android.R.id.content);
        Runnable show = () -> {
            pageShown = true;
            content.invalidate();
        };
        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    show.run();
                }
            }
        );
        content.postDelayed(show, LOGO_MOST_MS);
        content.getViewTreeObserver().addOnPreDrawListener(
            new ViewTreeObserver.OnPreDrawListener() {
                @Override
                public boolean onPreDraw() {
                    if (pageShown) content.getViewTreeObserver().removeOnPreDrawListener(this);
                    return pageShown;
                }
            }
        );
    }
}
