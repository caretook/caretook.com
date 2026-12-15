import type { ComponentProps, HTMLAttributes } from "react";

import { useState } from "react";
import { ConfirmDialog } from "../ConfirmDialog";
import { Field } from "../Field";

/**
 * A `ConfirmDialog` for a delete that can't be undone: a field after
 * `children`, whose text `typed` must match before the confirm button works,
 * on top of `confirmDisabled`. Enter in the field presses that button, and
 * `onConfirm` gets the text. It clears when the dialog closes.
 */
export function TypedConfirmDialog({
  typed,
  confirmDisabled,
  children,
  onConfirm,
  onClose,
  ...dialog
}: Omit<ComponentProps<typeof ConfirmDialog>, "onConfirm"> & {
  /** The text to type before the action can go ahead. */
  typed: {
    label: string;
    matches: (text: string) => boolean;
    inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
    name?: string;
  };
  /** Gets what was typed. */
  onConfirm: (text: string) => void;
}) {
  const [text, setText] = useState("");

  return (
    <ConfirmDialog
      {...dialog}
      confirmDisabled={confirmDisabled || !typed.matches(text)}
      onConfirm={() => onConfirm(text)}
      onClose={() => {
        setText("");
        onClose();
      }}
    >
      {children}
      <Field kind="input" label={typed.label} className={children ? "mt-3" : ""}>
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
              if (e.repeat || e.nativeEvent.isComposing) return;
              // A real press (a disabled button ignores it), so a sheet's guard sees it too.
              // `data-form-cancel` marks the dialog's own confirm button.
              e.currentTarget
                .closest("dialog")
                ?.querySelector<HTMLButtonElement>(".modal-action [data-form-cancel]")
                ?.click();
            }}
          />
        )}
      </Field>
    </ConfirmDialog>
  );
}
