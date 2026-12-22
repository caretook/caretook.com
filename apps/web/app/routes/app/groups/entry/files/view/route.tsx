import type { Route } from "./+types/route";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { DocumentRow } from "~/lib/documents/documents.sync";
import type { ProfileSaved } from "~/lib/profiles/profileSave";

import { audienceChoices, canChangeEntry, canChangeEntryText } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { redirect, useLocation } from "react-router";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { useCloseSheet } from "~/lib/app-shell/useCloseSheet";
import { sessionContext } from "~/lib/auth/session";
import { formString } from "~/lib/core/form";
import { ownerFilesQuery, toDocuments, useOwnerFiles } from "~/lib/documents/documents.sync";
import { openedFromEntry } from "~/lib/documents/entryFileLink";
import { removeDocument } from "~/lib/documents/removeDocument";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { useOnline } from "~/lib/sync/useOnline";
import { entrySql, readEntryRows } from "~/lib/timeline/entryPage.sync";
import { readRows, toTimelineEntry } from "~/lib/timeline/timeline.sync";
import { withoutSheetParams } from "~/lib/timeline/urls";
import {
  changeAudience,
  DocumentGone,
  DocumentView,
  markDocument,
} from "../../../profile/documents/DocumentView";
import { useDocumentRemoval } from "../../../profile/documents/useDocumentRemoval";
import {
  renameDocument,
  renameRequested,
  useDocumentRename,
} from "../../../profile/documents/useDocumentRename";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { failedProfileSave } from "~/lib/profiles/profileSave";

// Shared by web + native. `…/entries/:entryId/files/:documentId`: one file of a
// note or event in a sheet (the profile's document view), for everyone who
// sees the entry; a symptom's is `timeline/:entryId/files/:documentId`. Whoever may change the entry's files (not once it is
// rescheduled) renames and removes it (both gated here too), and marks a photo disturbing or clears the mark,
// online, with Undo.
// A missing or removed file, another entry's, or a deleted entry lands on the
// entry's page; over the timeline, on the timeline, as anything but a symptom does.

/**
 * Whether someone may rename or remove the entry's files: as Add, whoever may change the
 * entry while it is neither deleted (no row) nor rescheduled.
 */
const mayRemoveFile = (
  role: string | null | undefined,
  userId: string | null | undefined,
  entry: TimelineEntry | null,
) =>
  !!entry &&
  canChangeEntryText({ mayChange: canChangeEntry({ role, userId, entry }), deleted: false, entry });

/** Whether the sheet is over the group's timeline (a symptom's file), not the entry's page. */
const overTimeline = (groupId: string, { pathname }: { pathname: string }) =>
  pathname.startsWith(`${appUrls.timeline(groupId)}/`);

/** The page under the sheet: the timeline with its filters, or the entry's. */
const homeOf = (groupId: string, entryId: string, at: { pathname: string; search: string }) =>
  overTimeline(groupId, at)
    ? appUrls.timeline(groupId, withoutSheetParams(at.search))
    : appUrls.entry(groupId, entryId);

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db, user } = context.get(sessionContext);
  const [entryRows, rows] = await Promise.all([
    readEntryRows(db, params.entryId, group.id),
    readRows<DocumentRow>(db, ownerFilesQuery({ entryId: params.entryId })),
  ]);
  const document = toDocuments(rows).find((d) => d.id === params.documentId);
  const url = new URL(request.url);
  const misplaced = overTimeline(group.id, url) && entryRows[0]?.kind !== "symptom";
  if (!entryRows.length || !document || misplaced) throw redirect(homeOf(group.id, params.entryId, url));
  return { entryRows, rows, userId: user.id };
}

export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ProfileSaved> {
  const group = getGroup(context);
  const { db, user } = context.get(sessionContext);
  const form = await request.formData();
  const forUser = formString(form, FOR_USER_FIELD);
  const name = renameRequested(form);
  const [entryRows, rows] = await Promise.all([
    readEntryRows(db, params.entryId, group.id),
    readRows<DocumentRow>(db, ownerFilesQuery({ entryId: params.entryId })),
  ]);
  const entry = entryRows[0] ? toTimelineEntry(entryRows[0]) : null;
  const document = toDocuments(rows).find((d) => d.id === params.documentId);
  // Only whoever may change the entry's files renames or removes one, as the hidden controls say.
  const mayRemove = mayRemoveFile(group.role, user.id, entry);
  if (!mayRemove || !document)
    return { ok: false, error: textOf(profilePages)("errors.nothingToDo"), issues: [] };
  if (name) return renameDocument(document, name, forUser);
  try {
    await removeDocument(document, forUser);
    return { ok: true };
  } catch (e) {
    return failedProfileSave(e, forUser);
  }
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function EntryFileSheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(profilePages);
  const group = useGroup();
  const online = useOnline();
  const { entryId, documentId } = params;
  // Back to the page it was opened from; opened by a link or a reload, the page under it replaces it.
  const close = useCloseSheet(openedFromEntry, homeOf(group.id, entryId, useLocation()));
  const entryRows = useLiveQuery(entrySql, [entryId, group.id], loaderData.entryRows);
  const entry = entryRows[0] ? toTimelineEntry(entryRows[0]) : null;
  const canRemove = mayRemoveFile(group.role, group.userId, entry);
  const document = useOwnerFiles({ entryId }, loaderData.rows).find((d) => d.id === documentId);
  const { remove, removedHere, busy, refusal } = useDocumentRemoval(close, loaderData.userId);
  const rename = useDocumentRename(loaderData.userId);

  return (
    <Sheet
      isOpen
      onOpenChange={(open) => !open && close()}
      title={document?.name ?? t("documents.view.title")}
    >
      {document ? (
        <DocumentView
          document={document}
          canRemove={canRemove}
          online={online}
          busy={busy}
          refusal={refusal}
          onRemove={remove}
          rename={rename}
          onMark={(reason) => markDocument(document, reason, loaderData.userId)}
          choices={group.role ? audienceChoices(document.kind, group.role) : []}
          onAudience={(audience) => changeAudience(document, audience, loaderData.userId)}
          onClose={close}
        />
      ) : removedHere ? null : (
        <DocumentGone onClose={close} />
      )}
    </Sheet>
  );
}
