import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";

import { PrintAllergies, PrintConditions } from "~/components/medications";
import { PrintControls } from "~/components/print/controls";
import { loadPrintData, MedicationSheet, usePrintSheet } from "~/components/print/medications";
import { medicationPrint } from "@caretook/data/i18n";
import { appUrls } from "~/lib/app-shell/appUrls";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { getGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { loadAllergies, useAllergies } from "~/lib/medications/allergies.sync";
import { loadConditions, useConditions } from "~/lib/profiles/conditions.sync";

// Shared by web + native. The printable medication sheet: the recipient,
// their current medications, those stopped in the last 90 days, and who to
// call, with the recipient's allergies at the top. Read from the device's local copy (live), so it prints offline.
// On screen it sits in the /app frame; print CSS (`print:hidden` on the
// frame, the `@media print` block in app.css) leaves just the sheet, black
// on white. Printing is the browser's (Print, or Save as PDF).

export const meta = () => [{ title: pageTitle(textOf(medicationPrint)("list.title")) }];

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const [data, allergies, conditions] = await Promise.all([
    loadPrintData(db, params.groupId),
    loadAllergies(db, params.groupId),
    loadConditions(db, params.groupId),
  ]);
  return { ...data, allergies, conditions };
}

/** Live queries keep the sheet current, so nothing reruns the loader but another group. */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (currentUrl.pathname === nextUrl.pathname) return false;
  return defaultShouldRevalidate;
}

export default function MedicationsPrint({ loaderData, params }: Route.ComponentProps) {
  const t = useText(medicationPrint);
  const sheet = usePrintSheet(params.groupId, loaderData);
  const { state: allergies } = useAllergies(params.groupId, loaderData.allergies);
  const { state: conditions } = useConditions(params.groupId, loaderData.conditions);

  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-5 print:max-w-none print:p-0" data-print-page>
      <PrintControls
        groupId={params.groupId}
        back={{ to: appUrls.medicationList(params.groupId), label: t("list.back") }}
      />
      <MedicationSheet
        sheet={sheet}
        groupId={params.groupId}
        allergies={
          <>
            <PrintAllergies state={allergies} />
            <PrintConditions state={conditions} />
          </>
        }
      />
    </main>
  );
}
