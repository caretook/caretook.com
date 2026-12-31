import type { VisitPrepTarget } from "./useVisitPrep";

import { useState } from "react";
import { useNavigate } from "react-router";
import { visitPrepSheet } from "@caretook/data/i18n";
import { HelpPageLink } from "~/components/shell";
import { Button, Loading, Message, Sheet, unfinishedDay } from "~/components/ui";
import { DateTimeField } from "~/components/ui/date";
import { appUrls } from "~/lib/app-shell/appUrls";
import { feltSave } from "~/lib/core/savedTap";
import { dateText } from "~/lib/care-periods/periodDisplay";
import { upcomingTitle } from "~/lib/appointments/upcomingLabels";
import { useText } from "~/lib/i18n/useText";
import { useVisitPrepPreview } from "./useVisitPrepPreview";
import { VisitPrepLines } from "./VisitPrepLines";

/**
 * Preparing for a visit: where the window starts (the last visit with the
 * appointment's providers, else 30 days back; editable), a preview of the
 * section, and Insert, which puts it at the top of the appointment's live
 * notes. Everything is local, so it works offline.
 */
export function VisitPrepSheet({
  target,
  groupId,
  openAfter,
  openState,
  onClose,
}: {
  target: VisitPrepTarget;
  groupId: string;
  /** Open the appointment's page once it's in. */
  openAfter: boolean;
  /** The page's history state when it's opened (its opener, for its Back). */
  openState?: object;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const t = useText(visitPrepSheet);
  const prep = useVisitPrepPreview(groupId, target.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = upcomingTitle({ kind: "event", title: target.title });
  const { found, timeZone } = prep;

  const insert = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await prep.insert();
    setBusy(false);
    if (problem) return setError(problem);
    feltSave("form");
    onClose();
    if (openAfter) void navigate(appUrls.entry(groupId, target.id), { state: openState });
  };

  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && onClose()} title={t("title", { title })}>
      <form
        className="space-y-3"
        data-visit-prep-sheet=""
        onSubmit={(e) => {
          e.preventDefault();
          if (!unfinishedDay(e.currentTarget)) void insert();
        }}
      >
        {found && timeZone ? (
          <>
            <p className="text-muted text-sm" data-visit-window>
              {found.lastVisit
                ? t("fromLastVisit", {
                    visit: upcomingTitle({ kind: "event", title: found.lastVisit.title }),
                    date: dateText(found.lastVisit.occurredAt, timeZone, prep.now),
                  })
                : t("noEarlierVisit")}
            </p>
            <DateTimeField
              label={t("startFrom")}
              required
              defaultValue={found.from}
              max={prep.now.toISOString()}
              timeZone={timeZone}
              onChange={(iso) => {
                prep.setFrom(iso);
                setError(null);
              }}
            />
          </>
        ) : (
          <Loading label={t("reading")} />
        )}

        <section
          aria-labelledby="visit-prep-preview"
          className="rounded-box border-base-300 bg-base-200/40 max-h-[50vh] overflow-y-auto border p-3"
          data-visit-prep-preview=""
        >
          <h3 id="visit-prep-preview" className="text-muted mb-1 text-xs font-semibold uppercase">
            {t("preview")}
          </h3>
          {prep.lines ? <VisitPrepLines lines={prep.lines} /> : <p className="text-sm">…</p>}
        </section>

        <p className="text-muted text-sm">{t("notes")}</p>
        {error && <Message tone="error">{error}</Message>}
        <Button
          type="submit"
          variant="primary"
          block
          busy={busy}
          busyLabel={t("inserting")}
          disabled={!prep.lines}
        >
          {t("insert")}
        </Button>
        <HelpPageLink page="appointment" />
      </form>
    </Sheet>
  );
}
