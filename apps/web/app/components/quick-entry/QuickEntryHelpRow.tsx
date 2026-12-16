import type { QuickEntryAsk } from "./QuickEntryTips";

import { jot } from "@caretook/data/i18n";
import { CircleQuestionMark } from "lucide-react";
import { Button, HIT_AREA, IconButton } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { JOT } from "./quickEntryCopy";

/** The ? button's name, in English. */
export const QUICK_TIPS = jot.text.help.tips;

/**
 * The ? that opens and closes the quick tips, for anyone who can log, in the
 * box's help row (the quick entry sheet's is its title: `QuickEntryTitleButton`). A press on it never
 * takes focus from the field, so a phone's keyboard stays up.
 */
export function QuickEntryHelpButton({ ask }: { ask: QuickEntryAsk }) {
  const { canLog } = useGroup();
  const t = useText(jot);
  if (!canLog) return null;
  return (
    <div role="presentation" onMouseDown={(e) => e.preventDefault()}>
      <IconButton
        label={t("help.tips")}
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
  const t = useText(jot);
  return (
    <div role="presentation" onMouseDown={(e) => e.preventDefault()}>
      <Button
        variant="ghost"
        size="sm"
        className={`${HIT_AREA} -ml-1.5 px-1.5`}
        onClick={ask.toggle}
        expanded={ask.asked}
        controls={ask.asked ? ask.id : undefined}
        aria-label={t("help.titleButton")}
        title={t("help.tips")}
      >
        <span className="flex items-center gap-1 text-lg font-semibold">
          {JOT}
          <CircleQuestionMark className="size-4" aria-hidden="true" />
        </span>
      </Button>
    </div>
  );
}

/**
 * The help under the field, where the box has no sheet's header: the ? at the
 * row's start (with `ask`, for anyone who can log; the plain box has no tips),
 * then `line` (easy mode's dictation hint) beside it on the same line, so
 * neither takes a row of its own. Nothing when it has neither.
 */
export function QuickEntryHelpRow({ ask, line }: { ask?: QuickEntryAsk; line?: string }) {
  const { canLog } = useGroup();
  const button = ask && canLog;
  if (!button && !line) return null;
  return (
    <div className="flex min-h-11 items-center gap-2" data-quick-help-row="">
      {button && <QuickEntryHelpButton ask={ask} />}
      {line && (
        <p className="text-muted text-sm" data-dictation-hint="">
          {line}
        </p>
      )}
    </div>
  );
}
