package irish.grammar

import android.annotation.SuppressLint
import android.content.MutableContextWrapper
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebView

/** What the page in the sheet can ask of the app (window.AndroidBridge, web/app.ts). */
class SheetBridge {
    @Volatile var selection: String = ""
    @Volatile var selectionReadOnly: Boolean = true
    @Volatile var host: SheetActivity? = null

    @JavascriptInterface fun getText(): String = selection

    @JavascriptInterface fun isReadOnly(): Boolean = selectionReadOnly

    /** How tall the page's content is (CSS pixels), so that the sheet can take only that room. */
    @JavascriptInterface fun setContentHeight(cssPx: Float) {
        val h = host ?: return
        h.runOnUiThread { h.contentHeight(cssPx) }
    }

    /** The Replace button: called on a WebView thread. */
    @JavascriptInterface fun replace(newText: String) {
        val h = host ?: return
        h.runOnUiThread { h.finishWith(newText) }
    }
}

/**
 * One WebView for the sheet, kept for as long as Android keeps the app's process: a second
 * selection finds the checker already loaded instead of loading it again (about 0.4 s on a fast
 * desktop, several times that on a phone). Each sheet borrows it; between sheets it belongs to the
 * application context, so no finished activity is kept alive.
 */
// Kept on purpose (StaticFieldLeak): between sheets the WebView holds only the application context.
@SuppressLint("StaticFieldLeak")
object SheetWeb {
    private var view: WebView? = null
    private var context: MutableContextWrapper? = null
    private val bridge = SheetBridge()

    fun attach(activity: SheetActivity, text: String, readOnly: Boolean): WebView {
        bridge.host = activity
        view?.let { v ->
            (v.parent as? ViewGroup)?.removeView(v)
            context!!.baseContext = activity
            show(text, readOnly)
            return v
        }
        bridge.selection = text
        bridge.selectionReadOnly = readOnly
        val c = MutableContextWrapper(activity)
        val v = WebView(c)
        Web.configure(v, activity.applicationContext)
        v.addJavascriptInterface(bridge, "AndroidBridge")
        v.loadUrl(Web.url(activity))
        view = v
        context = c
        return v
    }

    /**
     * A new selection for the page already loaded: it reads it through the bridge
     * (gramadoirSheet.open, web/main.ts). If the page is still loading, its own start-up reads it.
     */
    fun show(text: String, readOnly: Boolean) {
        bridge.selection = text
        bridge.selectionReadOnly = readOnly
        view?.evaluateJavascript("window.gramadoirSheet && window.gramadoirSheet.open()", null)
    }

    /** Gives the WebView back when [activity] closes (unless a newer sheet has it already). */
    fun detach(activity: SheetActivity) {
        if (bridge.host !== activity) return
        bridge.host = null
        view?.let { (it.parent as? ViewGroup)?.removeView(it) }
        context?.baseContext = activity.applicationContext
    }
}
