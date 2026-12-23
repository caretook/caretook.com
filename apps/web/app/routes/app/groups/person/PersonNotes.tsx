import type { NoteStart } from "./loadPerson";

import { providers } from "@caretook/data/i18n";
import { useState } from "react";
import { LiveNotesEditor } from "~/components/notes";
import { Message, Section } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useMentionProviders } from "~/lib/providers/mentionProviders.sync";
import { getSync } from "~/lib/sync";
import { EntryFiles } from "../entry/EntryFiles";
import { useRecordPhoto } from "../entry/useAddPhoto";
import { useProviderNotes } from "../provider/useProviderNotes";

/**
 * The shared notes and files of one of a member's contacts, as on a contact's
 * page. The main one is "Notes"; another is `of`, the name it was saved under.
 * `ensureOwner` makes the main contact at the first change when nobody saved them.
 */
export function PersonNotes({
  contactId,
  name,
  of,
  start,
  ensureOwner,
}: {
  contactId: string;
  name: string;
  of?: string;
  start: NoteStart;
  ensureOwner?: () => Promise<boolean>;
}) {
  const t = useText(providers);
  const { id: groupId, canWrite } = useGroup();
  const [db] = useState(getSync);
  const { ensureSaved, saveError } = useProviderNotes(contactId, start.hasDocument, ensureOwner);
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
