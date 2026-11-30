import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, ConfirmDialog, Menu, Message } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { PERIOD_SHEET_STATE } from "~/lib/care-periods/periodSheets";

/**
 * A writer's actions on a period: Edit (the edit sheet, which comes back
 * here) and ⋯ with Delete, behind a confirm that says what happens to the
 * track. The page does the delete (`useDeletePeriod`).
 */
export function PeriodActions({
  groupId,
  periodId,
  title,
  deleteMessage,
  onDelete,
  error,
}: {
  groupId: string;
  periodId: string;
  title: string;
  deleteMessage: string;
  onDelete: () => void;
  /** Why the delete was refused. */
  error: string | null;
}) {
  const [confirming, setConfirming] = useState(false);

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
        Edit
      </Button>
      <Menu
        label={`Actions for ${title}`}
        items={[
          {
            id: "delete",
            label: "Delete",
            icon: Trash2,
            tone: "danger",
            onAction: () => setConfirming(true),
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
      <ConfirmDialog
        open={confirming}
        title="Delete this care period?"
        message={deleteMessage}
        confirmLabel="Delete"
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          onDelete();
        }}
      />
    </>
  );
}
