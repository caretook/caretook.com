import type { QuickEntryAsk } from "./QuickEntryTips";

import { CircleQuestionMark } from "lucide-react";
import { Button, HIT_AREA, IconButton } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { JOT } from "./quickEntryCopy";

/** The ? button's name. */
export const QUICK_TIPS = "Quick tips";

/**
 * The ? that opens and closes the quick tips, for anyone who can log, in the
 * box's help row (the quick entry sheet's is its title: `QuickEntryTitleButton`). A press on it never
 * takes focus from the field, so a phone's keyboard stays up.
 */
export function QuickEntryHelpButton({ ask }: { ask: QuickEntryAsk }) {
  const { canLog } = useGroup();
  if (!canLog) return null;
  return (
    <div role="presentation" onMouseDown={(e) => e.preventDefault()}>
      <IconButton
        label={QUICK_TIPS}
        icon={CircleQuestionMark}
        onPress={ask.toggle}
        expanded={ask.asked}
        controls={ask.asked ? ask.id : undefined}
        hitArea
      />
    </div>
  );
}

/**
 * The quick entry sheet's title and its ?, one button that opens and closes
 * the quick tips. Its caller shows it only to who can log. Its name starts
 * with the words it shows. A press on it never takes focus from the field.
 */
export function QuickEntryTitleButton({ ask }: { ask: QuickEntryAsk }) {
  return (
    <div role="presentation" onMouseDown={(e) => e.preventDefault()}>
      <Button
        variant="ghost"
        size="sm"
        className={`${HIT_AREA} -ml-1.5 px-1.5`}
        onClick={ask.toggle}
        expanded={ask.asked}
        controls={ask.asked ? ask.id : undefined}
        aria-label={`${JOT}: ${QUICK_TIPS}`}
        title={QUICK_TIPS}
      >
        <span className="flex items-center gap-1 text-lg font-semibold">
          {JOT}
          <CircleQuestionMark className="size-4" aria-hidden="true" />
        </span>
      </Button>
    </div>
  );
}

/** The help under the field, where the box has no sheet's header: the ?, at the right edge. */
export function QuickEntryHelpRow({ ask }: { ask: QuickEntryAsk }) {
  const { canLog } = useGroup();
  if (!canLog) return null;
  return (
    <div className="flex min-h-11 items-center justify-end px-1.5">
      <QuickEntryHelpButton ask={ask} />
    </div>
  );
}
