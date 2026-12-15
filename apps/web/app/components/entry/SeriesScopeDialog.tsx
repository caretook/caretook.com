import type { SeriesScope } from "@caretook/data/series";
import type { DialogChoice } from "~/components/ui";
import type { SeriesAction } from "~/lib/appointments/seriesScope";

import { common, entries } from "@caretook/data/i18n";
import { ChoiceDialog } from "~/components/ui";
import { scopeQuestion } from "~/lib/appointments/seriesScope";
import { useText } from "~/lib/i18n/useText";

/**
 * The question before a change to a series visit: a
 * `ChoiceDialog` with Only this visit, This and later visits, and Cancel
 * (as Escape), in the danger tones for a delete or a cancel. It opens once
 * the ⋯ menu that asked has closed.
 */
export function SeriesScopeDialog({
  open,
  action,
  onChoose,
  onClose,
}: {
  open: boolean;
  action: SeriesAction;
  onChoose: (scope: SeriesScope) => void;
  onClose: () => void;
}) {
  const t = useText(entries);
  const { title, message } = scopeQuestion(action);
  const danger = action === "delete" || action === "cancel";
  const choices: DialogChoice<SeriesScope>[] = [
    { id: "only", label: t("series.only"), tone: danger ? "danger" : "primary" },
    { id: "later", label: t("series.later"), tone: danger ? "dangerQuiet" : "secondary" },
  ];

  return (
    <ChoiceDialog
      open={open}
      title={title}
      message={message}
      choices={choices}
      cancelLabel={useText(common)("kit.cancel")}
      onChoose={onChoose}
      onClose={onClose}
      data-series-scope={action}
    />
  );
}
