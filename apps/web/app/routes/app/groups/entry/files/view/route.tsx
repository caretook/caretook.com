import type { Route } from "./+types/route";
import type { FileOwner } from "@caretook/data/domain";
import type { DocumentRow } from "~/lib/documents/documents.sync";
import type { ProfileSaved } from "~/lib/profiles/profileSave";
import type { DeviceRow, timelineEntries } from "~/lib/sync/schema";
import type { EntryPageRow } from "~/lib/timeline/entryPage.sync";

import { audienceChoices, canChangeEntry, canChangeEntryText, hasFilesSheet } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { isWriterRole } from "@caretook/data/permissions";
import { useMemo } from "react";
import { redirect, useLocation } from "react-router";
import { ReadAgain } from "~/components/documents/ReadAgain";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useFlag } from "~/lib/app-shell/flags";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { useCloseSheet } from "~/lib/app-shell/useCloseSheet";
import { sessionContext } from "~/lib/auth/session";
import { formString } from "~/lib/core/form";
import { liveOwnerQuery, ownerFilesQuery, toDocuments, useOwnerFiles } from "~/lib/documents/documents.sync";
import { openedFromEntry } from "~/lib/documents/entryFileLink";
import { handReading } from "~/lib/documents/readingHandover";
import { removeDocument } from "~/lib/documents/removeDocument";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { useOnline } from "~/lib/sync/useOnline";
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
// sees the entry; a symptom's, vital's or dose's is `timeline/:entryId/files/:documentId`, and a
// provider's, medication's, care period's and todo's is `files/:documentId`
// under its page. Whoever may change the files there (an entry's, not once it is
// rescheduled; a record's, writers) renames and removes it (both gated here too), and marks a photo disturbing or clears the mark,
// online, with Undo.
// A missing or removed file, another owner's, or a deleted owner lands on the
// owner's page; over the timeline, on the timeline, as an entry with a page does.

/** What the address's file is on: each page's route names its own id. */
type OwnerParams = Partial<Record<"entryId" | "providerId" | "medicationId" | "periodId" | "todoId", string>>;
const ownerOf = ({ entryId, providerId, medicationId, periodId, todoId }: OwnerParams): FileOwner => {
  if (providerId) return { noteOf: { subject: "provider", id: providerId } };
  if (medicationId) return { noteOf: { subject: "medication", id: medicationId } };
  if (periodId) return { noteOf: { subject: "carePeriod", id: periodId } };
  if (todoId) return { noteOf: { subject: "todo", id: todoId } };
  return { entryId: entryId ?? "" };
};

/** The owner's row: an entry's in full, a record's for its being there. */
type OwnerRow = DeviceRow<typeof timelineEntries, "id">;

/**
 * Whether someone may rename or remove the owner's files: as Add. An entry's, whoever may change it
 * while it is neither deleted (no row) nor rescheduled; a live record's, writers.
 */
const mayRemoveFile = (
  role: string | null | undefined,
  userId: string | null | undefined,
  owner: FileOwner,
  [row]: readonly OwnerRow[],
) => {
  if (!row) return false;
  if (!("entryId" in owner)) return isWriterRole(role);
  const entry = toTimelineEntry(row as EntryPageRow);
  if (!entry) return false;
  return canChangeEntryText({ mayChange: canChangeEntry({ role, userId, entry }), deleted: false, entry });
};

/** Whether the sheet is over the group's timeline (a symptom's, vital's or dose's file), not the owner's page. */
const overTimeline = (groupId: string, { pathname }: { pathname: string }) =>
  pathname.startsWith(`${appUrls.timeline(groupId)}/`);

/** The page under the sheet: the timeline with its filters, or the owner's. */
const homeOf = (groupId: string, owner: FileOwner, at: { pathname: string; search: string }) =>
  overTimeline(groupId, at)
    ? appUrls.timeline(groupId, withoutSheetParams(at.search))
    : appUrls.fileOwner(groupId, owner);

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db, user } = context.get(sessionContext);
  const owner = ownerOf(params);
  const [ownerRows, rows] = await Promise.all([
    readRows<OwnerRow>(db, liveOwnerQuery(group.id, owner)),
    readRows<DocumentRow>(db, ownerFilesQuery(owner)),
  ]);
  const document = toDocuments(rows).find((d) => d.id === params.documentId);
  const url = new URL(request.url);
  const misplaced =
    overTimeline(group.id, url) && !hasFilesSheet((ownerRows[0] as EntryPageRow | undefined)?.kind);
  if (!ownerRows.length || !document || misplaced) throw redirect(homeOf(group.id, owner, url));
  return { ownerRows, rows, userId: user.id };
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
  const owner = ownerOf(params);
  const [ownerRows, rows] = await Promise.all([
    readRows<OwnerRow>(db, liveOwnerQuery(group.id, owner)),
    readRows<DocumentRow>(db, ownerFilesQuery(owner)),
  ]);
  const document = toDocuments(rows).find((d) => d.id === params.documentId);
  // Only whoever may change the owner's files renames or removes one, as the hidden controls say.
  const mayRemove = mayRemoveFile(group.role, user.id, owner, ownerRows);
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

export default function OwnerFileSheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(profilePages);
  const group = useGroup();
  const online = useOnline();
  const { documentId } = params;
  const owner = useMemo(() => ownerOf(params), [params]);
  // Back to the page it was opened from; opened by a link or a reload, the page under it replaces it.
  const close = useCloseSheet(openedFromEntry, homeOf(group.id, owner, useLocation()));
  const live = liveOwnerQuery(group.id, owner);
  const ownerRows = useLiveQuery<OwnerRow>(live.sql, live.params, loaderData.ownerRows);
  const canRemove = mayRemoveFile(group.role, group.userId, owner, ownerRows);
  const document = useOwnerFiles(owner, loaderData.rows).find((d) => d.id === documentId);
  const { remove, removedHere, removed, busy, refusal } = useDocumentRemoval(close, loaderData.userId);
  const rename = useDocumentRename(loaderData.userId);
  const papers = useFlag("paperwork");
  const labs = useFlag("labScan");
  const kind = "entryId" in owner ? (ownerRows[0] as EntryPageRow | undefined)?.kind : null;
  // Medicines, contacts and results are a writer's to add: for anyone else the text alone is read.
  const checks = group.canWrite && (kind === "paperwork" || (kind === "labResults" && labs));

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
          removed={removed}
          onRemove={remove}
          rename={rename}
          onMark={(reason) => markDocument(document, reason, loaderData.userId)}
          choices={group.role ? audienceChoices(document.kind, group.role) : []}
          onAudience={(audience) => changeAudience(document, audience, loaderData.userId)}
          readAgain={
            papers &&
            canRemove &&
            "entryId" in owner && (
              <ReadAgain
                document={document}
                online={online}
                forUser={loaderData.userId}
                onRead={
                  checks
                    ? (file, searchFull) => {
                        // Its entry's page checks what was read.
                        handReading(owner.entryId, document.id, file, searchFull);
                        close();
                      }
                    : undefined
                }
              />
            )
          }
          onClose={close}
        />
      ) : removedHere ? null : (
        <DocumentGone onClose={close} />
      )}
    </Sheet>
  );
}
