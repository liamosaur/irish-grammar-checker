# The page calls these by name (window.AndroidBridge, web/app.ts).
-keepclassmembers class irish.grammar.SheetBridge {
    @android.webkit.JavascriptInterface <methods>;
}
