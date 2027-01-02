import type { TimelineEntryKind } from "@caretook/data/schema";
import type { LocalMedication, MedicationRow } from "~/lib/medications/medications.sync";
import type { GroupTagRow } from "~/lib/tags/tags.sync";

import { entrySections as sectionText } from "@caretook/data/i18n";
import { medicationSummaryLine, medicationTitle, stoppedText } from "@caretook/data/schema";
import { Link2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MEDICATION_GLYPH,
  MedicationCard,
  MedicationIcon,
  RowSchedule,
  useScheduleOffer,
} from "~/components/medications";
import { QuickTags, useGroupRecordTags } from "~/components/tags";
import { Button, IconButton, List, Message } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { recordAction } from "~/lib/app-shell/recentActions";
import { useGroup } from "~/lib/app-shell/group";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import { rowSchedule } from "~/lib/medications/scheduleOffer";
import { getSync } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { ROW_CHIPS } from "~/lib/tags/tagPicker";
import {
  linkToMedication,
  paperMedicationsQuery,
  unlinkFromMedication,
} from "~/lib/timeline/entryMedications.sync";
import { entryLabel } from "~/lib/timeline/entryLabels";
import { EntrySection } from "./EntrySection";

const NO_ROWS: MedicationRow[] = [];
const NO_TAGS: readonly GroupTagRow[] = [];

/**
 * The medications a paper names, in the page's one section format
 * (`EntrySection`): each as its `MedicationCard` with the lines the
 * medications list gives it (its dose and schedule, how and when it stopped,
 * its tags, so one given in the hospital shows its "In hospital" chip), by
 * name, live, opening its page (a plain name for the easy roles, who can't
 * open one). A current one's schedule is set in its row, as in that list
 * (`RowSchedule`): open on those the paper's check just added. Closed, its line shows the first one's name and how many more.
 * Writers get Link a medication (a combo box over the group's other
 * medications, stopped ones too, open for several picks, as
 * `EventLinkPicker` is) and each row's Remove, which takes off the link only
 * and offers Undo; with none linked, "None" and Link a medication on its
 * right. Others see it only while there's a medication. Each tap is its own
 * local write.
 */
