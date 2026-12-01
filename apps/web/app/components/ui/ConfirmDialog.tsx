import type { ReactNode } from "react";

import { useId, useRef } from "react";
import { Button } from "./Button";
import { useShowModal } from "./useShowModal";
import { common } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/**
 * A native modal <dialog>: the browser handles Escape, the inert background
 * and returning focus. `open` drives showModal()/close().
 *
 * - It opens once no menu is open (and a frame later), so a menu that opened
 *   it (Delete in a ⋯ menu) has closed and put focus back on its button
 *   first: that button is where focus returns when the dialog closes.
 * - Escape closes only the dialog, never a sheet it's in.
 * - `message` explains, and `confirmDisabled` holds back the confirm button
 *   (when the action can't go ahead yet; Cancel still closes).
 * - `busy` (the action is running) keeps it open, so a refusal has somewhere
 *   to show: Cancel is disabled, and Escape and the back gesture do nothing.
 *   A browser can close it anyway (a repeated Escape skips a prevented
 *   `cancel`), so then it shows again.
 * - `children` (a field, such as a reason) go between the message and the
 *   buttons; `cancelLabel` renames the closing button ("Keep it" when the
 *   action itself is a cancel).
 */
export function ConfirmDialog({
  open,
  title,
  confirmLabel,
  message,
  confirmDisabled = false,
  busy,
  cancelLabel,
  confirmVariant = "danger",
  children,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  confirmLabel: string;
  message?: string | null;
  confirmDisabled?: boolean;
  busy?: boolean;
  cancelLabel?: string;
  /** The confirm button's look: solid red by default, for deletes; "primary" for a plain action. */
  confirmVariant?: "danger" | "primary";
  children?: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useText(common);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const messageId = useId();

  useShowModal(ref, open);

  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={(e) => busy && e.preventDefault()}
      onClose={(e) => (busy && open ? e.currentTarget.showModal() : onClose())}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        if (busy) e.preventDefault();
      }}
      aria-labelledby={titleId}
      aria-describedby={message ? messageId : undefined}
    >
      <div className="modal-box">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        {message && (
          <p id={messageId} className="mt-2">
            {message}
          </p>
        )}
        {children && <div className="mt-3">{children}</div>}
        <div className="modal-action">
          <Button disabled={busy} onClick={onClose}>
            {cancelLabel ?? t("kit.cancel")}
          </Button>
          <Button variant={confirmVariant} disabled={confirmDisabled} onClick={onConfirm} data-form-cancel="">
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
