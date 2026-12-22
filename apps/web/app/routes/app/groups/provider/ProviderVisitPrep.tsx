import type { ProviderEventRow } from "~/lib/appointments/visitPrep.sync";

import { providers } from "@caretook/data/i18n";
import { ClipboardList } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { RecordLink } from "~/components/links";
import { Button, ConfirmDialog, Section } from "~/components/ui";
import { useVisitPrep } from "~/components/visitPrep";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { useEntryOpenerState } from "~/lib/timeline/entryOrigin";
import { useLiveQuery } from "~/lib/sync";
import { useNow } from "~/lib/live-notes/editors.sync";
import { providerEventsQuery, toVisitEvents } from "~/lib/appointments/visitPrep.sync";
import { nextUp } from "~/lib/appointments/upcoming";
import { upcomingTitle, upcomingWhen } from "~/lib/appointments/upcomingLabels";

const NO_ROWS: ProviderEventRow[] = [];
const TICK_MS = 60_000;

/**
 * "Prepare for a visit" on a provider's page (writers): it opens the visit
 * prep sheet for their next appointment (the soonest upcoming, not cancelled
 * event linked to them), then that appointment's page. "Next: …" beside it
 * opens that page itself. With none coming up,
 * it offers to add one, with the day picked first and the provider linked.
 * Either page's Back returns here (B-936).
 */
export function ProviderVisitPrep({
  groupId,
  providerId,
  providerName,
}: {
  groupId: string;
  providerId: string;
  providerName: string;
}) {
  const t = useText(providers);
  const language = useLanguage();
  const navigate = useNavigate();
  const query = providerEventsQuery([providerId]);
  const rows = useLiveQuery<ProviderEventRow>(query.sql, query.params, NO_ROWS);
  const now = useNow(TICK_MS);
  const next = useMemo(() => nextUp(toVisitEvents(rows), new Date(now)).next, [rows, now]);
  const opener = useEntryOpenerState();
  const prep = useVisitPrep(groupId, true, { openAfter: true, openState: opener });
  const [offer, setOffer] = useState(false);

  return (
    <Section title={t("visits.title")} id="visits">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-provider-visit-prep="">
        <Button
          variant="outlined"
          size="sm"
          icon={ClipboardList}
          data-prepare-visit=""
          onClick={() => (next ? prep.ask({ id: next.id, title: next.title }) : setOffer(true))}
        >
          {t("visits.prepare")}
        </Button>
        {next && (
          <RecordLink
            to={appUrls.entry(groupId, next.id)}
            state={opener}
            icon={KIND_META.event.Icon}
            accent={KIND_META.event.accent}
            data-next-visit=""
          >
            {t("visits.next", {
              title: upcomingTitle({ kind: "event", title: next.title }, language),
              when: upcomingWhen(next, new Date(now), {}, language),
            })}
          </RecordLink>
        )}
        {prep.sheet}
        <ConfirmDialog
          open={offer}
          title={t("visits.none", { name: providerName })}
          message={t("visits.noneHelp")}
          confirmLabel={t("visits.add")}
          onClose={() => setOffer(false)}
          onConfirm={() => {
            setOffer(false);
            void navigate(appUrls.newAppointmentWith(groupId, providerId), { state: opener });
          }}
        />
      </div>
    </Section>
  );
}
