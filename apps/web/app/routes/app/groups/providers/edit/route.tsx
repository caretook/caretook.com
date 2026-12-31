import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { ProviderRow } from "~/lib/providers/providers.sync";

import { Trash2 } from "lucide-react";
import { providerParts, providers as providersText } from "@caretook/data/i18n";
import { useEffect } from "react";
import { redirect, useFetcher } from "react-router";
import { formString } from "~/lib/core/form";
import { getGroup } from "~/lib/app-shell/group";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { useText } from "~/lib/i18n/useText";
import { sessionContext } from "~/lib/auth/session";
import { mayEditContact } from "~/lib/providers/contactAccess";
import { deleteProvider } from "~/lib/providers/deleteProvider";
import { providerQuery, toProvider, updateProvider } from "~/lib/providers/providers.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { QuickTags } from "~/components/tags";
import { Button, Message, Sheet } from "~/components/ui";
import { ProviderForm } from "~/components/providers";
import { issuesForRows, providerFromForm } from "~/lib/providers/providerFormData";
import { useCloseProviderSheet, useProvidersOutlet } from "../providerSheet";
import { editProviderGuard } from "../providerSheetGuard";

// Shared by web + native. `contacts/:providerId/edit`: the edit sheet, over
// the directory, with Delete (soft, at once, with the toast's Undo). A
// place people are still at is refused, said in the sheet. Someone who may not edit them
// (`mayEditContact`), and a provider that's missing, deleted or in another group, land
// on the list. Its Tags row (`QuickTags`) sits under the form: each tap is its
// own local write, never part of Save. Delete comes last, under Tags, as on the
// medication, entry and todo sheets. A save offers Undo (`recordEdit`).

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const [row] = await readRows<ProviderRow>(db, providerQuery(params.providerId));
  const provider = row ? toProvider(row) : null;
  const decision = editProviderGuard({
    groupId: group.id,
    search: new URL(request.url).search,
    canWrite: !!provider && mayEditContact(group.role, db.userId, provider),
    provider,
  });
  if ("redirect" in decision) throw redirect(decision.redirect);
  return { provider: decision.sheet };
}

/** Local writes; the list's live query shows them, and PowerSync uploads them. */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const id = params.providerId;
  const form = await request.formData();
  if (formString(form, "intent") === "remove") return deleteProvider(db, id);
  const { input: typed, phoneRows } = providerFromForm(form);
  const [row] = await readRows<ProviderRow>(db, providerQuery(id));
  const stored = row && toProvider(row);
  // A member's: how to reach them is on their own sheet, so it stays as saved.
  const input = stored?.memberId
    ? { ...typed, phones: stored.phones, email: stored.email, address: stored.address }
    : typed;
  const result = await updateProvider(db, id, input);
  if (!result.ok) return { ...result, issues: issuesForRows(result.issues, phoneRows) };
  const before = stored;
  if (!before) return { ok: true };
  // Undo writes the changed fields back through the same save.
  const [savedRow] = await readRows<ProviderRow>(db, providerQuery(id));
  const saved = savedRow && toProvider(savedRow);
  const { newPlaces: _typed, placesBefore: _opened, ...fields } = input;
  recordEdit({
    groupId: group.id,
    name: saved?.name || input.name,
    key: `provider:${id}`,
    before: { ...before, placeIds: [...before.placeIds].sort() },
    // The places typed by name have ids by now.
    after: { ...fields, placeIds: [...(saved?.placeIds ?? input.placeIds)].sort() },
    write: (prior) => updateProvider(db, id, prior),
  });
  return { ok: true };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function EditProviderSheet({ loaderData }: Route.ComponentProps) {
  const t = useText(providersText);
  const tForm = useText(providerParts);
  const { provider } = loaderData;
  const { providers } = useProvidersOutlet();
  const close = useCloseProviderSheet();
  const remover = useFetcher<ActionResult>();

  // Deleted: nothing has it any more, its own page least of all, so close the sheet.
  useEffect(() => {
    if (remover.state === "idle" && remover.data?.ok) close(true);
  }, [remover.state, remover.data, close]);
  const refusal = remover.state === "idle" && remover.data && !remover.data.ok ? remover.data.error : null;

  return (
    <Sheet
      guardChanges
      isOpen
      onOpenChange={(open) => !open && close()}
      title={t("sheets.edit", { name: provider.name })}
    >
      <ProviderForm
        key={provider.id}
        provider={provider}
        providers={providers}
        onDone={() => close()}
        onCancel={() => close()}
      />
      <div className="mt-4" data-provider-edit-tags="">
        <QuickTags
          look="row"
          target="provider"
          recordId={provider.id}
          label={provider.name}
          createdBy={provider.createdBy}
          max={null}
        />
      </div>
      {/* Its own row, away from Save, as a medication's. A member's contact is separated first. */}
      {!provider.memberId && (
        <div className="border-base-300 mt-3 border-t pt-3">
          <Button
            variant="dangerQuiet"
            size="sm"
            icon={Trash2}
            onClick={() => void remover.submit({ intent: "remove" }, { method: "post" })}
          >
            {tForm("form.delete")}
          </Button>
        </div>
      )}
      {refusal && (
        <Message tone="error" data-provider-delete-refusal="">
          {refusal}
        </Message>
      )}
    </Sheet>
  );
}
