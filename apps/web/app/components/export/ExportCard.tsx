import type { ActionResult } from "~/lib/core/api";

import { accountSettings } from "@caretook/data/i18n";
import { Download } from "lucide-react";
import { useId, useState } from "react";
import { SettingsCard } from "~/components/settings";
import { Button, Message } from "~/components/ui";
import { refuse, toActionResult } from "~/lib/core/api";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useSyncState } from "~/lib/sync";
import { exportFileName, saveJson } from "./exportFile";

// The English words of what the card says, which the tests read; the card says them in the language in use.

/** Why the button is off without a connection. */
export const EXPORT_OFFLINE = accountSettings.text.export.offline;

/** A download that failed with no answer from the server. */
export const EXPORT_FAILED = accountSettings.text.export.failed;

/** The download's failure: the server's refusal, else no connection. */
const exportFailure = (e: unknown): ActionResult => {
  try {
    return toActionResult(e);
  } catch {
    return refuse(textOf(accountSettings)("export.failed"));
  }
};

/**
 * Download my data (scope person: your account and every care group you can
 * read) or one care group's data (scope group: only what you can read there),
 * as one JSON file built on the server and saved by the browser. Online only.
 * The call names the user, so it's refused once the session is someone else's.
 */
export function ExportCard(
  props: { userId: string } & ({ scope: "person" } | { scope: "group"; groupId: string; groupName: string }),
) {
  const { userId } = props;
  const group = props.scope === "group";
  const t = useText(accountSettings);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActionResult>();
  const reasonId = useId();
  const sync = useSyncState();
  const online = sync?.connected ?? false;
  const offline = sync !== null && !online;

  const download = async () => {
    setResult(undefined);
    setBusy(true);
    try {
      const context = { context: { forUser: userId } };
      if (props.scope === "group") {
        const content = await rpc.careGroup.export({ groupId: props.groupId }, context);
        if (!(await saveJson(exportFileName({ groupName: props.groupName }), content))) return;
      } else {
        const content = await rpc.account.export(undefined, context);
        if (!(await saveJson(exportFileName(), content))) return;
      }
      setResult({ ok: true });
    } catch (e) {
      setResult(exportFailure(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsCard id="export" title={group ? t("export.group.title") : t("export.title")}>
      <div className="space-y-4">
        <p>{group ? t("export.group.about") : t("export.about")}</p>
        <Button
          icon={Download}
          disabled={!online}
          busy={busy}
          busyLabel={t("export.preparing")}
          aria-describedby={offline ? reasonId : undefined}
          onClick={() => void download()}
        >
          {t("export.download")}
        </Button>
        {offline && (
          <p id={reasonId} className="text-muted text-sm" data-needs-connection="">
            {t("export.offline")}
          </p>
        )}
        <Message tone="success">{result?.ok && t("export.done")}</Message>
        <Message tone="error">{result && !result.ok && result.error}</Message>
      </div>
    </SettingsCard>
  );
}
