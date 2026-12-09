import type { ActionResult } from "~/lib/core/api";

import { groupSettings } from "@caretook/data/i18n";
import { confirmsGroupName } from "@caretook/data/schema";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useFetcher } from "react-router";
import { SettingsCard } from "~/components/settings";
import { Button, Message } from "~/components/ui";
import { TypedConfirmDialog } from "~/components/ui/typed";
import { useText } from "~/lib/i18n/useText";
import { FOR_USER_FIELD } from "../../../settings/account/refusedFor";

/** The warning, in English (tests read it). */
export const DELETE_GROUP_EXPLAINED = groupSettings.text.details.delete.explained;

/**
 * The owners' "Delete care group" card: a confirm that asks
 * for the group's name (`confirmsGroupName`, the server's rule too) before
 * Delete is enabled, then `careGroup.delete` through the page's action,
 * which waits for the group to leave this device and opens `/app`. Online
 * only, as `userId` (the user the page was loaded for): offline the page's notice says so and the card has no button.
 */
export function DeleteGroupCard({
  userId,
  name,
  editable,
}: {
  userId: string;
  name: string;
  editable: boolean;
}) {
  const t = useText(groupSettings);
  const fetcher = useFetcher<ActionResult>();
  const [open, setOpen] = useState(false);
  const busy = fetcher.state !== "idle";
  const failed = !busy && fetcher.data?.ok === false ? fetcher.data.error : null;

  const confirm = (typed: string) => {
    setOpen(false);
    void fetcher.submit(
      { intent: "deleteGroup", confirmName: typed, [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
  };

  return (
    <SettingsCard id="delete-group" title={t("details.delete.title")}>
      <p className="text-muted text-sm">{t("details.delete.explained")}</p>
      {editable && (
        <div>
          <Button
            variant="dangerQuiet"
            icon={Trash2}
            busy={busy}
            busyLabel={t("details.delete.deleting")}
            onClick={() => setOpen(true)}
          >
            {t("details.delete.title")}
          </Button>
        </div>
      )}
      {failed && <Message tone="error">{failed}</Message>}
      {editable && (
        <TypedConfirmDialog
          open={open}
          title={t("details.delete.confirmTitle", { name })}
          message={t("details.delete.explained")}
          confirmLabel={t("details.delete.title")}
          confirmDisabled={busy}
          typed={{
            label: t("details.delete.typeName", { name }),
            matches: (text) => confirmsGroupName(text, name),
            name: "confirmName",
          }}
          onConfirm={confirm}
          onClose={() => setOpen(false)}
        />
      )}
    </SettingsCard>
  );
}
