import type { Route } from "./+types/route";
import type { DocumentRow } from "~/lib/documents/documents.sync";
import type { ActionResult } from "~/lib/core/api";
import type { ProfileSaved } from "../../../profile/profileSheet";

import { canChangeEntry } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { redirect, useFetcher, useLocation, useNavigate } from "react-router";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { formString } from "~/lib/core/form";
import { entryFilesQuery, toDocuments, useEntryFiles } from "~/lib/documents/documents.sync";
import { openedFromEntry } from "~/lib/documents/entryFileLink";
import { removeDocument } from "~/lib/documents/removeDocument";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { useOnline } from "~/lib/sync/useOnline";
import { entrySql, readEntryRows } from "~/lib/timeline/entryPage.sync";
import { readRows, toTimelineEntry } from "~/lib/timeline/timeline.sync";
import { DocumentGone, DocumentView, markDocument } from "../../../profile/documents/DocumentView";
import { FOR_USER_FIELD, failedProfileSave } from "../../../profile/profileSheet";

// Shared by web + native. `…/entries/:entryId/files/:documentId`: one file of a
// note or event in a sheet (the profile's document view), for everyone who
// sees the entry. Whoever may change the entry removes it, and marks a photo
// disturbing or clears the mark, online, with Undo.
// A missing or removed file, another entry's, or a deleted entry lands on the
// entry's page.

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db, user } = context.get(sessionContext);
  const [entryRows, rows] = await Promise.all([
    readEntryRows(db, params.entryId, group.id),
    readRows<DocumentRow>(db, entryFilesQuery(params.entryId)),
  ]);
  const document = toDocuments(rows).find((d) => d.id === params.documentId);
  if (!entryRows.length || !document) throw redirect(appUrls.entry(group.id, params.entryId));
  return { entryRows, rows, userId: user.id };
}

export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ProfileSaved> {
  const group = getGroup(context);
  const { db, user } = context.get(sessionContext);
  const forUser = formString(await request.formData(), FOR_USER_FIELD);
  const [entryRows, rows] = await Promise.all([
    readEntryRows(db, params.entryId, group.id),
    readRows<DocumentRow>(db, entryFilesQuery(params.entryId)),
  ]);
  const entry = entryRows[0] ? toTimelineEntry(entryRows[0]) : null;
  const document = toDocuments(rows).find((d) => d.id === params.documentId);
  // Only whoever may change the entry removes its files, as the hidden Remove says.
  const mayRemove = !!entry && canChangeEntry({ role: group.role, userId: user.id, entry });
  if (!mayRemove || !document)
    return { ok: false, error: textOf(profilePages)("errors.nothingToDo"), issues: [] };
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
  const navigate = useNavigate();
  const { state } = useLocation() as { state: unknown };
  const { entryId, documentId } = params;
  const closed = useRef(false);
  // Back to the page it was opened from; opened by a link or a reload, the entry's page replaces it.
  const groupId = group.id;
  const close = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    if (openedFromEntry(state)) void navigate(-1);
    else void navigate(appUrls.entry(groupId, entryId), { replace: true, preventScrollReset: true });
  }, [navigate, state, groupId, entryId]);
  const entryRows = useLiveQuery(entrySql, [entryId, group.id], loaderData.entryRows);
  const entry = entryRows[0] ? toTimelineEntry(entryRows[0]) : null;
  const canRemove = !!entry && canChangeEntry({ role: group.role, userId: group.userId, entry });
  const document = useEntryFiles(entryId, loaderData.rows).find((d) => d.id === documentId);
  const fetcher = useFetcher<ActionResult>();
  // Removing it here closes the sheet (rather than saying it's gone); a refused
  // Remove drops the mark, so a later removal elsewhere does say so.
  const [removed, setRemoved] = useState(false);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  useEffect(() => {
    if (removed && result?.ok) close();
  }, [removed, result, close]);
  const removedHere = removed && !(result && !result.ok);
  const remove = () => {
    setRemoved(true);
    void fetcher.submit({ [FOR_USER_FIELD]: loaderData.userId }, { method: "post" });
  };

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
          busy={fetcher.state !== "idle"}
          refusal={result && !result.ok ? result.error : null}
          onRemove={remove}
          onMark={(reason) => markDocument(document, reason, loaderData.userId)}
          onClose={close}
        />
      ) : removedHere ? null : (
        <DocumentGone onClose={close} />
      )}
    </Sheet>
  );
}
