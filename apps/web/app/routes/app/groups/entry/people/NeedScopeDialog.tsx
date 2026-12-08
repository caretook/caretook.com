import type { DialogChoice } from "~/components/ui";

import { common, entryMembers as entryMembersText } from "@caretook/data/i18n";
import { ChoiceDialog } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

export type NeedScope = "only" | "every";

/**
 * The question before marking or unmarking a role on a visit of a repeating
 * event: a `ChoiceDialog` with Only this visit, Every visit, and Cancel (as
 * Escape), as `SeriesScopeDialog` asks before a change to a visit.
 */
export function NeedScopeDialog({
  open,
  marking,
  onChoose,
  onClose,
}: {
  open: boolean;
  /** Marking the role needed (else unmarking it). */
  marking: boolean;
  onChoose: (scope: NeedScope) => void;
  onClose: () => void;
}) {
  const t = useText(entryMembersText);
  const choices: DialogChoice<NeedScope>[] = [
    { id: "only", label: t("need.scope.only"), tone: "primary" },
    { id: "every", label: t("need.scope.every"), tone: "secondary" },
  ];
  return (
    <ChoiceDialog
      open={open}
      title={t(marking ? "need.scope.markTitle" : "need.scope.unmarkTitle")}
      message={t("need.scope.message")}
      choices={choices}
      cancelLabel={useText(common)("kit.cancel")}
      onChoose={onChoose}
      onClose={onClose}
      data-need-scope={marking ? "mark" : "unmark"}
    />
  );
}
