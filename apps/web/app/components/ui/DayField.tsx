import type { ReactNode } from "react";

import { common } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { useText } from "~/lib/i18n/useText";
import { Field } from "./Field";
import { revealField } from "./FormTabs";

/** The event `unfinishedDay` sends to an unfinished date or date and time; its field answers by saying so. */
export const UNFINISHED = "caretook:unfinished-day";

/** A blank part of a `DateTimeField`. */
export const BLANK_PART = '[role="spinbutton"][data-placeholder]';

/**
 * A calendar day in a form ("YYYY-MM-DD", or "" for none): a `Field` around the
 * browser's date input. A half-typed date's value is "", as an empty one's is,
 * so a form calls `unfinishedDay` before it saves; the field then asks for the
 * rest until the date is finished or cleared.
 *
 * Uncontrolled, so no render touches the parts typed: give it a new `key` to
 * start over. `onChange` hears finished and cleared days, never a half-typed one.
 */
export function DayField({
  label,
  name,
  defaultValue,
  help,
  error,
  onChange,
}: {
  label: ReactNode;
  name: string;
  defaultValue?: string | null;
  help?: ReactNode;
  /** The form's own message; a half-typed date's comes first. */
  error?: string;
  onChange?: (day: string) => void;
}) {
  const t = useText(common);
  const ref = useRef<HTMLInputElement>(null);
  const said = useRef(defaultValue ?? "");
  const [unfinished, setUnfinished] = useState(false);

  useEffect(() => {
    const input = ref.current;
    const ask = () => setUnfinished(true);
    input?.addEventListener(UNFINISHED, ask);
    return () => input?.removeEventListener(UNFINISHED, ask);
  }, []);

  // Emptying a half-typed date sends no input event (its value was "" already), so keys and leaving check it too.
  const check = (input: HTMLInputElement) => {
    if (input.validity.badInput) return;
    setUnfinished(false);
    if (input.value === said.current) return;
    said.current = input.value;
    onChange?.(input.value);
  };

  return (
    <Field label={label} kind="input" help={help} error={unfinished ? t("kit.dayUnfinished") : error}>
      {(control) => (
        <input
          {...control}
          ref={ref}
          type="date"
          name={name}
          defaultValue={defaultValue ?? ""}
          onChange={(e) => check(e.currentTarget)}
          onKeyUp={(e) => check(e.currentTarget)}
          onBlur={(e) => check(e.currentTarget)}
        />
      )}
    </Field>
  );
}

/**
 * Whether a date in `scope` (the form) is unfinished, a `DayField` half typed
 * or a `DateTimeField` with a blank part: if so, don't save. Each one says so,
 * and the first takes focus (on its blank part), its `FormTabs` tab opening.
 */
export function unfinishedDay(scope: ParentNode | null): boolean {
  const parts = [...(scope?.querySelectorAll<HTMLElement>(`input[type="date"], ${BLANK_PART}`) ?? [])].filter(
    (el) => !(el instanceof HTMLInputElement) || el.validity.badInput,
  );
  for (const part of parts) part.dispatchEvent(new Event(UNFINISHED, { bubbles: true }));
  if (parts[0]) revealField(scope, parts[0]);
  return parts.length > 0;
}
