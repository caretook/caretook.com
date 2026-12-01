import type { QuickEntryAsk } from "./QuickEntryTips";

import { CircleQuestionMark } from "lucide-react";
import { IconButton } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";

/** The ? button's name. */
export const QUICK_TIPS = "Quick tips";

/**
 * The ? that opens and closes the quick tips, for anyone who can log: in the
 * quick entry sheet's header, else in the box's help row. A press on it never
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
        ref={ask.button}
        hitArea
      />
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
