package irish.grammar

import android.os.Bundle
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** The full checker, from the launcher: the page as on the web, without the bridge (web/app.ts). */
class MainActivity : ComponentActivity() {
    private var web: WebView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Web.BACKGROUND), SystemBarStyle.dark(Web.BACKGROUND))
        super.onCreate(savedInstanceState)
        if (Web.tooOld(this)) {
            Toast.makeText(this, R.string.old_webview, Toast.LENGTH_LONG).show()
            finish()
            return
        }
        val view = WebView(this)
        Web.configure(view, applicationContext)
        val root = FrameLayout(this).apply {
            setBackgroundColor(Web.BACKGROUND)
            addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime(),
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        view.loadUrl(Web.url(this))
        web = view
        onBackPressedDispatcher.addCallback(this) { Web.back(view) { finish() } }
    }

    override fun onDestroy() {
        web?.destroy()
        super.onDestroy()
    }
}
