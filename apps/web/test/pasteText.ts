import { found } from "./found";

/**
 * Pastes `text` on the scan's paste sheet, as Cmd+V or a phone's own Paste does: a paste event with the words,
 * on the sheet (or on `into`). No clipboard is read or written.
 */
export async function pasteText(text: string, into?: Element): Promise<void> {
  const target = into ?? (await found(() => document.querySelector("[data-scan-sheet]")));
  const data = new DataTransfer();
  data.setData("text/plain", text);
  target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
}
