import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import { Button, Menu, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { appUrls } from "~/lib/app-shell/appUrls";
import { carePeriods, common } from "@caretook/data/i18n";
import { PERIOD_SHEET_STATE } from "~/lib/care-periods/periodSheets";

/**
 * A writer's actions on a period: Edit (the edit sheet, which comes back
 * here) and ⋯ with Delete, at once: its toast offers Undo, so it asks
 * nothing first. The page does the delete (`useDeletePeriod`).
 */
export function PeriodActions({
  groupId,
  periodId,
  title,
  onDelete,
  error,
}: {
  groupId: string;
  periodId: string;
  title: string;
  onDelete: () => void;
  /** Why the delete was refused. */
  error: string | null;
}) {
  const t = useText(carePeriods);
  const shared = useText(common);

  return (
    <>
      <Button
        to={appUrls.editPeriod(groupId, periodId)}
        // Closing the sheet comes back here.
        state={PERIOD_SHEET_STATE}
        prefetch="render"
        variant="ghost"
        size="sm"
        icon={Pencil}
        data-edit-period=""
      >
        {shared("actions.edit")}
      </Button>
      <Menu
        label={t("page.actions", { period: title })}
        items={[
          {
            id: "delete",
            label: shared("actions.delete"),
            icon: Trash2,
            tone: "danger",
            onAction: onDelete,
          },
        ]}
        variant="ghost"
        size="sm"
        shape="square"
        className="shrink-0"
      >
        <Ellipsis className="size-4" aria-hidden="true" />
      </Menu>
      {error && <Message tone="error">{error}</Message>}
    </>
  );
}
