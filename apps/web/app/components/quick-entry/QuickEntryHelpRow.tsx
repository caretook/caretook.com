import type { RefObject } from "react";

import { CircleQuestionMark } from "lucide-react";
import { IconButton } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { QuickEntryHelpLink } from "./QuickEntryHelpLink";

/** The ? button's name. */
export const QUICK_TIPS = "Quick tips";

/**
 * The help under the field, for anyone who can log: the cheat sheet's link
 * while the box is `empty`, and always, at the right edge, the ? that opens
 * and closes the quick tips. A press on ? never takes focus from the field,
 * so a phone's keyboard stays up.
 */
export function QuickEntryHelpRow({
  empty,
  asked,
  askedId,
  onAsk,
  button,
}: {
  empty: boolean;
  /** The tips were asked for, and show in the panel with this id. */
  asked: boolean;
  askedId: string;
  onAsk: () => void;
  button: RefObject<HTMLButtonElement | null>;
}) {
  const { canLog } = useGroup();
  if (!canLog) return null;
  return (
    <div className="flex min-h-11 items-center justify-between gap-2">
      {empty && <QuickEntryHelpLink />}
      <div className="m-1.5 ml-auto" role="presentation" onMouseDown={(e) => e.preventDefault()}>
        <IconButton
          label={QUICK_TIPS}
          icon={CircleQuestionMark}
          onPress={onAsk}
          expanded={asked}
          controls={asked ? askedId : undefined}
          ref={button}
          hitArea
        />
      </div>
    </div>
  );
}
