import type { ActionResult } from "~/lib/core/api";

import { entryWords } from "@caretook/data/i18n";
import { useState } from "react";
import { ConfirmDialog, Field, Message } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { rpc } from "~/lib/core/rpc";
import { failedSave } from "../api";

/** `timeline.symptomTypes.replace` as `forUser`, as a result: offline it says it needs a connection. */
const replaceSymptom = (
  forUser: string,
  groupId: string,
  id: string,
  replacementId: string,
): Promise<ActionResult> =>
  rpc.timeline.symptomTypes.replace({ groupId, id, replacementId }, { context: { forUser } }).then(
    () => ({ ok: true }),
    (e: unknown) => failedSave(e),
  );

/**
 * Deleting a symptom (owners, `symptomCatalogAccess(...).replace`; the
 * server checks it again): the shared confirm <dialog>, laid out like Merge
 * on the Tags page, with a native select of the group's other active
 * symptoms. Once one is chosen it names both and how many entries move, then
 * Delete calls `timeline.symptomTypes.replace` (online only: offline it says
 * so here and stays open; awaited in place, as Merge awaits its write, so the
 * dialog closes on success). The row leaves the list when the tombstone
 * syncs back.
 */
export function DeleteSymptomDialog({
  userId,
  symptom,
  others,
  open,
  onClose,
}: {
  /** The user the page was loaded for, whom a change names. */
  userId: string;
  /** The symptom, its name as shown, and how many live entries use it. */
  symptom: { id: string; name: string; entries: number };
  /** The group's other active symptoms, A to Z, by their shown names: what takes its place. */
  others: readonly { id: string; name: string }[];
  open: boolean;
  onClose: () => void;
}) {
  const t = useText(entryWords);
  const group = useGroup();
  const [intoId, setIntoId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const into = others.find((r) => r.id === intoId);
  const { name, entries } = symptom;

  const close = () => {
    setIntoId("");
    setError(null);
    onClose();
  };

  const remove = async () => {
    if (!into || busy) return;
    setError(null);
    setBusy(true);
    const res = await replaceSymptom(userId, group.id, symptom.id, into.id);
    setBusy(false);
    if (res.ok) close();
    else setError(res.error);
  };

  return (
    <ConfirmDialog
      open={open}
      title={t("deleteSymptom.title", { name })}
      message={
        !into
          ? t("deleteSymptom.choose", { name })
          : entries
            ? t("deleteSymptom.moves", { count: entries, name, into: into.name })
            : t("deleteSymptom.unused", { name })
      }
      confirmLabel={t("deleteSymptom.confirm")}
      confirmDisabled={!into || busy}
      onConfirm={() => void remove()}
      onClose={close}
    >
      <Field label={t("deleteSymptom.replaceWith")} kind="select">
        {(control) => (
          <select
            {...control}
            value={intoId}
            onChange={(e) => setIntoId(e.target.value)}
            data-symptom-replace-with=""
          >
            <option value="">{t("deleteSymptom.chooseSymptom")}</option>
            {others.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {error && (
        <div className="mt-3">
          <Message tone="error">{error}</Message>
        </div>
      )}
    </ConfirmDialog>
  );
}
