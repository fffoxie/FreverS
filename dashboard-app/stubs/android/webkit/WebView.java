package android.webkit;

import android.content.Context;
import android.view.View;

public class WebView extends View {
    public WebView(Context context) {}
    public void setBackgroundColor(int color) {}
    public WebSettings getSettings() { return new WebSettings(); }
    public void addJavascriptInterface(Object object, String name) {}
    public void setWebChromeClient(WebChromeClient client) {}
    public void setWebViewClient(WebViewClient client) {}
    public void setDownloadListener(DownloadListener listener) {}
    public void loadUrl(String url) {}
    public boolean canGoBack() { return false; }
    public void goBack() {}
}
