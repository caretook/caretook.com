import type { Measure } from "@caretook/data/schema";
import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";

import { settings } from "@caretook/data/i18n";
import { UNIT_LABEL, UNIT_OPTIONS, unitChoicesZSchema } from "@caretook/data/schema";
import { useFetcher } from "react-router";
import { SaveRow, SettingsCard, SettingsPage } from "~/components/settings";
import { ChoiceGroup } from "~/components/ui";
import { toActionResult } from "~/lib/core/api";
import { formString } from "~/lib/core/form";
import { loadSettings, saveSettings, useMySettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { settingsMeta } from "../settingsTitle";

// `/app/settings/units`. Shared by web + native: client-only data
// (clientLoader/clientAction). Units save through `saveSettings`, like the
// timeline layout: cached at once, and kept pending on this device while
// offline (the next online `loadSettings` sends them).

export const meta = () => settingsMeta("units");

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return { userId: user.id, ...(await loadSettings(request, user.id)) };
}

const MEASURES: Measure[] = ["temperature", "weight", "glucose", "volume", "energy"];

/** "Saved.", or, offline, saved on this device and pending. */
type UnitsResult = ActionResult | { ok: true; pending: true };

export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<UnitsResult> {
  const { user } = context.get(sessionContext);
  const form = await request.formData();
  const units = Object.fromEntries(MEASURES.map((measure) => [measure, formString(form, measure)]));
  const parsed = unitChoicesZSchema.safeParse(units);
  if (!parsed.success) return { ok: false, error: textOf(settings)("units.choose"), issues: [] };
  try {
    const outcome = await saveSettings(user.id, { units: parsed.data });
    return outcome === "pending" ? { ok: true, pending: true } : { ok: true };
  } catch (e) {
    return toActionResult(e);
  }
}

export default function UnitsSettings({ loaderData }: Route.ComponentProps) {
  const t = useText(settings);
  // The settings store's units: a background refresh bringing another
  // device's change resets the form to them (`key`).
  const { units } = useMySettings(loaderData.userId, loaderData);
  const fetcher = useFetcher<UnitsResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;

  return (
    <SettingsPage title={t("pages.units.label")}>
      <SettingsCard>
        <fetcher.Form key={JSON.stringify(units)} method="post" className="space-y-1">
          <p className="text-muted text-sm">{t("units.help")}</p>
          {MEASURES.map((measure) => (
            <ChoiceGroup
              key={measure}
              name={measure}
              label={t(`units.measure.${measure}`)}
              options={UNIT_OPTIONS[measure].map((unit) => ({ value: unit, label: UNIT_LABEL[unit] }))}
              defaultValue={units[measure]}
            />
          ))}
          <SaveRow
            busy={fetcher.state !== "idle"}
            result={result}
            savedText={result && "pending" in result ? t("saved.pending") : undefined}
          />
        </fetcher.Form>
      </SettingsCard>
    </SettingsPage>
  );
}
