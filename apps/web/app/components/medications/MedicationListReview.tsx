import type { ComponentProps } from "react";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { ListedField, ScanRow } from "@caretook/data/domain";
import type { MedicationForm } from "@caretook/data/schema";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { ScannedUpdate } from "~/lib/medications/addScannedMedications";
import type { Strong } from "~/lib/medications/scannedMedications";
import type { ListedCurrent } from "~/lib/medications/listedUpdate";
import type { RefillCurrent } from "~/lib/medications/refillUpdate";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { OnGrown, Read } from "~/components/scan";
import type { ScanFrom } from "~/lib/scan/scanFound";
import type { ListCheckField } from "~/lib/medications/listedStop";
import type { ListQuestionWords } from "~/lib/medications/listQuestions";
import type { MedicationReaders } from "./useMedicationReaders";

import { labelWords, medications, scan } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { MEDICATION_FORMS, MEDICATION_LIMITS, medicationTitle } from "@caretook/data/schema";
import { useState } from "react";
import { ReadOn, ScanReview } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { printedFor } from "~/lib/scan/rowAsks";
import { formatDate, isDayFirst, localTimeZone } from "~/lib/core/format";
import { addScannedMedications, stoppedByList } from "~/lib/medications/addScannedMedications";
import { isStoppedHere, listedStop } from "~/lib/medications/listedStop";
import { listedUpdate, updateAsSaid } from "~/lib/medications/listedUpdate";
import { checkListed, listedAsSaid, listQuestions, printedDirections } from "~/lib/medications/listQuestions";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import {
  acceptListed,
  fitListed,
  isMedicationHere,
  isSameName,
  listedMedicationInput,
  sameMedication,
} from "~/lib/medications/scannedMedications";
import { useAllergyWarning } from "~/lib/medications/useAllergyWarning";
import { getSync } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { dayKeyIn } from "~/lib/timeline/timelineDays";
import { useDosingChanges, useNewTimes, useOneStart } from "./useDosingChanges";

/**
 * A current medication of the group: what tells it from a scanned one, its fill, which a refill's label
 * updates, and what a list's row may update.
 */
type Current = RefillCurrent & ListedCurrent & { startedOn?: string | null };
/** A scanned list's rows as the review takes them, with what the group has now. */
export type ListedMedications = ScanFrom & {
  found: ScanRow<ListedField>[];
  current: Current[];
  /** Those it has as completed or stopped: what a list's stopped line may already be. */
  past: (Strong & { id: string })[];
};

const fit = (found: readonly ScanRow[]) => checkListed(fitListed(found as ScanRow<ListedField>[]));

/** A scanned list's rows, fitted to their fields, with the group's medications read as they are now. */
export const listedMedications = async (
  groupId: string,
  found: readonly ScanRow[],
  { pages, pictures, files }: ScanFrom = {},
): Promise<ListedMedications> => {
  const rows = await readRows<MedicationRow>(getSync(), medicationsQuery(groupId));
  const all = toMedications(rows);
  return {
    found: fit(found),
    past: all
      .filter(({ status }) => status !== "current")
      .map(({ id, name, strength, ingredients }) => ({ id, name, strength, ingredients })),
    current: all
      .filter(({ status }) => status === "current")
      .map(
        ({
          id,
          name,
          strength,
          ingredients,
          directions,
          schedule,
          dose,
          refillsLeft,
          lastFilledOn,
          rxNumber,
          quantity,
          pharmacyId,
          startedOn,
        }) => ({
          id,
          name,
          strength,
          ingredients,
          directions,
          schedule,
          dose,
          refillsLeft,
          lastFilledOn,
          rxNumber,
          quantity,
          pharmacyId,
          startedOn,
        }),
      ),
    pages,
    pictures,
    files,
  };
};

