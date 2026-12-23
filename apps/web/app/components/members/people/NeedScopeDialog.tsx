import type { DialogChoice } from "~/components/ui";

import { common, entryMembers as entryMembersText } from "@caretook/data/i18n";
import { ChoiceDialog } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { sayRole } from "~/lib/timeline/entryMembersText";

export type NeedScope = "only" | "every";

const TITLES = {
  mark: "need.scope.markTitle",
  unmark: "need.scope.unmarkTitle",
  take: "claim.scope",
  fill: "fill.scope",
} as const;

/** A role another member has on every visit, by their names on screen. */
export type HeldRole = { role: string | null; holder: string };

/** Putting someone in a role: who, the roles another member has on every visit, and whether any is left for theirs. */
export type FillQuestion = { name: string; held: readonly HeldRole[]; every: boolean };

/**
 * The question before marking or unmarking a role on a visit of a repeating
 * event, taking it, or putting someone in it (`fill`): a `ChoiceDialog` with
 * Only this visit, Every visit, and Cancel (as Escape), as `SeriesScopeDialog`
 * asks before a change to a visit. Where another member has the role on every
 * visit, `fill` says who, and offers this visit alone when no other role is asked about.
 */
export function NeedScopeDialog({
  open,
  asks,
  fill,
  onChoose,
  onClose,
}: {
  open: boolean;
  /** Marking the role needed, unmarking it, taking it, or putting someone in it (`fill`). */
  asks: keyof typeof TITLES;
  fill?: FillQuestion;
  onChoose: (scope: NeedScope) => void;
  onClose: () => void;
}) {
  const t = useText(entryMembersText);
  const { name = "", held = [], every = true } = fill ?? {};
  const choices: DialogChoice<NeedScope>[] = [
    { id: "only", label: t("need.scope.only"), tone: "primary" },
    ...(every ? [{ id: "every" as const, label: t("need.scope.every"), tone: "secondary" as const }] : []),
  ];
  const message = [
    ...held.map(({ role, holder }) => sayRole(t, "fill.held", role, { name: holder })),
    ...(every ? [t("need.scope.message")] : []),
  ];
  return (
    <ChoiceDialog
      open={open}
      title={t(TITLES[asks], { name })}
      message={message.join(" ")}
      choices={choices}
      cancelLabel={useText(common)("kit.cancel")}
      onChoose={onChoose}
      onClose={onClose}
      data-need-scope={asks}
    />
  );
}
