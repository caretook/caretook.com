import type { ActionResult } from "~/lib/core/api";

import { Download } from "lucide-react";
import { useId, useState } from "react";
import { SettingsCard } from "~/components/settings";
import { Button, Message } from "~/components/ui";
import { refuse, toActionResult } from "~/lib/core/api";
import { rpc } from "~/lib/core/rpc";
import { useSyncState } from "~/lib/sync";
import { exportFileName, saveJson } from "./exportFile";

/** Why the button is off without a connection. */
export const EXPORT_OFFLINE = "Needs a connection to download your data.";

/** A download that failed with no answer from the server. */
export const EXPORT_FAILED = "Couldn't download your data. Check your connection and try again.";

/** The download's failure: the server's refusal, else no connection. */
const exportFailure = (e: unknown): ActionResult => {
  try {
    return toActionResult(e);
  } catch {
    return refuse(EXPORT_FAILED);
  }
};

/**
 * Download my data: everything you can read, in every care group, as one JSON
 * file built on the server and saved by the browser. Online only. The call
 * names the user, so it's refused once the session is someone else's.
 */
export function ExportCard({ userId }: { userId: string }) {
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
      const content = await rpc.account.export(undefined, { context: { forUser: userId } });
      saveJson(exportFileName(), content);
      setResult({ ok: true });
    } catch (e) {
      setResult(exportFailure(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsCard id="export" title="Download my data">
      <div className="space-y-4">
        <p>
          A file with your account and everything you can see in your care groups. It holds private health
          information, so keep it somewhere safe.
        </p>
        <Button
          icon={Download}
          disabled={!online}
          busy={busy}
          busyLabel="Preparing…"
          aria-describedby={offline ? reasonId : undefined}
          onClick={() => void download()}
        >
          Download
        </Button>
        {offline && (
          <p id={reasonId} className="text-muted text-sm" data-needs-connection="">
            {EXPORT_OFFLINE}
          </p>
        )}
        <Message tone="success">{result?.ok && "Your file is downloaded."}</Message>
        <Message tone="error">{result && !result.ok && result.error}</Message>
      </div>
    </SettingsCard>
  );
}
