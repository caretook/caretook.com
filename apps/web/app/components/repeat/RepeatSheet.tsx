import type { SeriesTiming } from "@caretook/data/series";
import type { RepeatChoice } from "~/lib/appointments/repeatChoice";
import type { RepeatKind } from "./RepeatField";

import { common, events } from "@caretook/data/i18n";
import { useRef, useState } from "react";
import { Button, Sheet, unfinishedDay } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { repeatOutcome, RepeatField } from "./RepeatField";

/**
 * The repeat field in a sheet, over a new appointment or a todo's form: Done
 * keeps the choice (with its rule text, or null for Doesn't repeat), Cancel
 * and Escape leave it as it was. Done stays put while the choice can't be
 * saved (the preview says why) or its last day is half typed (the field does).
 */
export function RepeatSheet({
  initial,
  timing,
  kind,
  onDone,
  onClose,
}: {
  initial: RepeatChoice;
  timing: Omit<SeriesTiming, "rule">;
  kind: RepeatKind;
  onDone: (choice: RepeatChoice, rule: string | null) => void;
  onClose: () => void;
}) {
  const t = useText(events);
  const kit = useText(common);
  const [choice, setChoice] = useState(initial);
  const fields = useRef<HTMLDivElement>(null);
  const { rule, problem } = repeatOutcome(choice, timing, kind);
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && onClose()} title={t("repeat.title")}>
      <div ref={fields} className="space-y-4">
        {/* The weekdays are buttons, so the guard reads them here. */}
        <input type="hidden" name="repeatWeekdays" value={choice.weekdays.join(",")} />
        <RepeatField choice={choice} onChange={setChoice} timing={timing} kind={kind} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{kit("kit.cancel")}</Button>
          <Button
            variant="primary"
            aria-disabled={problem ? true : undefined}
            onClick={() => !unfinishedDay(fields.current) && !problem && onDone(choice, rule)}
          >
            {t("repeat.done")}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
