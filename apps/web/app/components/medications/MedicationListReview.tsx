import type { ComponentProps } from "react";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { ListedField, ScanRow } from "@caretook/data/domain";
import type { MedicationForm, MedicationSchedule } from "@caretook/data/schema";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { ScannedUpdate } from "~/lib/medications/addScannedMedications";
import type { ListedCurrent } from "~/lib/medications/listedUpdate";
import type { RefillCurrent } from "~/lib/medications/refillUpdate";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { PagesRead } from "~/lib/scan/scanFound";
import type { MedicationReaders } from "./useMedicationReaders";

import { useState } from "react";
import { labelWords, medications, scan } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { MEDICATION_FORMS, MEDICATION_LIMITS, medicationTitle, scheduleText } from "@caretook/data/schema";
import { ScanReview } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { formatTime, formatTimeInZone } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { addScannedMedications } from "~/lib/medications/addScannedMedications";
import { listedUpdate } from "~/lib/medications/listedUpdate";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import {
  acceptListed,
  fitListed,
  isMedicationHere,
  listedMedicationInput,
  sameMedication,
} from "~/lib/medications/scannedMedications";
import { useAllergyWarning } from "~/lib/medications/useAllergyWarning";
import { getSync } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";

/**
 * A current medication of the group: what tells it from a scanned one, its fill, which a refill's label
 * updates, and what a list's row may update.
 */
type Current = RefillCurrent & ListedCurrent;
/** A scanned list's rows as the review takes them, with what the group has now. */
export type ListedMedications = {
  found: ScanRow<ListedField>[];
  current: Current[];
  pages?: PagesRead;
};

/** A scanned list's rows, fitted to their fields, with the group's current medications read as they are now. */
export const listedMedications = async (
  groupId: string,
  found: readonly ScanRow[],
  pages?: ListedMedications["pages"],
): Promise<ListedMedications> => {
  const rows = await readRows<MedicationRow>(getSync(), medicationsQuery(groupId, { status: "current" }));
  return {
    found: fitListed(found as ScanRow<ListedField>[]),
    current: toMedications(rows).map(
      ({
        id,
        name,
        strength,
        directions,
        schedule,
        dose,
        refillsLeft,
        lastFilledOn,
        rxNumber,
        quantity,
        pharmacyId,
      }) => ({
        id,
        name,
        strength,
        directions,
        schedule,
        dose,
        refillsLeft,
        lastFilledOn,
        rxNumber,
        quantity,
        pharmacyId,
      }),
    ),
    pages,
  };
};

/**
 * A scanned medication list, checked row by row and saved together, with one Undo (`addScannedMedications`).
 * Wherever a list is scanned from: the Add medication form, a setup step, Jot.
 */
