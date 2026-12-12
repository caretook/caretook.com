import type { KeyboardEvent, MouseEvent } from "react";
import type { SymptomGateState } from "./useSymptomGate";

import { useEffect, useId, useRef } from "react";
import { timelineForms } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * A choice is a press of its own: the rest of the double click (a click's `detail` counts its
 * presses) or of the held Enter that opened the gate picks nothing, as nobody has read it.
 */
const ownPress = (choose: () => void) => ({
  onClick: (event: MouseEvent) => {
    if (event.detail < 2) choose();
  },
  onKeyDown: (event: KeyboardEvent) => {
    if (event.repeat && event.key === "Enter") event.preventDefault();
  },
});

/**
 * The inline choice before a new symptom name is added:
 * the group's similar names, each "Use <name>", and "Add new" for
 * the name as typed. Focus moves to the first choice when it opens, unless
 * `takeFocus` is false (quick entry's card, which shows it while typing).
 */
export function SymptomGate({
  gate,
  onUse,
  onAddNew,
  size = "md",
  takeFocus = true,
}: {
  gate: SymptomGateState;
  onUse: (name: string) => void;
  onAddNew: () => void;
  size?: "md" | "lg";
  takeFocus?: boolean;
}) {
  const id = useId();
  const t = useText(timelineForms);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (takeFocus) first.current?.focus();
  }, [gate, takeFocus]);
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="rounded-box border-base-300 bg-base-200 space-y-2 border p-3"
      data-symptom-gate=""
    >
      <p id={id} className={size === "lg" ? "text-lg" : undefined}>
        {t("gate.question", { name: gate.name })}
      </p>
      <div className="flex flex-wrap gap-2">
        {gate.similar.map((type, i) => (
          <Button
            key={type.id}
            ref={i === 0 ? first : undefined}
            variant="primary"
            size={size}
            {...ownPress(() => onUse(type.name))}
            data-use-symptom={type.name}
          >
            {t("gate.use", { name: type.name })}
          </Button>
        ))}
        <Button size={size} {...ownPress(onAddNew)} data-add-symptom="">
          {t("gate.addNew")}
        </Button>
      </div>
    </div>
  );
}
