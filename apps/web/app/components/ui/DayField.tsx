import type { ReactNode } from "react";

import { common } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { useText } from "~/lib/i18n/useText";
import { Field } from "./Field";
import { revealField } from "./FormTabs";

/** The event `unfinishedDay` sends to a half-typed date; its `DayField` answers by saying so. */
const UNFINISHED = "caretook:unfinished-day";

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
 * Whether a `DayField` in `scope` (the form) is half typed: if so, don't save.
 * Each one says so, and the first takes focus, its `FormTabs` tab opening.
 */
export function unfinishedDay(scope: ParentNode | null): boolean {
  const days = [...(scope?.querySelectorAll<HTMLInputElement>('input[type="date"]') ?? [])].filter(
    (input) => input.validity.badInput,
  );
  for (const input of days) input.dispatchEvent(new Event(UNFINISHED));
  if (days[0]) revealField(scope, days[0]);
  return days.length > 0;
}
