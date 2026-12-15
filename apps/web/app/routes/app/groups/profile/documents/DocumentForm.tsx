import type { DocumentKind, FileAudience } from "@caretook/data/domain";
import type { ActionResult } from "~/lib/core/api";

import { audienceChoices, defaultAudienceFor, DOCUMENT_KINDS } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { DOCUMENT_NAME_MAX } from "@caretook/data/schema";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { AudienceField } from "~/components/documents";
import { ChoiceGroup, Field } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useAudienceDefaults } from "~/lib/documents/documents.sync";
import { useText } from "~/lib/i18n/useText";
import { SheetButtons } from "../SheetButtons";

/** What the picker offers: photos (HEIC too, converted on the device) and PDFs; a phone offers its camera. */
export const DOCUMENT_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,application/pdf";

/**
 * The add-a-document sheet's form: the file (a photo, taken or chosen, or a
 * PDF), what it is, and its name, filled in from the kind until it's typed
 * over. It posts to the sheet's action, which prepares, encrypts and uploads
 * it (offline, keeps it to upload later); a save closes the sheet, a refusal shows above
 * Save and a missing field on itself.
 */
export function DocumentForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const t = useText(profilePages);
  const fetcher = useFetcher<ActionResult>();
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const issues = result && !result.ok ? result.issues : [];
  const issue = (path: string) => issues.find((i) => i.path === path)?.message;
  const formRef = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState<DocumentKind | null>(null);
  const [name, setName] = useState("");
  const group = useGroup();
  const defaults = useAudienceDefaults(group.id);
  // The levels this member may give a file of the chosen kind (before a kind, the widest set: `other`).
  const choices = group.role ? audienceChoices(kind ?? "other", group.role) : [];
  const [picked, setPicked] = useState<FileAudience | null>(null);
  // A pick stays while the kind allows it; else the level the server would give (`defaultAudienceFor`).
  // Before the group's row is here, none: the sheet posts no level and the server picks.
  const start = defaults && group.role ? defaultAudienceFor(kind ?? "other", defaults, group.role) : null;
  const audience = picked && choices.includes(picked) ? picked : start;
  // The name follows the kind until someone types their own.
  const typed = useRef(false);

  useEffect(() => {
    if (!result) return;
    if (result.ok) onDone();
    else formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [result, onDone]);

  const options = DOCUMENT_KINDS.map((value) => ({ value, label: t(`documents.kinds.${value}`) }));
  const chooseKind = (value: DocumentKind) => {
    setKind(value);
    if (!typed.current || !name.trim()) {
      typed.current = false;
      setName(t(`documents.kinds.${value}`));
    }
  };
  const fileError = issue("file");

  return (
    <fetcher.Form
      method="post"
      encType="multipart/form-data"
      noValidate
      onSubmit={submitOnce()}
      className="space-y-3"
      ref={formRef}
      data-document-form=""
    >
      <Field
        label={t("documents.sheet.file")}
        help={t("documents.sheet.fileHelp")}
        error={fileError}
        required
      >
        {(control) => (
          <input
            {...control}
            type="file"
            name="file"
            accept={DOCUMENT_ACCEPT}
            className={fileError ? "file-input file-input-error w-full" : "file-input w-full"}
          />
        )}
      </Field>
      <ChoiceGroup
        name="kind"
        label={t("documents.sheet.kind")}
        layout="grid"
        options={options}
        value={kind}
        onChange={chooseKind}
        error={issue("kind")}
        required
      />
      <AudienceField
        name="audience"
        choices={choices}
        value={audience}
        onChange={setPicked}
        error={issue("audience")}
      />
      <Field kind="input" label={t("documents.sheet.name")} error={issue("name")} required>
        {(control) => (
          <input
            {...control}
            name="name"
            type="text"
            value={name}
            onChange={(e) => {
              typed.current = true;
              setName(e.target.value);
            }}
            maxLength={DOCUMENT_NAME_MAX + 20}
            autoComplete="off"
          />
        )}
      </Field>
      <SheetButtons busy={busy} result={result} onCancel={onCancel} worksOffline />
    </fetcher.Form>
  );
}