/**
 * A scanned medication list, checked row by row and saved together, with one Undo (`addScannedMedications`). A
 * tick stands for a row's name and strength: its directions are asked by themselves, and saved with their schedule
 * only once said right.
 * Wherever a list is scanned from: the Add medication form, a setup step, Jot.
 */
export function MedicationListReview({ kept, keep, onGrown, ...check }: Props) {
  const { found, pages, files } = check.listed;
  return (
    <ReadOn<ListCheckField>
      kind="medicationList"
      name="name"
      apart="directions"
      sources={check.readers.sources}
      fit={fit}
      found={found}
      pages={pages}
      files={files}
      kept={kept}
      keep={keep}
      onGrown={onGrown}
    >
      {(read) => <ListCheck {...check} read={read} />}
    </ReadOn>
  );
}

type Props = {
  listed: ListedMedications;
  readers: MedicationReaders;
  passes: readonly LocalPass[];
  /** The screen shows the save's Undo itself (a line in Jot), so there is no toast. */
  shown?: (action: RecentAction) => void;
  /** The ticked rows were added: how many. */
  onSaved: (count: number) => void;
  onCancel: () => void;
  onGrown?: OnGrown;
} & Pick<
  ComponentProps<typeof ScanReview<ListCheckField>>,
  "step" | "kept" | "held" | "keep" | "onSkip" | "readAs"
>;

