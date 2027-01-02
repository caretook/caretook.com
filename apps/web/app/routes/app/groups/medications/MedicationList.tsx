import type { MedicationStatus, MedicationType, DueDoses } from "@caretook/data/schema";
import type { MedicationList as Listed } from "~/lib/medications/medicationList";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { LocalMedication } from "~/lib/medications/medications.sync";
import type { TagsByRecord } from "~/lib/providers/providerDirectory";

import { medicationPages } from "@caretook/data/i18n";
import { useCallback, useState } from "react";
import { useLocation } from "react-router";
import { useScheduleOffer } from "~/components/medications";
import { EmptyState, List, TITLE_SUB } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { useText } from "~/lib/i18n/useText";
import { MedicationListItem } from "./MedicationListItem";

/** What each row's Log needs: whether the viewer writes, and today's doses. */
type Logging = { canWrite: boolean; due: DueDoses; dueReady: boolean };
/** The rows whose schedule's strip is open, and what opens one. */
type Strips = { open: ReadonlySet<string>; onStrip: (medicationId: string) => void };

function Rows({
  medications,
  passes,
  label,
  logging,
  strips,
  recordTags,
}: {
  medications: LocalMedication[];
  passes: readonly LocalPass[];
  label: string;
  logging: Logging;
  strips: Strips;
  recordTags?: TagsByRecord;
}) {
  return (
    <List label={label}>
      {medications.map((m) => (
        <MedicationListItem
          key={m.id}
          medication={m}
          passes={passes}
          tags={recordTags?.get(m.id)}
          strip={strips.open.has(m.id)}
          onStrip={strips.onStrip}
          {...logging}
        />
      ))}
    </List>
  );
}

/**
 * The medication list: current medications first, then the completed and
 * discontinued ones below, or why nothing shows. A status line announces how
 * many match after each search or filter. The route composes it (a Today
 * section goes above it later).
 */
export function MedicationList({
  total,
  list,
  passes,
  text,
  status,
  types = [],
  due,
  dueReady,
  tagged = false,
  recordTags,
}: {
  /** Every medication in the group (not deleted), before filtering. */
  total: number;
  list: Listed<LocalMedication>;
  /** The group's passes, deleted ones too: schedules read by pass name. */
  passes: readonly LocalPass[];
  /** What's typed in the search box. */
  text: string;
  status: MedicationStatus | null;
  /** The types chosen: one names the kind in the empty line, none or several read as medications. */
  types?: readonly MedicationType[];
  /** Today's doses (`useDueDoses`), for an as-needed Log's warnings. */
  due: DueDoses;
  dueReady: boolean;
  /** Whether a tag filters the list. */
  tagged?: boolean;
  /** Each medication's tags, for the rows' chips. */
  recordTags?: TagsByRecord;
}) {
  const t = useText(medicationPages);
  const shown = list.current.length + list.stopped.length;
  const only = types.length === 1 ? types[0] : undefined;
  const what = t(`list.what.${status ?? "all"}.${only ?? "all"}`);
  const { id: groupId, easyRole, canWrite } = useGroup();
  const logging = { canWrite, due, dueReady };
  // A strip stays open once its schedule is set, for a second time of day, until the list is left.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const onStrips = useCallback((ids: readonly string[]) => setOpen((all) => new Set([...all, ...ids])), []);
  const onStrip = useCallback((id: string) => onStrips([id]), [onStrips]);
  const strips = { open, onStrip };
  // Those just added from a check open with their strips, once its sheet is gone from over the list.
  const { pathname } = useLocation();
  const ids = list.current.map((m) => m.id);
  useScheduleOffer(groupId, ids, onStrips, pathname === appUrls.medicationList(groupId));
  const filtered = !!text.trim() || !!status || types.length > 0 || tagged;
  const emptyMark = filtered ? undefined : sectionAccent("medications", { easy: easyRole });
  return (
    <>
      <p role="status" className="sr-only">
        {total === 0 ? "" : t("list.count", { count: shown })}
      </p>

      <section aria-labelledby="medications-heading" className="space-y-4" data-medication-list>
        <h2 id="medications-heading" className="sr-only">
          {t(`list.heading.${status ?? "all"}`)}
        </h2>

        {total === 0 ? (
          <EmptyState {...emptyMark}>{t("list.none")}</EmptyState>
        ) : (
          shown === 0 && (
            <EmptyState data-empty="">
              {text.trim() ? t("list.noMatch", { what, text: text.trim() }) : t("list.noneShown", { what })}
            </EmptyState>
          )
        )}

        {list.current.length > 0 && (
          <Rows
            medications={list.current}
            label={t("list.current")}
            passes={passes}
            logging={logging}
            strips={strips}
            recordTags={recordTags}
          />
        )}

        {list.stopped.length > 0 && (
          <section aria-labelledby={status ? undefined : "stopped-heading"} className="space-y-2">
            {!status && (
              <h3 id="stopped-heading" className={`${TITLE_SUB} text-muted`}>
                {t("list.stopped")}
              </h3>
            )}
            <Rows
              medications={list.stopped}
              passes={passes}
              logging={logging}
              strips={strips}
              recordTags={recordTags}
              label={status ? t(`list.heading.${status}`) : t("list.stoppedList")}
            />
          </section>
        )}
      </section>
    </>
  );
}
