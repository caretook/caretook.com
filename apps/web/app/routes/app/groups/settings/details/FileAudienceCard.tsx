import type { FileAudience } from "@caretook/data/domain";
import type { ActionResult } from "~/lib/core/api";

import { groupSettings, profilePages } from "@caretook/data/i18n";
import { FILE_AUDIENCES } from "@caretook/data/domain";
import { useState } from "react";
import { useFetcher } from "react-router";
import { Detail, Details, SaveRow, SettingsCard } from "~/components/settings";
import { AudienceField } from "~/components/documents";
import { useAudienceDefaults } from "~/lib/documents/documents.sync";
import { useText } from "~/lib/i18n/useText";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";

/**
 * Group settings Sharing's "Who sees new files" card: the audience a new
 * profile document and a new file on a note or event start at. Read live from
 * the device; saved online through the API (`careGroup.update`'s
 * `documentAudience` and `entryFileAudience`). The page shows it to owners and
 * admins only; offline it is read-only, as the page's other cards are.
 */
export function FileAudienceCard({
  userId,
  groupId,
  editable,
}: {
  /** The user the page was loaded for, whom a save names. */
  userId: string;
  groupId: string;
  /** Online. */
  editable: boolean;
}) {
  const t = useText(groupSettings);
  const levels = useText(profilePages);
  const defaults = useAudienceDefaults(groupId);
  return (
    <SettingsCard id="file-audience" title={t("details.files.title")}>
      <p className="text-muted text-sm">{t("details.files.about")}</p>
      {defaults &&
        (editable ? (
          // Keyed on the saved choice: a synced change resets the form.
          <FileAudienceForm
            key={`${defaults.documentAudience}/${defaults.entryFileAudience}`}
            userId={userId}
            documentAudience={defaults.documentAudience}
            entryFileAudience={defaults.entryFileAudience}
          />
        ) : (
          <Details>
            <Detail
              label={t("details.files.documents")}
              value={levels(`documents.audience.${defaults.documentAudience}`)}
            />
            <Detail
              label={t("details.files.entries")}
              value={levels(`documents.audience.${defaults.entryFileAudience}`)}
            />
          </Details>
        ))}
    </SettingsCard>
  );
}

function FileAudienceForm({
  userId,
  documentAudience,
  entryFileAudience,
}: {
  userId: string;
  documentAudience: FileAudience;
  entryFileAudience: FileAudience;
}) {
  const t = useText(groupSettings);
  const fetcher = useFetcher<ActionResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const [documents, setDocuments] = useState(documentAudience);
  const [entries, setEntries] = useState(entryFileAudience);
  return (
    <fetcher.Form method="post" noValidate className="space-y-3" data-file-audience-form="">
      <input type="hidden" name="intent" value="fileAudience" />
      <input type="hidden" name={FOR_USER_FIELD} value={userId} />
      <AudienceField
        name="documentAudience"
        label={t("details.files.documents")}
        choices={FILE_AUDIENCES}
        layout="list"
        value={documents}
        onChange={setDocuments}
      />
      <AudienceField
        name="entryFileAudience"
        label={t("details.files.entries")}
        choices={FILE_AUDIENCES}
        layout="list"
        value={entries}
        onChange={setEntries}
      />
      <SaveRow busy={fetcher.state !== "idle"} result={result} />
    </fetcher.Form>
  );
}
