import type { DocumentRow } from "~/lib/documents/documents.sync";
import type { PlanOwner } from "~/lib/providers/providers.sync";
import type { NoteStart } from "./loadPerson";

import { providers } from "@caretook/data/i18n";
import { useMemo, useState } from "react";
import { useRemovedFiles } from "~/components/documents/RemovedFiles";
import { LiveNotesEditor } from "~/components/notes";
import { Message, Section } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useMentionProviders } from "~/lib/providers/mentionProviders.sync";
import { getSync } from "~/lib/sync";
import { ownerFilesQuery } from "~/lib/documents/documents.sync";
import { useWaiting } from "~/lib/documents/uploadOutbox";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { EntryFiles } from "../entry/EntryFiles";
import { useRecordPhoto } from "../entry/useAddPhoto";
import { useProviderNotes } from "../provider/useProviderNotes";

const NO_ROWS: DocumentRow[] = [];

/**
 * Another of their contacts' notes and files, where it has either (a file
 * waiting to upload counts, and one this user may bring back). Once shown it
 * stays: a note may have been typed there since.
 */
export function OtherNotes(props: { contactId: string; name: string; of: string; start: NoteStart }) {
  const { id: groupId } = useGroup();
  const owner = useMemo(
    () => ({ noteOf: { subject: "provider", id: props.contactId } }) as const,
    [props.contactId],
  );
  const query = ownerFilesQuery(owner);
  const { rows } = useLiveRows<DocumentRow>(query.sql, query.params, NO_ROWS);
  const waiting = useWaiting(groupId, owner);
  const removed = useRemovedFiles(groupId, owner);
  const has = props.start.hasDocument || rows.length > 0 || waiting.length > 0 || removed.length > 0;
  const [shown, setShown] = useState(has);
  if (has && !shown) setShown(true);
  if (!has && !shown) return null;
  return <PersonNotes {...props} />;
}

/**
 * The shared notes and files of one of a member's contacts, as on a contact's
 * page. The main one is "Notes"; another is `of`, the name it was saved under.
 * When nobody saved them, `planOwner` gives the main contact to write with the first note, and
 * `ensureOwner` makes it before the first file.
 */
export function PersonNotes({
  contactId,
  name,
  of,
  start,
  planOwner,
  ensureOwner,
}: {
  contactId: string;
  name: string;
  of?: string;
  start: NoteStart;
  planOwner?: PlanOwner;
  ensureOwner?: () => Promise<boolean>;
}) {
  const t = useText(providers);
  const { id: groupId, canWrite } = useGroup();
  const [db] = useState(getSync);
  const { ensureSaved, saveError } = useProviderNotes(contactId, start.hasDocument, planOwner);
  const photo = useRecordPhoto("provider", contactId, canWrite, ensureOwner);
  const mentions = useMentionProviders(groupId);
  return (
    <Section
      title={of ? t("page.notesLabel", { name: of }) : t("page.notes")}
      id={of ? `notes-${contactId}` : "notes"}
      description={of ? undefined : canWrite ? t("page.notesHint") : t("page.notesHintViewer")}
      data-person-notes={contactId}
    >
      {saveError && <Message tone="error">{saveError}</Message>}
      <LiveNotesEditor
        label={t("page.notesLabel", { name: of ?? name })}
        db={db}
        documentId={contactId}
        groupId={groupId}
        canWrite={canWrite}
        initial={start.initial}
        ensureSaved={ensureSaved}
        providers={mentions}
        owner={photo.owner}
        onAddPhoto={photo.onAddPhoto}
      />
      {photo.input && <input {...photo.input} />}
      <EntryFiles owner={photo.owner} canAdd={canWrite} look="flush" ensureOwner={ensureOwner} />
    </Section>
  );
}
