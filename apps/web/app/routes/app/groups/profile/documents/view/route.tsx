import type { Route } from "./+types/route";
import type { DocumentRow } from "~/lib/documents/documents.sync";
import type { ActionResult } from "~/lib/core/api";
import type { ProfileSaved } from "~/lib/profiles/profileSave";

import { documentVisibleTo } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { useEffect, useState } from "react";
import { redirect, useFetcher } from "react-router";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { formString } from "~/lib/core/form";
import { documentsQuery, toDocuments, useDocuments } from "~/lib/documents/documents.sync";
import { removeDocument } from "~/lib/documents/removeDocument";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { readRows } from "~/lib/timeline/timeline.sync";
import { useOnline } from "~/lib/sync/useOnline";
import { failedProfileSave } from "~/lib/profiles/profileSave";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { useCloseProfileSheet } from "../../profileSheet";
import { DocumentGone, DocumentView, markDocument } from "../DocumentView";

// Shared by web + native. `…/profile/documents/:documentId`: one document in
// a sheet over the profile, for anyone who may see its kind: a photo shown, a
// PDF opened in the phone's viewer (online: the file is downloaded and
// decrypted on the device). Writers remove it and mark a photo disturbing or
// clear the mark, online, with Undo. A missing,
// removed or hidden document lands on the profile.

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db, user } = context.get(sessionContext);
  const rows = await readRows<DocumentRow>(db, documentsQuery(group.id));
  const document = toDocuments(rows).find((d) => d.id === params.documentId);
  if (!document || !documentVisibleTo(document.kind, group.role)) throw redirect(appUrls.profile(group.id));
  return { rows, userId: user.id };
}

export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ProfileSaved> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const forUser = formString(await request.formData(), FOR_USER_FIELD);
  const rows = await readRows<DocumentRow>(db, documentsQuery(group.id));
  const document = toDocuments(rows).find((d) => d.id === params.documentId);
  if (!group.canWrite || !document)
    return { ok: false, error: textOf(profilePages)("errors.nothingToDo"), issues: [] };
  try {
    await removeDocument(document, forUser);
    return { ok: true };
  } catch (e) {
    return failedProfileSave(e, forUser);
  }
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function DocumentSheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(profilePages);
  const close = useCloseProfileSheet(params.groupId);
  const group = useGroup();
  const online = useOnline();
  const document = useDocuments(params.groupId, loaderData.rows).find((d) => d.id === params.documentId);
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
          canRemove={group.canWrite}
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
