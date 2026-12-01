import type { ActionResult } from "~/lib/core/api";

import { confirmsGroupName } from "@caretook/data/schema";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useFetcher } from "react-router";
import { SettingsCard } from "~/components/settings";
import { Button, Message } from "~/components/ui";
import { TypedConfirmDialog } from "~/components/ui/typed";
import { FOR_USER_FIELD } from "../../../settings/account/refusedFor";

export const DELETE_GROUP_EXPLAINED =
  "Deleting the care group removes everything in it for every member: the timeline, medications, providers, todos and settings. Members' assistants stop, and Caretook's calendars, anything typed into them included, are removed from the Google accounts still connected. This can't be undone.";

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
    <SettingsCard id="delete-group" title="Delete care group">
      <p className="text-muted text-sm">{DELETE_GROUP_EXPLAINED}</p>
      {editable && (
        <div>
          <Button
            variant="dangerQuiet"
            icon={Trash2}
            busy={busy}
            busyLabel="Deleting…"
            onClick={() => setOpen(true)}
          >
            Delete care group
          </Button>
        </div>
      )}
      {failed && <Message tone="error">{failed}</Message>}
      {editable && (
        <TypedConfirmDialog
          open={open}
          title={`Delete ${name}?`}
          message={DELETE_GROUP_EXPLAINED}
          confirmLabel="Delete care group"
          confirmDisabled={busy}
          typed={{
            label: `Type ${name} to confirm`,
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
