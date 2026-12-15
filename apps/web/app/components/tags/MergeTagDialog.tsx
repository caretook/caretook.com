import type { Words } from "@caretook/data/i18n";

import { ENGLISH, tags as tagText } from "@caretook/data/i18n";
import { useState } from "react";
import { ConfirmDialog, Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { mergeTags } from "~/lib/tags/tags.sync";

/** What merging `from` into `into` does, for the records that carry `from`. */
export const mergeTagMessage = (from: string, into: string, uses: number, words: Words = ENGLISH) => {
  const t = words.of(tagText);
  return uses === 0 ? t("merge.unused", { from }) : t("merge.message", { from, into, count: uses });
};

/**
 * Merging a tag into another (owners, `canDeleteTag`; the write checks it
 * again): the shared confirm <dialog> with a native select of the group's
 * other tags; once one is chosen it names both tags and how many records
 * carry this one, then `mergeTags` (they get the other tag; this one goes).
 */
export function MergeTagDialog({
  tag,
  uses,
  others,
  open,
  onClose,
  onError,
}: {
  tag: { id: string; name: string };
  uses: number;
  /** The group's other tags, A to Z: what it can merge into. */
  others: readonly { id: string; name: string }[];
  open: boolean;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  const t = useText(tagText);
  const words = useWords();
  const [intoId, setIntoId] = useState("");
  const into = others.find((other) => other.id === intoId);
  const close = () => {
    setIntoId("");
    onClose();
  };
  const merge = async () => {
    if (!into) return;
    const res = await mergeTags(getSync(), tag.id, into.id);
    close();
    if (!res.ok) onError(res.error);
  };
  return (
    <ConfirmDialog
      open={open}
      title={
        into
          ? t("merge.title", { from: tag.name, into: into.name })
          : t("merge.titleUnchosen", { from: tag.name })
      }
      message={into ? mergeTagMessage(tag.name, into.name, uses, words) : t("merge.choose")}
      confirmLabel={t("merge.confirm")}
      confirmDisabled={!into}
      onConfirm={() => void merge()}
      onClose={close}
    >
      <Field label={t("merge.into")} kind="select">
        {(control) => (
          <select
            {...control}
            value={intoId}
            onChange={(e) => setIntoId(e.target.value)}
            data-tag-merge-into=""
          >
            <option value="">{t("merge.intoUnchosen")}</option>
            {others.map((other) => (
              <option key={other.id} value={other.id}>
                {other.name}
              </option>
            ))}
          </select>
        )}
      </Field>
    </ConfirmDialog>
  );
}
