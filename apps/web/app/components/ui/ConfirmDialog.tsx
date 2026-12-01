import type { HTMLAttributes, ReactNode } from "react";

import { useId, useRef, useState } from "react";
import { Button } from "./Button";
import { Field } from "./Field";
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
 * - `children` (a field, such as a reason) go between the message and the
 *   buttons; `cancelLabel` renames the closing button ("Keep it" when the
 *   action itself is a cancel).
 * - `typed` (a delete that can't be undone) adds a field after `children`: the
 *   confirm button waits for a text it `matches`, on top of `confirmDisabled`,
 *   Enter in the field presses it, and `onConfirm` gets the text. It clears
 *   when the dialog closes.
 */
export function ConfirmDialog({
  open,
  title,
  confirmLabel,
  message,
  confirmDisabled = false,
  cancelLabel,
  confirmVariant = "danger",
  children,
  typed,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  confirmLabel: string;
  message?: string | null;
  confirmDisabled?: boolean;
  cancelLabel?: string;
  /** The confirm button's look: solid red by default, for deletes; "primary" for a plain action. */
  confirmVariant?: "danger" | "primary";
  children?: ReactNode;
  /** A text to type before the action can go ahead. */
  typed?: {
    label: string;
    matches: (text: string) => boolean;
    inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
    name?: string;
  };
  /** Gets what was typed in `typed`'s field ("" without one). */
  onConfirm: (text: string) => void;
  onClose: () => void;
}) {
  const t = useText(common);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const messageId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [text, setText] = useState("");

  useShowModal(ref, open);

  return (
    <dialog
      ref={ref}
      className="modal"
      onClose={() => {
        setText("");
        onClose();
      }}
      onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}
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
        {typed && (
          <Field kind="input" label={typed.label} className="mt-3">
            {(control) => (
              <input
                {...control}
                name={typed.name}
                inputMode={typed.inputMode}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  // Never submits a form around the dialog.
                  e.preventDefault();
                  // A real press (a disabled button ignores it), so a sheet's guard sees it too.
                  if (!e.repeat && !e.nativeEvent.isComposing) confirmRef.current?.click();
                }}
              />
            )}
          </Field>
        )}
        <div className="modal-action">
          <Button onClick={onClose}>{cancelLabel ?? t("kit.cancel")}</Button>
          <Button
            ref={confirmRef}
            variant={confirmVariant}
            disabled={confirmDisabled || (typed !== undefined && !typed.matches(text))}
            onClick={() => onConfirm(text)}
            data-form-cancel=""
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