function ListCheck({
  listed,
  read: now,
  readers,
  passes,
  shown,
  onSaved,
  onCancel,
  ...walk
}: Omit<Props, "kept" | "keep" | "onGrown"> & { read: Read<ListCheckField> }) {
  const t = useText(medications);
  const said = useText(scan);
  const words = useWords();
  const { id: groupId, recipient } = useGroup();
  const [today] = useState(() => dayKeyIn(new Date().toISOString(), recipient?.timeZone ?? localTimeZone()));
  const allergyTo = useAllergyWarning();
  const oneStart = useOneStart();
  const draftOf = (values: ReviewRow<ListCheckField>["values"]) => {
    const { which: _, ...listedValues } = values;
    const draft = readers.listTarget.toDraft({ values: listedValues, unsure: [] });
    return { ...draft, schedule: oneStart(draft.schedule) };
  };
  const formWords = (form: string) => labelWords({ medicationForm }, form as MedicationForm, words);
  const medicineOf = (id: string) => listed.current.find((one) => one.id === id);
  /** What a row would change in the one current medication of its name (`listedUpdate`). */
  const updateOf = (
    row: Pick<ReviewRow<ListCheckField>, "id" | "values" | "doubt" | "told">,
    rows: readonly Pick<ReviewRow<ListCheckField>, "id" | "values" | "doubt" | "told">[],
  ) => listedUpdate(row, rows, listed.current, passes, draftOf(row.values).schedule ?? null);
  type Listed = Pick<ReviewRow<ListCheckField>, "id" | "values" | "doubt" | "source">;
  /** What a line the list calls stopped says of the group's own (`listedStop`). */
  const stopOf = (row: Listed, rows: readonly Listed[]) =>
    listedStop(row, rows, listed, { today, dayFirst: isDayFirst() });
  /** The current medication a row's tick stops, or null where it stops none. */
  const stops = (row: Listed, rows: readonly Listed[]) => {
    const stop = stopOf(row, rows);
    return stop?.act === "stop" ? stop : null;
  };
  const isPick = (row: Listed, rows: readonly Listed[]) => stopOf(row, rows)?.act === "pick";
  /** The group's own of a line's name, each with its directions to tell it by. */
  const whichOf = ({ name }: ReviewRow<ListCheckField>["values"]) =>
    listed.current
      .filter((one) => isSameName(one.name, name))
      .map((one) => ({
        value: one.id,
        label: [medicationTitle(one), one.directions].filter(Boolean).join(", "),
      }));
  type Stop = NonNullable<ReturnType<typeof stops>>;
  const otherSaid = ({ other, strength }: Stop) =>
    other && strength ? said("list.stopOther", { paper: other, was: strength }) : null;
  const dayOf = (day: string) =>
    formatDate(
      `${day}T00:00:00Z`,
      day.slice(0, 4) === today.slice(0, 4) ? "monthDay" : "monthDayYear",
      "UTC",
    );
  const stopLine = (stop: Stop) =>
    [stop.day ? said("paper.stopLine", { day: dayOf(stop.day) }) : said("list.stopLine"), otherSaid(stop)]
      .filter(Boolean)
      .join(". ");
  const saidOf = useDosingChanges(passes);
  const newTimes = useNewTimes(passes);
  const asks: ListQuestionWords = {
    ask: (key) => said(`list.asks.${key}`),
    label: (key) => t(`form.${key}`),
    form: formWords,
    leaveOut: said("list.leaveOut"),
    nearName: said("review.nearName"),
  };
  const rules: ReviewRules<ListCheckField> = {
    name: "name",
    apart: "directions",
    isHere: (values, _, doubt) =>
      doubt === "stopped" ? isStoppedHere(values, listed) : isMedicationHere(values, listed.current),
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
      {...now.walk}
      found={now.found}
      rules={rules}
      fields={[
        { key: "name", label: t("form.name"), maxLength: MEDICATION_LIMITS.name },
        {
          key: "which",
          label: said("paper.which"),
          options: whichOf,
          // Once it was asked: what its tick stops is changed there.
          shows: (values) => !!values.which,
        },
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
      accept={(key, value) => (key === "which" ? value : acceptListed(key, value))}
      rowQuestions={{
        of: ({ unsure, ...row }) => {
          const own = unsure.filter((key) => key !== "which");
          const which = {
            key: "which" as const,
            ask: said("paper.asks.which"),
            label: said("paper.which"),
            printed: printedFor(row.source, row.values.name ?? row.values.nameRead),
            only: true as const,
            answers: whichOf(row.values),
          };
          return [
            ...(own.length < unsure.length ? [which] : []),
            ...listQuestions({ ...row, unsure: own }, readers.nearestNames, asks),
          ];
        },
        pictures: listed.pictures,
        // One the group has at another strength, and nothing says which of its own it is: in sight, never put away.
        // So is one the list says was stopped and the group still has as current, or has several of.
        seen: (row, rows) =>
          (row.here === "other" && !row.doubt && !updateOf(row, rows)) ||
          !!stops(row, rows) ||
          isPick(row, rows),
        // What says it was stopped, as printed: its tick is given on that.
        shows: (row, rows) => (stops(row, rows) ? { printed: row.source, fix: "name" } : null),
        apart: {
          ask: said("list.askDirections"),
          label: t("form.directions"),
          yes: said("list.directionsYes"),
          printed: ({ source, values }) => printedDirections(source, values.directions ?? ""),
          all: (count) => said("list.directionsAll", { count }),
          right: said("list.directionsRight"),
          allRight: (count) => said("list.directionsRightAll", { count }),
          left: (count) => said("list.directionsLeft", { count }),
        },
      }}
      words={{
        title: said("list.title"),
        lead: (rows) => said("list.lead", { count: rows.filter(({ doubt }) => doubt !== "missed").length }),
        add: (count, updates = 0, chosen = [], rows = []) => {
          const stopping = chosen.flatMap((row) => (!row.as && stops(row, rows)?.id) || []);
          // Two lines of the one medicine stop it once.
          const stopped = new Set(stopping).size;
          if (stopped) {
            const added = count - updates - stopping.length;
            const does = [
              added && said("paper.countAdd", { count: added }),
              updates && said("paper.countUpdate", { count: updates }),
              said("paper.countStop", { count: stopped }),
            ]
              .filter(Boolean)
              .join(", ");
            return does.charAt(0).toUpperCase() + does.slice(1);
          }
          return !updates
            ? said("list.add", { count })
            : updates === count
              ? said("list.updateOnly", { count })
              : said("list.addUpdate", { added: count - updates, updated: updates });
        },
        hereMore: (count) => said("list.hereMore", { count }),
        update: (row, rows) => {
          const stop = stopOf(row, rows);
          // Stopped already, or not over at all: there is nothing to tick.
          if (stop?.act === "here") {
            const name = medicationTitle(stop);
            return { note: said("list.stoppedHere", { name }), name, id: stop.id, changes: [] };
          }
          if (stop?.act === "held") {
            const name = medicationTitle(stop);
            const { later } = stop;
            return {
              note: !later
                ? said("list.holdSays", { name })
                : later.day
                  ? said("list.stopsOn", { name, day: dayOf(later.day) })
                  : said("list.stopsLater", { name }),
              name,
              id: stop.id,
              changes: [],
              badge: later ? said("list.later") : said("paper.said.hold"),
            };
          }
          const update = updateOf(row, rows);
          if (!update) return null;
          const name = medicationTitle({ ...medicineOf(update.id), name: update.name });
          return {
            note: said(update.changes.length ? "list.updateNote" : "list.nothingNew", { name }),
            name,
            id: update.id,
            // The strength says which medicine it is: in doubt, or unread where the group's has one, it holds.
            by: ["strength"],
            needs: update.strength ? ["strength"] : [],
            ...saidOf(update),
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
          return said("list.noTimes");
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
        note: (row, rows) => {
          const stop = stops(row, rows);
          if (stop) return stopLine(stop);
          if (isPick(row, rows)) return said("paper.pick");
          // One that is here already, or may be, is added only as a second.
          const isHere = row.as !== "new" && !!stopOf(row, rows);
          return row.doubt === "stopped" && !isHere ? said("list.asStopped") : null;
        },
        acts: (row, rows) => {
          const stop = stops(row, rows);
          return stop && `stop ${stop.id} ${stopLine(stop)}`;
        },
        acting: (row, rows) => (stops(row, rows) ? "stop" : null),
        needs: (row, rows) => (isPick(row, rows) ? "which" : null),
        stops: (row, rows) => {
          const stop = stops(row, rows);
          if (!stop) return null;
          const name = medicationTitle(stop);
          const other = otherSaid(stop);
          const says = said("list.stopSays", { name });
          return { name, text: other ? `${says} ${other}.` : says };
        },
        acted: (row, rows) => {
          const stop = stops(row, rows);
          if (!stop) return null;
          return {
            line: otherSaid(stop),
            answer: stop.day ? said("paper.willStop", { day: dayOf(stop.day) }) : said("list.willStop"),
          };
        },
        tickSays: (row, rows) => (stops(row, rows) ? said("paper.tickStop") : null),
      }}
      save={async (rows, left, all, _day, unsaid) => {
        if (now.waits) return { failed: now.waits };
        // Each ticked row by what its tick means: an update of the one the group has, else an addition.
        const adds: { at: number; input: ReturnType<typeof listedMedicationInput> }[] = [];
        const updates: (ScannedUpdate & { at: number })[] = [];
        for (const [at, row] of rows.entries()) {
          const stop = row.as ? null : stops(row, all);
          if (stop) {
            const { id, name, strength, day } = stop;
            // Two lines of the one medicine stop it once, on the day either prints.
            const twin = updates.find((one) => one.id === id);
            if (!twin) updates.push({ at, id, name, strength, ...stoppedByList(day) });
            else if (day && !twin.patch.stoppedOn) twin.patch = { ...twin.patch, stoppedOn: day };
            continue;
          }
          if (row.as !== "update") {
            adds.push({
              at,
              input: listedMedicationInput(draftOf(listedAsSaid(row)), row.doubt === "stopped"),
            });
            continue;
          }
          const update = updateAsSaid(updateOf(row, all), row);
          // Never added in its place: a row ticked as an update writes one or nothing.
          if (!update || !Object.keys(update.patch).length)
            return { failed: said("list.changedSince"), row: at };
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
          left,
          unsaid,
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
