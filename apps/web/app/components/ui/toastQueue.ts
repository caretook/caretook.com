// The app's toast queue: the kit's one queue (B-669), its Undo in the app's
// words. Screens call `toast(...)` and `dismissToast(id)`; `ToastRegion`,
// mounted once in the /app layout, shows them.

import type { ToastOptions } from "@caretook/ui";

import { toast as kitToast } from "@caretook/ui";
import { common } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";

export {
  clearToasts,
  dismissToast,
  isExiting,
  MAX_TOASTS,
  queue,
  TOAST_TIMEOUT,
  UNDO_TOAST_TIMEOUT,
} from "@caretook/ui";
export type { ToastAction, ToastOptions } from "@caretook/ui";

/** Show a toast; returns its id, for `dismissToast`. Its Undo says the app's word, in the language on screen. */
export const toast = (options: ToastOptions): string =>
  kitToast({ undoLabel: textOf(common)("kit.undo"), ...options });
