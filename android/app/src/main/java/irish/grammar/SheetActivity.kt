package irish.grammar

import android.content.Intent
import android.net.Uri
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.io.ByteArrayOutputStream

/**
 * The checker as a sheet over another app: opened from the text-selection menu (PROCESS_TEXT), from
 * Share (SEND), to open a text file (VIEW) or as a translator (TRANSLATE). The text is checked at
 * once; where the other app lets its selection be changed, Replace puts the text back with any fixes.
 */
class SheetActivity : ComponentActivity() {
    private companion object {
        /** Far above what the checker handles comfortably (web/config.ts, WARN_CHARS: 20,000 characters). */
        const val MAX_FILE_BYTES = 1_000_000

        /** Intent.ACTION_TRANSLATE (API 29; the app runs from 26). */
        const val ACTION_TRANSLATE = "android.intent.action.TRANSLATE"
    }

    private var original = ""
    private var readOnly = true

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (Web.tooOld(this)) {
            Toast.makeText(this, R.string.old_webview, Toast.LENGTH_LONG).show()
            finish()
            return
        }
        read(intent)

        val density = resources.displayMetrics.density
        val radius = 16 * density
        // Above the sheet: the other app, dimmed; a tap there closes the sheet.
        val outside = View(this).apply {
            setBackgroundColor(getColor(R.color.scrim))
            setOnClickListener { finish() }
        }
        val sheet = FrameLayout(this).apply {
            background = GradientDrawable().apply {
                setColor(Web.BACKGROUND)
                cornerRadii = floatArrayOf(radius, radius, radius, radius, 0f, 0f, 0f, 0f)
            }
            clipToOutline = true
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(outside, LinearLayout.LayoutParams(MATCH_PARENT, 0, 0.15f))
            addView(sheet, LinearLayout.LayoutParams(MATCH_PARENT, 0, 0.85f))
        }
        // Edge to edge (target 35+): keep clear of the status bar and cutouts; above the keyboard when
        // it is open, otherwise the sheet runs under the navigation bar with its content above it.
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            outside.setPadding(0, bars.top, 0, 0)
            root.setPadding(bars.left, 0, bars.right, ime)
            sheet.setPadding(0, 0, 0, if (ime > 0) 0 else bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)

        val web = SheetWeb.attach(this, original, readOnly)
        sheet.addView(web, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        onBackPressedDispatcher.addCallback(this) { Web.back(web) { finish() } }
    }

    /** The selected or shared text, and whether it can be sent back. */
    private fun read(intent: Intent) {
        when (intent.action) {
            Intent.ACTION_PROCESS_TEXT -> {
                original = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString() ?: ""
                readOnly = intent.getBooleanExtra(Intent.EXTRA_PROCESS_TEXT_READONLY, false)
            }
            Intent.ACTION_SEND -> {
                original = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() ?: ""
                readOnly = true // Share has no way to send text back
            }
            ACTION_TRANSLATE -> {
                original = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() ?: ""
                readOnly = true // a translator gives nothing back
            }
            Intent.ACTION_VIEW -> {
                original = intent.data?.let { readTextFile(it) } ?: ""
                readOnly = true // the file is the other app's: nothing is written back
            }
        }
    }

    /** A text file opened from another app, as UTF-8, up to [MAX_FILE_BYTES]; null if it can't be read. */
    private fun readTextFile(uri: Uri): String? = try {
        contentResolver.openInputStream(uri)?.use { input ->
            val bytes = ByteArrayOutputStream().also { out ->
                val buf = ByteArray(8192)
                while (out.size() < MAX_FILE_BYTES) {
                    val n = input.read(buf, 0, minOf(buf.size, MAX_FILE_BYTES - out.size()))
                    if (n < 0) break
                    out.write(buf, 0, n)
                }
            }.toByteArray()
            String(bytes, Charsets.UTF_8).removePrefix("\uFEFF") // a byte-order mark
        }
    } catch (_: Exception) {
        null // gone, or no permission: the sheet opens empty
    }

    // A new selection while the sheet is open (Android hands it to this sheet): show that one.
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        read(intent)
        SheetWeb.show(original, readOnly)
    }

    /** From the page's Replace button (SheetBridge.replace). */
    fun finishWith(text: String) {
        if (!readOnly && text != original) setResult(RESULT_OK, Intent().putExtra(Intent.EXTRA_PROCESS_TEXT, text))
        else setResult(RESULT_CANCELED)
        finish()
    }

    // Opened in a task of its own (Share, or a launcher of its own), the sheet takes the task with it:
    // hidden from Recents, a task left behind would be brought back with its old text. Opened in the
    // other app's task (the selection menu, for a result), only the sheet closes.
    override fun finish() {
        if (isTaskRoot) finishAndRemoveTask() else super.finish()
    }

    // The sheet belongs to the moment of the selection: leaving it closes it.
    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations) finish()
    }

    override fun onDestroy() {
        SheetWeb.detach(this)
        super.onDestroy()
    }
}