export function EntryMedications({
  entry,
}: {
  entry: { id: string; kind: TimelineEntryKind } & Parameters<typeof entryLabel>[0];
}) {
  const t = useText(sectionText);
  const words = useWords();
  const group = useGroup();
  const { canWrite } = group;
  const query = paperMedicationsQuery(entry.id);
  const { rows, fresh } = useLiveRows<MedicationRow>(query.sql, query.params, NO_ROWS);
  const medications = useMemo(() => toMedications(rows), [rows]);
  const passes = useSchedulePasses(group.id);
  const tags = useGroupRecordTags(group.id, "medication");
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const linkButton = useRef<HTMLButtonElement>(null);
  // Escape in the picker, or a Remove (its row goes), puts focus on Link a medication.
  const [refocus, setRefocus] = useState(0);
  useEffect(() => {
    if (refocus) linkButton.current?.focus();
  }, [refocus]);

  const [strips, setStrips] = useState<ReadonlySet<string>>(new Set());
  const openStrips = useCallback(
    (ids: readonly string[]) => setStrips((all) => new Set([...all, ...ids])),
    [],
  );
  const current = canWrite ? medications.filter((m) => m.status === "current").map((m) => m.id) : [];
  useScheduleOffer(group.id, current, openStrips);

  // Nothing until the links are read, so "None" never flashes before them.
  if (!fresh || (!canWrite && medications.length === 0)) return null;

  const report = (res: { ok: boolean; error?: string }) => setError(res.ok ? null : (res.error ?? null));
  const link = async (medicationId: string) =>
    report(await linkToMedication(getSync(), entry.id, medicationId));
  const remove = async (medication: LocalMedication) => {
    const db = getSync();
    const res = await unlinkFromMedication(db, entry.id, medication.id);
    report(res);
    if (!res.ok) return;
    setRefocus((n) => n + 1);
    recordAction({
      groupId: group.id,
      label: t("entryMedications.removed", {
        medication: medicationTitle(medication),
        name: entryLabel(entry),
      }),
      toastData: { "data-entry-medication-removed": medication.id },
      undo: () => linkToMedication(db, entry.id, medication.id),
    });
  };
  const linkControl = canWrite && (
    <Button
      ref={linkButton}
      variant="ghost"
      size="sm"
      icon={Link2}
      onClick={() => setPicking((p) => !p)}
      expanded={picking}
      data-entry-medications-link=""
    >
      {t("entryMedications.link")}
    </Button>
  );
  const [first] = medications;

  return (
    <div className="space-y-2" data-entry-medications="">
      <EntrySection
        region="medications"
        title={t("entryMedications.title")}
        empty={medications.length === 0}
        showEmpty={canWrite}
        action={linkControl}
        defaultOpen
        summary={
          first && (
            <span className="flex min-w-0 items-center gap-1.5">
              <MedicationIcon size="size-6" />
              <span className="truncate">{keepUnits(medicationTitle(first))}</span>
              {medications.length > 1 && <span className="text-muted">+{medications.length - 1}</span>}
            </span>
          )
        }
      >
        {medications.length > 0 && (
          <List>
            {medications.map((m) => {
              const stopped = stoppedText(m, undefined, words);
              const title = medicationTitle(m);
              const schedule = rowSchedule(m, canWrite);
              const summary = medicationSummaryLine(m, passes, words, { schedule: !schedule.unset });
              return (
                <MedicationCard
                  key={m.id}
                  medication={m}
                  groupId={group.id}
                  stopped={!!stopped}
                  open={group.easyRole ? null : undefined}
                  // On the name's line, not at the row's end: beside an open strip it would read as the strip's own.
                  actions={
                    canWrite && (
                      <IconButton
                        label={t("entryMedications.remove", { name: title })}
                        icon={X}
                        onPress={() => void remove(m)}
                        data-entry-medication-remove=""
                      />
                    )
                  }
                  data-entry-medication={m.id}
                >
                  {summary && (
                    <p className="text-muted text-sm" data-medication-summary>
                      {keepUnits(summary)}
                    </p>
                  )}
                  {schedule.sets && (
                    <RowSchedule
                      medication={m}
                      passes={passes}
                      open={strips.has(m.id)}
                      onOpen={(id) => openStrips([id])}
                    />
                  )}
                  {stopped && (
                    <p className="text-muted text-sm" data-medication-stopped>
                      {stopped}
                    </p>
                  )}
                  <QuickTags
                    readOnly
                    target="medication"
                    recordId={m.id}
                    label={title}
                    createdBy={m.createdBy}
                    max={ROW_CHIPS}
                    tags={tags.get(m.id) ?? NO_TAGS}
                    className="mt-0.5"
                  />
                </MedicationCard>
              );
            })}
          </List>
        )}
        {medications.length > 0 && linkControl}
      </EntrySection>
      {canWrite && picking && (
        <MedicationLinkPicker
          groupId={group.id}
          linked={medications}
          onPick={(id) => void link(id)}
          onClose={(reason) => {
            setPicking(false);
            if (reason === "escape") setRefocus((n) => n + 1);
          }}
        />
      )}
      {error && <Message tone="error">{error}</Message>}
    </div>
  );
}

/**
 * The link picker for medications, behaving as `EventLinkPicker` does (the
 * same combo box: the list opens on focus and stays open after a pick, for
 * the next; Escape or leaving the field calls `onClose`). Its own component
 * because that one lists timeline entries through the search index: here the
 * choices are the group's medications not linked yet, current ones first,
 * narrowed by the typed words in their name or reason, a stopped one saying
 * so. Writers only: the caller decides.
 */
function MedicationLinkPicker({
  groupId,
  linked,
  onPick,
  onClose,
}: {
  groupId: string;
  linked: readonly LocalMedication[];
  onPick: (medicationId: string) => void;
  onClose: (reason: "blur" | "escape") => void;
}) {
  const t = useText(sectionText);
  const words = useWords();
  const [text, setText] = useState("");
  const typed = text.trim();
  const query = medicationsQuery(groupId, { q: typed });
  // The previous choices stay up until the next arrive, so typing never flickers the list.
  const { rows } = useLiveRows<MedicationRow>(query.sql, query.params, NO_ROWS);
  const options = useMemo(() => {
    const taken = new Set(linked.map((m) => m.id));
    return toMedications(rows)
      .filter((m) => !taken.has(m.id))
      .map((m) => ({
        id: m.id,
        label: medicationTitle(m),
        description: stoppedText(m, undefined, words) ?? undefined,
        icon: MEDICATION_GLYPH,
      }));
  }, [rows, linked, words]);
  return (
    <div className="w-full max-w-sm" data-medication-link-picker="">
      <ComboBox
        label={t("entryMedications.picker.label")}
        placeholder={t("entryMedications.picker.placeholder")}
        options={options}
        inputValue={text}
        onInputChange={setText}
        onSelect={(id) => {
          setText("");
          onPick(id);
        }}
        emptyText={t(typed ? "entryMedications.picker.noMatch" : "entryMedications.picker.none")}
        onClose={onClose}
        focusOnMount
        staysOpen
      />
    </div>
  );
}
