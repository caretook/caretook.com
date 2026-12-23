import { labelWords, providers } from "@caretook/data/i18n";
import { conditionStatus } from "@caretook/data/labels/conditions";
import { HeartPulse } from "lucide-react";
import { Link } from "react-router";
import { IconChip, List, PRESS_BG, Section } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useProviderConditions } from "~/lib/profiles/conditionProviders.sync";
import { spanText } from "~/lib/profiles/conditions";
import { PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";

/** What this provider does for it: "Diagnosed", "Manages", or "Diagnosed and Manages" (the words' key). */
const roleOf = (c: { diagnosed: boolean; manages: boolean }) =>
  c.diagnosed && c.manages ? "both" : c.diagnosed ? "diagnosed" : c.manages ? "manages" : null;

/**
 * The conditions this provider diagnosed or manages,
 * active first, live (a condition added, resolved or deleted on another
 * device shows without a reload). Each opens its sheet over the profile;
 * closing it comes back here. Nothing shows for a provider with none.
 */
export function ProviderConditions({
  groupId,
  providerIds,
}: {
  groupId: string;
  providerIds: readonly string[];
}) {
  const t = useText(providers);
  const words = useWords();
  const conditions = useProviderConditions(groupId, providerIds);
  if (conditions.length === 0) return null;

  return (
    <Section title={t("conditions.title")} id="conditions" data-provider-conditions="">
      <List>
        {conditions.map((c) => {
          const role = roleOf(c);
          const span = spanText(c);
          return (
            <li key={c.id}>
              <Link
                to={appUrls.condition(groupId, c.id)}
                state={PROFILE_SHEET_STATE}
                className={`hover:bg-base-200/50 ${PRESS_BG} flex items-center gap-3 px-3 py-2.5`}
                data-condition-id={c.id}
              >
                <IconChip icon={HeartPulse} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium" data-condition-name>
                    {c.name}
                  </span>
                  <span className="text-muted block text-sm">
                    <span data-condition-role>{role && t(`conditions.${role}`)}</span>
                    {c.status === "resolved" && ` · ${labelWords({ conditionStatus }, "resolved", words)}`}
                    {span && ` · ${span}`}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </List>
    </Section>
  );
}
