import type { ReactNode } from "react";
import type { FieldControl, FieldKind } from "./fieldIds";

import { useId } from "react";
import { fieldControl, fieldControlClass } from "./fieldIds";
import { RequiredLabel } from "./Required";
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL, FIELD_WARNING } from "./styles";
import { useMessageText } from "~/lib/i18n/errorText";

/**
 * A labelled form control with optional help, and an error line or (while
 * there's no error) a warning line: a value that's allowed but worth a second
 * look. `children` renders the control (an input, select or textarea) from the
 * props it's given: its `id`, `aria-invalid` while there's an error, and
 * `aria-describedby` pointing at the lines shown. With `kind` it also gets its
 * classes (`input w-full`, and `input-error` while there's an error); a
 * `className` the caller sets after spreading the props replaces them. `labelHidden` keeps
 * the label for screen readers only (a title field whose look says what it is);
 * the lines under the control keep clear of it either way.
 * `labelAside` is a control right after the label, outside the `<label>`, so it
 * isn't part of the field's name (a hidden label has no aside).
 * `required` puts a `*` after the label and `aria-required` on the control
 * (never the native attribute: our inline error, not the browser's popup).
 */
export function Field({
  label,
  help,
  error,
  warning,
  labelHidden,
  labelAside,
  required,
  kind,
  className = "",
  children,
}: {
  label: ReactNode;
  help?: ReactNode;
  /** The message to show; none while the value is fine. */
  error?: string;
  /** A softer message, shown (and described) only while there's no error. */
  warning?: string;
  labelHidden?: boolean;
  /** A control beside the label (a `HelpButton`). */
  labelAside?: ReactNode;
  /** The field must be filled: a `*` after the label, `aria-required` on the control. */
  required?: boolean;
  /** The control's kind, so the field styles it; without it the caller does. */
  kind?: FieldKind;
  /** Classes for the wrapper (the outer element). */
  className?: string;
  children: (control: FieldControl) => ReactNode;
}) {
  const said = useMessageText();
  const id = useId();
  const control: FieldControl = {
    ...fieldControl(id, { help: !!help, error: !!error, warning: !!warning, required }),
    ...(kind && { className: fieldControlClass(kind, !!error) }),
  };
  const lines = (
    <>
      {help && (
        <p id={`${id}-help`} className={FIELD_HELP}>
          {help}
        </p>
      )}
      {error ? (
        <p id={`${id}-error`} className={FIELD_ERROR}>
          {said(error)}
        </p>
      ) : (
        warning && (
          <p id={`${id}-warn`} className={FIELD_WARNING}>
            {warning}
          </p>
        )
      )}
    </>
  );

  if (labelHidden)
    return (
      <div className={`space-y-2 ${className}`}>
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        {children(control)}
        {lines}
      </div>
    );
  const named = (
    <label htmlFor={id} className={labelAside ? `${FIELD_LABEL} me-0` : FIELD_LABEL}>
      <RequiredLabel required={required}>{label}</RequiredLabel>
    </label>
  );
  return (
    <fieldset className={`fieldset ${className}`}>
      {labelAside ? (
        <div className="flex items-center gap-2">
          {named}
          {labelAside}
        </div>
      ) : (
        named
      )}
      {children(control)}
      {lines}
    </fieldset>
  );
}
