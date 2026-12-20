// The Android app (android/, plan step 1). `vite build --mode app` sets IN_APP; the web build sees
// false, so the minifier drops everything behind it.
export const IN_APP = import.meta.env.MODE === 'app';

/**
 * What the app's sheet (the text-selection "Irish Grammar" entry) offers the page: the selected text,
 * whether it can be replaced, and a way to put the corrected text back (closes the sheet).
 */
export interface AndroidBridge {
  getText(): string;
  isReadOnly(): boolean;
  replace(text: string): void;
  /** How tall the page's content is (CSS pixels): the sheet takes only that room. Older app builds lack it. */
  setContentHeight?(cssPx: number): void;
}

/** The bridge when the page runs in the app's sheet; undefined in the app's full window and on the web. */
export const bridge: AndroidBridge | undefined = IN_APP ? (globalThis as { AndroidBridge?: AndroidBridge }).AndroidBridge : undefined;
