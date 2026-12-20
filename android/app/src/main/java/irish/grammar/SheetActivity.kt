package irish.grammar

import android.animation.ValueAnimator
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

        /** Where the sheet starts: this share of the space down from the top, as the earlier fixed sheet. */
        const val TOP_GAP = 0.15f

        /** The smallest sheet: the text box and its Check button fit. */
        const val MIN_SHEET_DP = 160

        /** Intent.ACTION_TRANSLATE (API 29; the app runs from 26). */
        const val ACTION_TRANSLATE = "android.intent.action.TRANSLATE"
    }

    private var original = ""
    private var readOnly = true

    private lateinit var root: LinearLayout
    private lateinit var above: View
    private lateinit var sheet: FrameLayout
    /** The page's content height (device pixels), reported by the page (SheetBridge.setContentHeight); -1 until then. */
    private var contentHeight = -1
    private var resize: ValueAnimator? = null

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
        val edge = (1.5f * density).toInt().coerceAtLeast(1)
        // Around the sheet: the other app, dimmed; a tap there closes the sheet.
        above = View(this).apply { setOnClickListener { finish() } }
        val below = View(this).apply { setOnClickListener { finish() } }
        // A card with a visible edge, so that it stands apart from a dark app around it. The edge is
        // drawn over the page (foreground), so the page's square corners can't hide it on the curves;
        // the padding keeps the page's content clear of it.
        sheet = FrameLayout(this).apply {
            background = GradientDrawable().apply {
                setColor(Web.BACKGROUND)
                cornerRadius = radius
            }
            foreground = GradientDrawable().apply {
                setStroke(edge, getColor(R.color.sheet_edge))
                cornerRadius = radius
            }
            clipToOutline = true
            setPadding(edge, edge, edge, edge)
        }
        // From the top: a fixed gap (fitSheet), the sheet as tall as its content, the rest below it.
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(getColor(R.color.scrim))
            addView(above, LinearLayout.LayoutParams(MATCH_PARENT, 0))
            addView(sheet, LinearLayout.LayoutParams(MATCH_PARENT, 0))
            addView(below, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        }
        // Edge to edge (target 35+): keep clear of the status bar, cutouts and navigation bar, and above
        // the keyboard when it is open.
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            root.setPadding(bars.left, bars.top, bars.right, maxOf(ime, bars.bottom))
            // The space changes with the padding alone (a keyboard closing, the other app's included),
            // which the layout listener below doesn't see: fit the sheet again.
            root.post { fitSheet(animate = true) }
            WindowInsetsCompat.CONSUMED
        }
        // The space for the sheet changes with the keyboard and the screen: fit it again.
        root.addOnLayoutChangeListener { _, _, top, _, bottom, _, oldTop, _, oldBottom ->
            if (bottom - top != oldBottom - oldTop) root.post { fitSheet(animate = false) }
        }
        setContentView(root)

        val web = SheetWeb.attach(this, original, readOnly)
        sheet.addView(web, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        onBackPressedDispatcher.addCallback(this) { Web.back(web) { finish() } }
    }

    /** From the page (SheetBridge.setContentHeight): how tall its content is, in CSS pixels. */
    fun contentHeight(cssPx: Float) {
        contentHeight = (cssPx * resources.displayMetrics.density).toInt()
        fitSheet(animate = true)
    }

    /**
     * The sheet starts [TOP_GAP] of the way down the space (above the keyboard, when it is open) and
     * takes the height its content needs, downwards: at least [MIN_SHEET_DP] (about half the space
     * until the page has reported), at most the rest of the space, where the content scrolls with the
     * Replace bar kept at the foot.
     */
    private fun fitSheet(animate: Boolean) {
        val space = root.height - root.paddingTop - root.paddingBottom
        if (space <= 0) return
        val gap = (space * TOP_GAP).toInt()
        above.layoutParams = above.layoutParams.apply { height = gap }
        val room = space - gap
        val density = resources.displayMetrics.density
        val wanted = if (contentHeight < 0) room / 2 else contentHeight + sheet.paddingTop + sheet.paddingBottom
        val target = wanted.coerceIn((MIN_SHEET_DP * density).toInt().coerceAtMost(room), room)
        val params = sheet.layoutParams
        resize?.cancel()
        if (params.height == target) return
        if (!animate || params.height == 0) {
            params.height = target
            sheet.layoutParams = params
            return
        }
        resize = ValueAnimator.ofInt(params.height, target).apply {
            duration = 180
            addUpdateListener {
                params.height = it.animatedValue as Int
                sheet.layoutParams = params
            }
            start()
        }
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