export function MedicationListReview({
  listed,
  readers,
  passes,
  shown,
  onSaved,
  onCancel,
  ...walk
}: {
  listed: ListedMedications;
  readers: MedicationReaders;
  passes: readonly LocalPass[];
  /** The screen shows the save's Undo itself (a line in Jot), so there is no toast. */
  shown?: (action: RecentAction) => void;
  /** The ticked rows were added: how many. */
  onSaved: (count: number) => void;
  onCancel: () => void;
} & Pick<
  ComponentProps<typeof ScanReview<ListedField>>,
  "step" | "kept" | "held" | "keep" | "onSkip" | "readAs"
>) {
  const t = useText(medications);
  const said = useText(scan);
  const words = useWords();
  const { id: groupId, recipient } = useGroup();
  const allergyTo = useAllergyWarning();
  /** When a schedule of every so many hours starts, to the minute: one reading, so what a row says is what is saved. */
  const [startsAt] = useState(() => new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString());
  const draftOf = (values: ReviewRow<ListedField>["values"]) => {
    const draft = readers.listTarget.toDraft({ values, unsure: [] });
    return draft.schedule?.type === "interval"
      ? { ...draft, schedule: { ...draft.schedule, startsAt } }
      : draft;
  };
  const formWords = (form: string) => labelWords({ medicationForm }, form as MedicationForm, words);
  const medicineOf = (id: string) => listed.current.find((one) => one.id === id);
  /** What a row would change in the one current medication of its name (`listedUpdate`). */
  const updateOf = (
    row: Pick<ReviewRow<ListedField>, "id" | "values" | "doubt">,
    rows: readonly Pick<ReviewRow<ListedField>, "id" | "values" | "doubt">[],
  ) => listedUpdate(row, rows, listed.current, passes, draftOf(row.values).schedule ?? null);
  const times = (schedule: MedicationSchedule) => scheduleText(schedule, passes, null, words);
  /** The times a row would write: one every so many hours starts now, which is said with its clock time. */
  const newTimes = (schedule: MedicationSchedule) =>
    schedule.type === "interval"
      ? said("list.firstNow", {
          schedule: times(schedule),
          // Spanish ends a time in a full stop of its own ("p.m."): the sentence has one.
          time: (formatTimeInZone(schedule.startsAt, recipient) ?? formatTime(schedule.startsAt)).replace(
            /\.$/,
            "",
          ),
        })
      : times(schedule);
  const rules: ReviewRules<ListedField> = {
    name: "name",
    isHere: (values) => isMedicationHere(values, listed.current),
    same: sameMedication,
    // Dose times only near what the corrected directions say are asked about, as those of the read ones are.
    edited: (values, key) => ({
      values,
      unsure: key === "directions" && draftOf(values).scheduleNear ? ["directions"] : [],
    }),
  };
  return (
    <ScanReview
      {...walk}
      found={listed.found}
      pages={listed.pages}
      rules={rules}
      fields={[
        { key: "name", label: t("form.name"), maxLength: MEDICATION_LIMITS.name },
        { key: "strength", label: t("form.strength"), maxLength: MEDICATION_LIMITS.strength },
        {
          key: "form",
          label: t("form.form"),
          options: MEDICATION_FORMS.map((value) => ({ value, label: formWords(value) })),
        },
        {
          key: "directions",
          label: t("form.directions"),
          long: true,
          maxLength: MEDICATION_LIMITS.directions,
        },
        { key: "reason", label: t("form.reason"), maxLength: MEDICATION_LIMITS.reason },
      ]}
      accept={acceptListed}
      words={{
        title: said("list.title"),
        add: (count, updates = 0) =>
          !updates
            ? said("list.add", { count })
            : updates === count
              ? said("list.updateOnly", { count })
              : said("list.addUpdate", { added: count - updates, updated: updates }),
        hereMore: (count) => said("list.hereMore", { count }),
        updates: said("list.updates"),
        update: (row, rows) => {
          const update = updateOf(row, rows);
          if (!update) return null;
          const name = medicationTitle({ name: update.name, strength: medicineOf(update.id)?.strength });
          const label = { strength: t("form.strength"), directions: t("form.directions") };
          return {
            note: said(update.changes.length ? "list.updateNote" : "list.nothingNew", { name }),
            name,
            id: update.id,
            // The strength says which medicine it is: in doubt, or unread where the group's has one, it holds.
            by: ["strength"],
            needs: update.strength ? ["strength"] : [],
            changes: update.changes.map((change) => {
              const [what, was, now] =
                change.field === "schedule"
                  ? [said("list.doseTimes"), times(change.from), newTimes(change.to)]
                  : [label[change.field], change.from, change.to];
              return {
                id: change.field,
                // The dose times are read from the directions: their "?" is the directions'.
                key: change.field === "schedule" ? ("directions" as const) : change.field,
                label: what,
                text: was === null ? now : said("check.change", { from: was, to: now }),
                heard:
                  was === null
                    ? said("check.changeNewHeard", { label: what, to: now })
                    : said("check.changeHeard", { label: what, from: was, to: now }),
              };
            }),
            after: [
              ...(update.timesStay ? [said("list.timesStay")] : []),
              ...(update.doseStays ? [said("list.doseStays", { dose: update.doseStays })] : []),
            ],
          };
        },
        hereOther: said("list.otherStrength"),
        summary: ({ name, strength }) => (name ? medicationTitle({ name, strength }) : (strength ?? "")),
        // Proposed from the directions: said under them, so it is checked with them.
        under: (key, values, { asUpdate, doubt }) => {
          // The listed name stands for the word the page spells another way: that word, beside it.
          // And the type it would be saved with, a guess from its name: seen before it is saved.
          if (key === "name") {
            const { type } = draftOf(values);
            const lines = [
              values.name && values.nameRead ? said("list.printed", { text: values.nameRead }) : null,
              // An update writes no type.
              type && !asUpdate
                ? t("form.typeRead", { type: labelWords({ medicationType }, type, words) })
                : null,
            ].filter(Boolean);
            return lines.length ? lines.join(" · ") : null;
          }
          // A row that stands as an update says its times in its own lines, and one added as stopped has none.
          if (key !== "directions" || asUpdate || doubt === "stopped") return null;
          const { schedule, scheduleNear } = draftOf(values);
          if (schedule)
            return scheduleNear
              ? said("list.scheduleNear", { schedule: newTimes(schedule).replace(/\.$/, "") })
              : said("list.schedule", { schedule: newTimes(schedule) });
          return said(values.asNeeded ? "list.listedNeeded" : "list.noTimes");
        },
        warn: ({ name }) => allergyTo(name),
        picks: ({ values: { nameRead } }) =>
          nameRead
            ? {
                said: said(readers.nearestNames(nameRead).length ? "label.nameRead" : "label.nameReadOnly", {
                  text: nameRead,
                }),
                label: said("label.picks"),
                names: readers.nearestNames(nameRead),
              }
            : null,
        note: (row) => (row.doubt === "stopped" ? said("list.asStopped") : null),
      }}
      save={async (rows, _left, all) => {
        // Each ticked row by what its tick means: an update of the one the group has, else an addition.
        const adds: { at: number; input: ReturnType<typeof listedMedicationInput> }[] = [];
        const updates: (ScannedUpdate & { at: number })[] = [];
        for (const [at, row] of rows.entries()) {
          if (row.as !== "update") {
            adds.push({ at, input: listedMedicationInput(draftOf(row.values), row.doubt === "stopped") });
            continue;
          }
          const update = updateOf(row, all);
          // Never added in its place: a row ticked as an update writes one or nothing.
          if (!update?.changes.length) return { failed: said("list.changedSince"), row: at };
          updates.push({
            at,
            id: update.id,
            name: update.name,
            strength: update.strength,
            patch: update.patch,
            before: update.before,
          });
        }
        const saved = await addScannedMedications(
          getSync(),
          groupId,
          adds.map((one) => one.input),
          shown,
          updates,
        );
        if (saved.ok) return { ok: true };
        const at = saved.update !== undefined ? updates[saved.update]?.at : adds[saved.row ?? -1]?.at;
        return { failed: saved.error, row: at };
      }}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}
