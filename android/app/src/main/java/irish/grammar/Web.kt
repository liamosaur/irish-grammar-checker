package irish.grammar

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import java.util.Locale

/**
 * The checker page: the site built for the app (tools/android-web.mjs, into assets/site/), served
 * from the APK under an https address, so that its module worker and fetch() work as on the web.
 */
object Web {
    const val HOST = "appassets.androidplatform.net"
    const val BACKGROUND = 0xFF11150F.toInt() // web/style.css --bg

    /**
     * The oldest WebView (Chromium major version) that runs the page: module workers (80),
     * ES2022 and Object.hasOwn (93-94).
     */
    private const val MIN_WEBVIEW = 94

    /** The page, in Irish when the phone is (?lang=, web/strings.ts). */
    fun url(): String = "https://$HOST/site/index.html" + if (Locale.getDefault().language == "ga") "?lang=ga" else ""

    fun tooOld(context: Context): Boolean {
        val major = WebViewCompat.getCurrentWebViewPackage(context)?.versionName?.substringBefore('.')?.toIntOrNull()
            ?: return false // unknown: try it
        return major < MIN_WEBVIEW
    }

    @SuppressLint("SetJavaScriptEnabled")
    fun configure(view: WebView, appContext: Context) {
        val loader = WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(appContext))
            .build()
        view.settings.apply {
            javaScriptEnabled = true
            allowFileAccess = false
            allowContentAccess = false
        }
        view.setBackgroundColor(BACKGROUND)
        view.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url)

            // The page's own files stay in the app; links (About, How it works) open in the browser.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                try {
                    view.context.startActivity(Intent(Intent.ACTION_VIEW, request.url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } catch (_: ActivityNotFoundException) {
                    // no browser: nothing to do
                }
                return true
            }
        }
    }

    /** Back: the page closes an open dialog (web/main.ts, gramadoirBack); otherwise [orElse]. */
    fun back(view: WebView, orElse: () -> Unit) {
        view.evaluateJavascript("window.gramadoirBack ? window.gramadoirBack() : false") { closed ->
            if (closed != "true") orElse()
        }
    }
}
