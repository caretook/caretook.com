import type { Route } from "./+types/route";
import type { DocumentKind, FileAudience } from "@caretook/data/domain";
import type { FieldIssue } from "~/lib/core/api";
import type { ProfileSaved } from "~/lib/profiles/profileSave";

import { DOCUMENT_KINDS, FILE_AUDIENCES } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { DOCUMENT_NAME_MAX } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { redirect } from "react-router";
import { Sheet, toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { formString } from "~/lib/core/form";
import { addDocument } from "~/lib/documents/addDocument";
import { filesAddable } from "~/lib/documents/filesAddable";
import { errorText } from "~/lib/i18n/errorText";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { failedProfileSave } from "~/lib/profiles/profileSave";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { useCloseProfileSheet } from "../../profileSheet";
import { DocumentForm } from "../DocumentForm";

// Shared by web + native. `…/profile/documents/new`: the sheet over the
// profile where writers add a document (a photo or a PDF, and what it is).
// The device prepares and encrypts the file, uploads it through
// `documents.begin` and `documents.confirm`, and waits for it to sync back
// (a toast says so when it hasn't arrived in time). With no connection it
// keeps the file on the device to upload later, and a toast says so.
// Anyone else, and everyone on the demo (`filesAddable`), lands on the profile's documents.

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  if (!group.canWrite || !filesAddable()) throw redirect(appUrls.profile(group.id));
  const { user } = context.get(sessionContext);
  return { userId: user.id };
}

const isAudience = (value: string): value is FileAudience => FILE_AUDIENCES.some((a) => a === value);

const isKind = (value: string): value is DocumentKind => DOCUMENT_KINDS.some((kind) => kind === value);

/** A 403 from the documents service (`notAllowed`, `notAdder`), which its own words explain. */
const isDocumentsForbidden = (e: unknown) =>
  e instanceof ORPCError &&
  e.code === "FORBIDDEN" &&
  String((e.data as { code?: unknown } | undefined)?.code).startsWith("documentService:");

export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ProfileSaved> {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const t = textOf(profilePages);
  const form = await request.formData();
  const forUser = formString(form, FOR_USER_FIELD);
  const kind = formString(form, "kind");
  const audience = formString(form, "audience");
  const name = formString(form, "name").trim();
  const file = form.get("file");

  const issues: FieldIssue[] = [];
  if (!(file instanceof Blob) || !file.size)
    issues.push({ path: "file", message: t("documents.refused.chooseFile") });
  if (!isKind(kind)) issues.push({ path: "kind", message: t("errors.chooseOption") });
  // No level posted leaves it to the server; one the sheet can't read is refused, never defaulted.
  if (audience && !isAudience(audience)) issues.push({ path: "audience", message: t("errors.chooseOption") });
  if (!name) issues.push({ path: "name", message: t("errors.enterName") });
  else if (name.length > DOCUMENT_NAME_MAX)
    issues.push({ path: "name", message: t("errors.tooLong", { max: String(DOCUMENT_NAME_MAX) }) });
  if (issues.length || !(file instanceof Blob) || !isKind(kind))
    return { ok: false, error: t("errors.check"), issues };

  const added = await addDocument(db, {
    groupId: params.groupId,
    target: { kind },
    name,
    file,
    forUser,
    ...(isAudience(audience) ? { audience } : {}),
    whenOffline: "wait",
  });
  if (added.ok && added.waiting) {
    toast({ message: t("documents.waiting.saved") });
    return { ok: true };
  }
  if (added.ok) {
    // Added on the server but not yet synced here: the sheet closes, and the toast says it is on its way.
    if (!added.arrived) toast({ message: t("documents.sheet.notYetHere") });
    return { ok: true };
  }
  // The documents service's 403s say why in their own words; other server errors take the
  // profile's shared path (whose 403 is the generic one); the device's own refusals have its words.
  if (added.refusal === "failed" && isDocumentsForbidden(added.error))
    return { ok: false, error: errorText(added.error), issues: [] };
  if (added.refusal === "failed") return failedProfileSave(added.error, forUser);
  if (added.refusal === "uploadFailed")
    console.error(`Couldn't upload document ${added.id}: the store answered ${added.status}`);
  return { ok: false, error: t(`documents.refused.${added.refusal}`), issues: [] };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function NewDocumentSheet({ params }: Route.ComponentProps) {
  const close = useCloseProfileSheet(params.groupId);
  const t = useText(profilePages);
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("documents.sheet.title")}>
      <DocumentForm onDone={close} onCancel={close} />
    </Sheet>
  );
}
