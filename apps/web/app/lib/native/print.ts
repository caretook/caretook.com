// Printing the page: the browser's own print, or in the app the phone's print
// dialog (ios/App/App/PagePrinter.swift, Android's PagePrinterPlugin.kt), since a web
// view's `window.print` does nothing. Screens call `usePrint` (components/print/controls), never this.

import { nativePlatform } from "./platform";

/** A line at the foot of every sheet: `start` on the left, `end` and the sheet's number on the right. */
export type PrintFoot = { start: string; end: string };

/** How a page prints: `foot` is for the iPhone, which draws it (elsewhere app.css's `@page` boxes do); `landscape` turns the paper there, whose print ignores a page's own size. */
export type PrintOptions = { foot?: PrintFoot; landscape?: boolean };

type PagePrinterPlugin = {
  print(options: { title: string; foot?: PrintFoot; landscape?: true }): Promise<void>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ PagePrinter: PagePrinterPlugin }> | undefined;
const loadPrinter = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    PagePrinter: registerPlugin<PagePrinterPlugin>("PagePrinter"),
  })));

const MARGINS_ID = "caretook-print-margins";

/**
 * The iPhone sets the paper's margins itself (PagePrinter.swift). A page's own,
 * counted beside them, make the phone count too few sheets, and the last ones are
 * lost without a word: so every `@page` app.css names has none in the app. It
 * stays once put in: the dialog lays the page out again when the paper changes.
 */
function dropPageMargins() {
  if (document.getElementById(MARGINS_ID)) return;
  const style = document.createElement("style");
  style.id = MARGINS_ID;
  style.textContent =
    "@media print { @page { margin: 0; } @page weekly { margin: 0; } @page sheet { margin: 0; } }";
  document.head.append(style);
}

/**
 * Print the page shown, its print styles on. In the app it settles once the
 * phone's dialog is up (closing it is no answer), and rejects when it can't open.
 */
export async function printPage({ foot, landscape }: PrintOptions = {}): Promise<void> {
  const platform = nativePlatform();
  if (platform === "web") {
    window.print();
    return;
  }
  // Android's dialog keeps the page's own margins.
  if (platform === "ios") dropPageMargins();
  const { PagePrinter } = await loadPrinter();
  await PagePrinter.print({
    title: document.title,
    ...(platform === "ios" && foot ? { foot } : {}),
    // Android's plugin doesn't read it: its print turns the page itself (app.css's `page-orientation`), and on
    // sideways paper the sheet comes out small and on its side.
    ...(landscape ? { landscape } : {}),
  });
}
