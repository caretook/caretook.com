import type { ProposedSchedule, ScannedMedication } from "@caretook/data/domain";
import type { MedicationForm } from "@caretook/data/schema";
import type { ComponentProps } from "react";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { PickableProvider } from "~/lib/medications/medicationProviders";
import type { CheckField } from "~/lib/medications/labelCheck";
import type { RefillCurrent, RefillField } from "~/lib/medications/refillUpdate";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { MedicationReaders } from "./useMedicationReaders";

import { labelWords, medications, scan } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { MEDICATION_FORMS, MEDICATION_LIMITS, medicationTitle, scheduleText } from "@caretook/data/schema";
import { useMemo } from "react";
import { ScanReview } from "~/components/scan";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { useGroup } from "~/lib/app-shell/group";
import { formatDate } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { addScannedMedications, holds } from "~/lib/medications/addScannedMedications";
import {
  acceptChecked,
  checkedInput,
  checkedMedication,
  labelRow,
  namePicks,
  unlinked,
} from "~/lib/medications/labelCheck";
import { liveMedication, updateMedication } from "~/lib/medications/medications.sync";
import { refillUpdate } from "~/lib/medications/refillUpdate";
import { isMedicationHere, isSameName, strengthKey } from "~/lib/medications/scannedMedications";
import { useAllergyWarning } from "~/lib/medications/useAllergyWarning";
import { getSync } from "~/lib/sync";

type Review = ComponentProps<typeof ScanReview<CheckField>>;

/**
 * One scanned label's quick check, in place of the form: the shared review (`ScanReview`) with the label as
 * its one row, each value on a line to compare with the printed lines under them and to fix with a tap, a "?"
 * on what the reading doubts. Add saves it, with the list scan's Undo; "More details" hands it, as it stands,
 * to the full form (`onMore`). A label of the one current medication of that name and strength is a refill's
 * (`refillUpdate`): the check shows what of its fill would change, Update writes only that, with the edit
 * page's Undo, and "Add as a new one" still adds a second. Who may write is who may add. Wherever a label is scanned: Add medication, a setup step, Jot (whose walk of
 * several passes `step`, `kept`, `keep` and `onSkip` through).
 */
