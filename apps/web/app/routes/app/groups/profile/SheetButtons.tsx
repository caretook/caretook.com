import type { ActionResult } from "~/lib/core/api";

import { common, profile as profileText } from "@caretook/data/i18n";
import { useLoaderData } from "react-router";
import { FormFooter, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useOnline } from "~/lib/sync/useOnline";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";

/**
 * The foot of a writers' sheet (Basics, Contact, Insurance, Emergency): "Needs a connection"
 * while offline, the save's error, then Cancel and Save. Save is disabled
 * while saving and while offline (every profile write is online only), unless
 * the sheet's save `worksOffline` (a document waits to upload). It also names
 * the user the sheet's own loader ran for, whom the save is for.
 */
export function SheetButtons({
  busy,
  result,
  onCancel,
  worksOffline = false,
}: {
  busy: boolean;
  result: ActionResult | undefined;
  onCancel: () => void;
  worksOffline?: boolean;
}) {
  const online = useOnline() || worksOffline;
  const t = useText(common);
  const shared = useText(profileText);
  const { userId } = useLoaderData<{ userId: string }>();
  return (
    <>
      <input type="hidden" name={FOR_USER_FIELD} value={userId} />
      {!online && (
        <p className="text-muted text-sm" data-needs-connection="">
          {shared("needsConnection")}
        </p>
      )}
      {result && !result.ok && <Message tone="error">{result.error}</Message>}
      <FormFooter
        submitLabel={t("actions.save")}
        busy={busy}
        busyLabel={t("actions.saving")}
        submitDisabled={!online}
        cancel={{ label: t("kit.cancel"), onCancel }}
      />
    </>
  );
}
