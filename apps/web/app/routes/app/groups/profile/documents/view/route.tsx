import type { Route } from "./+types/route";
import type { DocumentRow } from "~/lib/documents/documents.sync";
import type { ProfileSaved } from "~/lib/profiles/profileSave";

import { audienceChoices, fileVisibleTo } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { redirect } from "react-router";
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
import { changeAudience, DocumentGone, DocumentView, markDocument } from "../DocumentView";
import { useDocumentRemoval } from "../useDocumentRemoval";
import { renameDocument, renameRequested, useDocumentRename } from "../useDocumentRename";

// Shared by web + native. `…/profile/documents/:documentId`: one document in
// a sheet over the profile, for anyone who may see its kind: a photo shown, a
// PDF opened in the phone's viewer (online: the file is downloaded and
// decrypted on the device). Writers rename and remove it and mark a photo
// disturbing or clear the mark, online, with Undo (each gated here too). A missing,
// removed or hidden document lands on the profile.

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db, user } = context.get(sessionContext);
  const rows = await readRows<DocumentRow>(db, documentsQuery(group.id));
  const document = toDocuments(rows).find((d) => d.id === params.documentId);
  if (!document || !fileVisibleTo(document, group.role)) throw redirect(appUrls.profile(group.id));
  return { rows, userId: user.id };
}

export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ProfileSaved> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  const forUser = formString(form, FOR_USER_FIELD);
  const name = renameRequested(form);
  const rows = await readRows<DocumentRow>(db, documentsQuery(group.id));
  const document = toDocuments(rows).find((d) => d.id === params.documentId);
  if (!group.canWrite || !document)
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

export default function DocumentSheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(profilePages);
  const close = useCloseProfileSheet(params.groupId);
  const group = useGroup();
  const online = useOnline();
  const document = useDocuments(params.groupId, loaderData.rows).find((d) => d.id === params.documentId);
  const { remove, removedHere, busy, refusal } = useDocumentRemoval(close, loaderData.userId);
  const rename = useDocumentRename(loaderData.userId);

  return (
    <Sheet
      guardChanges="[data-document-rename]"
      isOpen
      onOpenChange={(open) => !open && close()}
      title={document?.name ?? t("documents.view.title")}
    >
      {document ? (
        <DocumentView
          document={document}
          canRemove={group.canWrite}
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