export function MedicationLabelCheck({
  scanned,
  current,
  providers,
  readers,
  passes,
  shown,
  onSaved,
  onMore,
  onCancel,
  ...walk
}: {
  scanned: ScannedMedication;
  /** The group's current medications, for "Already here", each with its fill, which a refill's label updates. */
  current: readonly RefillCurrent[];
  providers: readonly PickableProvider[];
  readers: MedicationReaders;
  passes: readonly LocalPass[];
  /** The screen shows the save's Undo itself (a line in Jot), so there is no toast. */
  shown?: (action: RecentAction) => void;
  onSaved: () => void;
  /** On to the full form, with the label as the check leaves it. */
  onMore: (checked: ScannedMedication) => void;
  onCancel: () => void;
} & Pick<Review, "step" | "kept" | "held" | "keep" | "onSkip" | "readAs">) {
  const t = useText(medications);
  const said = useText(scan);
  const words = useWords();
  const { id: groupId } = useGroup();
  const allergyTo = useAllergyWarning();
  const found = useMemo(() => [labelRow(scanned)], [scanned]);
  const scheduleOf = (values: ReviewRow<CheckField>["values"]): ProposedSchedule | null => {
    const { schedule, scheduleNear } = readers.listTarget.toDraft({
      values: { directions: values.directions },
      unsure: [],
    });
    return schedule && { schedule, ...(scheduleNear && { near: true }) };
  };
  const checked = (row: Pick<ReviewRow<CheckField>, "values" | "unsure">) =>
    checkedMedication(scanned, row, scheduleOf(row.values));
  const formWords = (form: string) => labelWords({ medicationForm }, form as MedicationForm, words);
  const sayDay = (day: string) => formatDate(`${day}T00:00:00.000Z`, "monthDayYear", "UTC");
  const changeLabel: Record<RefillField, string> = {
    refillsLeft: t("form.refillsLeft"),
    lastFilledOn: t("form.lastFilled"),
    rxNumber: t("form.rxNumber"),
    quantity: t("form.quantity"),
    pharmacy: t("providers.pharmacy.title"),
  };
  const rules: ReviewRules<CheckField> = {
    name: "name",
    isHere: (values) => isMedicationHere(values, current),
    same: () => "",
    edited: (values, key) => ({
      values,
      unsure: key === "directions" && scheduleOf(values)?.near ? ["directions"] : [],
    }),
  };
  return (
    <ScanReview
      {...walk}
      found={found}
      rules={rules}
      one={{
        line: said("check.line"),
        also: (fields) => said("check.also", { fields }),
        here: ({ name = "", strength }, here) =>
          here === "other"
            ? said("check.hereOther", { name })
            : said("check.here", {
                // The strength is said only where the group's own entry says it too.
                name: current.some(
                  (one) => isSameName(one.name, name) && strengthKey(one.strength) === strengthKey(strength),
                )
                  ? medicationTitle({ name, strength })
                  : name,
              }),
        doubt: said("check.doubt"),
        from: said("check.from"),
        more: { label: said("check.more"), onPress: (row) => onMore(checked(row)) },
        // Worked out from the values as they stand in the check, so a value fixed here counts.
        update: (row) => {
          const refill = refillUpdate(checked(row), current, providers);
          if (!refill) return null;
          const strength = current.find((one) => one.id === refill.id)?.strength ?? null;
          const name = medicationTitle({ name: refill.name, strength });
          const say = (field: RefillField, value: string) =>
            field === "lastFilledOn" ? sayDay(value) : value;
          return {
            note: said(refill.changes.length ? "check.refill" : "check.refillNone", { name }),
            changes: refill.changes.map(({ field, from, to }) => {
              const label = changeLabel[field];
              const [was, now] = [from === null ? null : say(field, from), say(field, to)];
              return {
                key: field,
                label,
                text: was === null ? now : said("check.change", { from: was, to: now }),
                heard:
                  was === null
                    ? said("check.changeNewHeard", { label, to: now })
                    : said("check.changeHeard", { label, from: was, to: now }),
              };
            }),
            by: ["strength"],
            // A label with no strength read, for a medicine that has one: looked at before it updates.
            needs: strength ? ["strength"] : [],
            line: refill.changes.length ? said("check.lineUpdate") : null,
            label: said("check.update"),
            addNew: said("check.addNew"),
            save: async () => {
              const db = getSync();
              // Written only over what the check showed as the old values: one changed since is left alone.
              const live = await liveMedication(db, refill.id);
              // Nor one stopped or renamed since: it may be another medicine now.
              if (
                !live ||
                live.status !== "current" ||
                live.name !== refill.name ||
                (live.strength ?? null) !== strength ||
                !holds(live, refill.before)
              )
                return { failed: said("check.changedSince") };
              const written = await updateMedication(db, refill.id, refill.patch);
              if (!written.ok) return { failed: written.error };
              // The edit page's Undo: the same columns, back to what they were.
              const action = recordEdit({
                groupId,
                name,
                key: `medication:${refill.id}`,
                before: refill.before,
                after: refill.patch,
                write: (prior) => updateMedication(db, refill.id, prior, {}, !written.tookRefillBack),
                quiet: !!shown,
              });
              if (action) shown?.(action);
              return { ok: true };
            },
          };
        },
      }}
      fields={[
        { key: "name", label: t("form.name"), maxLength: MEDICATION_LIMITS.name },
        { key: "strength", label: t("form.strength"), maxLength: MEDICATION_LIMITS.strength },
        {
          key: "directions",
          label: t("form.directions"),
          long: true,
          maxLength: MEDICATION_LIMITS.directions,
        },
        { key: "refillsLeft", label: t("form.refillsLeft"), input: "number", maxLength: 2 },
        {
          key: "form",
          label: t("form.form"),
          options: MEDICATION_FORMS.map((value) => ({ value, label: formWords(value) })),
          folded: true,
        },
        { key: "quantity", label: t("form.quantity"), maxLength: MEDICATION_LIMITS.quantity, folded: true },
        { key: "rxNumber", label: t("form.rxNumber"), maxLength: MEDICATION_LIMITS.rxNumber, folded: true },
        {
          key: "lastFilledOn",
          label: t("form.lastFilled"),
          input: "date",
          // "2026-12-04" is said as the reader's own order of day and month.
          say: sayDay,
          folded: true,
        },
        { key: "prescriber", label: t("providers.prescriber.title"), folded: true },
        { key: "pharmacy", label: t("providers.pharmacy.title"), folded: true },
      ]}
      accept={acceptChecked}
      words={{
        title: said("check.title"),
        add: () => said("check.add"),
        summary: ({ name, strength }) => (name ? medicationTitle({ name, strength }) : (strength ?? "")),
        // Proposed from the directions: said under them, so it is checked with them.
        under: (key, values) => {
          // The type it would be saved with, a guess from what was read: said under the name, to be seen first.
          const type = key === "name" ? checked({ values, unsure: [] }).type : null;
          if (type) return t("form.typeRead", { type: labelWords({ medicationType }, type, words) });
          const proposed = key === "directions" ? scheduleOf(values) : null;
          if (!proposed) return null;
          const schedule = scheduleText(proposed.schedule, passes, null, words);
          return proposed.near
            ? said("list.scheduleNear", { schedule: schedule.replace(/\.$/, "") })
            : said("list.schedule", { schedule });
        },
        warn: ({ name }) => allergyTo(name),
        picks: ({ values }) => {
          const read = namePicks(scanned, values);
          return (
            read && {
              said: said(read.nearest.length ? "label.nameRead" : "label.nameReadOnly", { text: read.text }),
              label: said("label.picks"),
              names: read.nearest,
            }
          );
        },
        // A prescriber or pharmacy the check can't link is the full form's: to add, or, of two with that name, to pick.
        note: ({ values }) => {
          const names = unlinked(values, providers).map((role) => values[role]);
          return names.length ? said("check.noContact", { names: names.join(", ") }) : null;
        },
      }}
      save={async (rows) => {
        const [row] = rows;
        if (!row) return { failed: said("review.refused") };
        const saved = await addScannedMedications(
          getSync(),
          groupId,
          [checkedInput(checked(row), providers)],
          shown,
        );
        return saved.ok ? { ok: true } : { failed: saved.error };
      }}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}
