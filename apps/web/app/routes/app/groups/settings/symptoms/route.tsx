import type { Route } from "./+types/route";
import type { Answered } from "../../../settings/account/refusedFor";
import type { SymptomCatalogRow as Row } from "~/lib/timeline/symptomCatalogPage.sync";

import { entryWords, members } from "@caretook/data/i18n";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { EmptyState, List } from "~/components/ui";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { formString } from "~/lib/core/form";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { rpc } from "~/lib/core/rpc";
import {
  splitByArchived,
  symptomCatalogPageQuery,
  useSymptomCatalogPage,
} from "~/lib/timeline/symptomCatalogPage.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { FOR_USER_FIELD } from "../../../settings/account/refusedFor";
import { failedSaveFor } from "../api";
import { symptomCatalogAccess } from "../groupSettings";
import { SymptomCatalogRow } from "./SymptomCatalogRow";

// `…/settings/symptoms`. Shared by web + native.
// The group's symptom catalog from the device's copy (live, so an archive
// arriving by sync moves its row): the active symptoms A to Z, each with how
// many live entries use it, then the archived ones. A merged symptom (a
// tombstone) isn't listed. Archive and Unarchive are server-set, so they go
// through the API: online only, for writers (`symptomCatalogAccess`).
// Delete (`DeleteSymptomDialog`) is `replace`,
// for owners, online: the symptom's entries move to another active one and
// it becomes a tombstone, which leaves the list once it syncs back.

export const meta = () => {
  const t = textOf(entryWords);
  return [{ title: pageTitle(t("symptoms.title"), t("symptoms.section")) }];
};

export { shouldRevalidate } from "../api";

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db, user } = context.get(sessionContext);
  const rows = await readRows<Row>(db, symptomCatalogPageQuery(params.groupId));
  return { userId: user.id, rows };
}

/**
 * Every change is made as the user the page was shown to, not the session's:
 * its check may have found someone else since.
 */
export async function clientAction({ request, params }: Route.ClientActionArgs): Promise<Answered> {
  const { groupId } = params;
  const form = await request.formData();
  const intent = formString(form, "intent");
  const id = formString(form, "id");
  const forUser = formString(form, FOR_USER_FIELD);
  const asShownTo = { context: { forUser } };
  try {
    if (intent === "archive") await rpc.timeline.symptomTypes.archive({ groupId, id }, asShownTo);
    else if (intent === "unarchive") await rpc.timeline.symptomTypes.unarchive({ groupId, id }, asShownTo);
    // `members` comes with `failedSaveFor` (../api), which every settings page loads.
    else return { ok: false, error: textOf(members)("unknownAction"), issues: [] };
    return { ok: true };
  } catch (e) {
    return failedSaveFor(e, forUser);
  }
}

export default function GroupSymptoms({ loaderData }: Route.ComponentProps) {
  const t = useText(entryWords);
  const group = useGroup();
  const { userId } = loaderData;
  const rows = useSymptomCatalogPage(group.id, loaderData.rows);
  const { active, archived } = splitByArchived(rows);
  const { archive, replace } = symptomCatalogAccess(group.id, group.role);
  const othersThan = (row: Row) => active.filter((r) => r.id !== row.id);

  return (
    // Another user is another page: no dialog the last one opened is left in it.
    <SettingsPage key={userId} title={t("symptoms.title")}>
      <SettingsCard id="symptoms">
        <p className="text-muted text-sm">{t("symptoms.about")}</p>
        {active.length ? (
          <List label={t("symptoms.list")} data-symptom-list="active">
            {active.map((row) => (
              <SymptomCatalogRow
                key={row.id}
                userId={userId}
                groupId={group.id}
                row={row}
                canArchive={archive}
                canDelete={replace}
                others={othersThan(row)}
              />
            ))}
          </List>
        ) : (
          <EmptyState data-symptoms-empty="">
            {archived.length ? t("symptoms.allArchived") : t("symptoms.none")}
          </EmptyState>
        )}
      </SettingsCard>
      {archived.length > 0 && (
        <SettingsCard id="symptoms-archived" title={t("symptoms.archived")}>
          <List label={t("symptoms.archivedList")} data-symptom-list="archived">
            {archived.map((row) => (
              <SymptomCatalogRow
                key={row.id}
                userId={userId}
                groupId={group.id}
                row={row}
                canArchive={archive}
                canDelete={replace}
                others={othersThan(row)}
              />
            ))}
          </List>
        </SettingsCard>
      )}
    </SettingsPage>
  );
}
