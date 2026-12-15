import type { DialogChoice } from "~/components/ui";

import { common, todos as todoText } from "@caretook/data/i18n";
import { ChoiceDialog } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

type Choice = "skip" | "stop";

/**
 * Delete on a repeating todo: a `ChoiceDialog` with "Skip this
 * one" (this one goes, the next one comes), "Delete and stop repeating" (it
 * goes with no next), and Cancel (as Escape). It opens once the ⋯ menu that
 * asked has closed (`TodoMenu`'s Delete, on a row or the todo page).
 */
export function RepeatDeleteDialog({
  open,
  title,
  onSkip,
  onStop,
  onClose,
}: {
  open: boolean;
  title: string;
  onSkip: () => void;
  onStop: () => void;
  onClose: () => void;
}) {
  const t = useText(todoText);
  const shared = useText(common);
  const choices: DialogChoice<Choice>[] = [
    { id: "skip", label: t("repeatDelete.skip"), tone: "primary", "data-repeat-skip": true },
    { id: "stop", label: t("repeatDelete.stop"), tone: "dangerQuiet", "data-repeat-stop": true },
  ];
  return (
    <ChoiceDialog
      open={open}
      title={t("repeatDelete.title")}
      message={t("repeatDelete.message", { title })}
      choices={choices}
      cancelLabel={shared("kit.cancel")}
      onChoose={(id) => (id === "skip" ? onSkip() : onStop())}
      onClose={onClose}
      data-repeat-delete
    />
  );
}
