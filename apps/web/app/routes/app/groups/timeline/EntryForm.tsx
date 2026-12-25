import type { TimelineEntryKind, UnitChoices, VitalType } from "@caretook/data/schema";
import type { EntryDraft } from "~/lib/assistant/quickEntryDraft";
import type { TimelineEntry } from "~/lib/core/rpc";

import { useEffect, useState } from "react";
import { common, scan as scanText, timelineForms } from "@caretook/data/i18n";
import {
  isKnownReading,
  isNutritionDetails,
  isSymptomDetails,
  isVitalDetails,
  TIMELINE_LIMITS,
} from "@caretook/data/schema";
import { HeldTags } from "~/components/tags";
import { Field, FormFooter, Message, NotOnThisPhone, revealField, unfinishedDay } from "~/components/ui";
import { DateTimeField } from "~/components/ui/date";
import { useGroup } from "~/lib/app-shell/group";
import { onDemo } from "~/lib/marketing/noindex";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { DisplayScan } from "~/components/display-scan/DisplayScan";
import { ScanButton } from "~/components/scan/ScanButton";
import { VITAL_OF } from "~/lib/scan/displayCheck";
import { useDisplayKinds, useDisplayMissing } from "~/lib/scan/displayRead";
import { getSync } from "~/lib/sync";
import { addScannedVitals } from "~/lib/timeline/addScannedVitals";
import { FeelingFields } from "./FeelingFields";
import { issueForIn } from "./formIssues";
import { NewEntryFiles } from "./NewEntryFiles";
import { NutritionFields } from "./NutritionFields";
import { SymptomFields } from "./SymptomFields";
import { SymptomGate } from "./SymptomGate";
import { useEntryFormSave } from "./useEntryFormSave";
import { useSymptomGate } from "./useSymptomGate";
import { VitalReadingsFields } from "./VitalReadingsFields";
import { DEVICE_FUTURE_SKEW_MS, hasFilesSheet } from "@caretook/data/domain";

/** The latest time a symptom, vital or nutrition entry can be given: now plus the device's skew, or a later stored time. */
const latestTime = (stored?: string) => {
  const limit = Date.now() + DEVICE_FUTURE_SKEW_MS;
  const at = stored ? new Date(stored).getTime() : 0;
  return new Date(Math.max(limit, at)).toISOString();
};

/**
 * Add or edit a symptom, vitals or nutrition entry (notes and events are
 * written in their own editor): the shell (notes, when, errors, save and
 * cancel) around the kind's own fields: a symptom's name and severity,
 * vitals' readings in the user's `units`, or a food or drink with what it
 * was (the entry's title). Posts to the sheet route's clientAction.
 *
 * The kind comes from the route (or the edited entry, or the draft) and never
 * changes while the form is open.
 *
 * `easy` is easy mode's variant (a tile's sheet): no notes, a symptom is the
 * 0–10 feelings scale (`FeelingFields`), and vitals are the fields for the one
 * type it opened with.
 *
 * A symptom's name is checked against the group's catalog before it saves
 * (`useSymptomGate`): an exact match takes the catalog's spelling, a similar
 * one asks first ("Use <name>" or "Add new").
 *
 * A new symptom or vital takes files (`NewEntryFiles`; not on the demo, `onDemo`),
 * which the action stores once it has saved. Food and drink takes none. Every new
 * entry takes tags (`HeldTags`), put on it the same way.
 */
export function EntryForm({
  entry,
  units,
  initialKind = "symptom",
  initialVitalType,
  initialAt,
  draft,
  easy,
  onDone,
  onCancel,
}: {
  /** Editing this entry; omit to add a new one. */
  entry?: TimelineEntry;
  units: UnitChoices;
  /** For a new entry: the kind to start with, and for vitals the first reading. */
  initialKind?: TimelineEntryKind;
  initialVitalType?: VitalType;
  /** For a new entry: when it starts at (an ISO time, a past day's +), unless the draft has a time; now when left out. */
  initialAt?: string | null;
  /** For a new entry: what to fill it in with (quick entry's Edit). */
  draft?: EntryDraft | null;
  /** Easy mode's variant, with the feelings scale's question ("How she feels"). */
  easy?: { feelLabel: string } | null;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const t = useText(timelineForms);
  const kit = useText(common);
  const words = useWords();
  const kind: TimelineEntryKind = entry?.kind ?? draft?.kind ?? initialKind;
  const { Form, submitOnce, formRef, resetKey, busy, result, issues } = useEntryFormSave({
    adding: !entry,
    onDone,
  });
  // Every refusal brings the first invalid field to the middle of the view with focus.
  useEffect(() => {
    if (!result || result.ok) return;
    const frame = requestAnimationFrame(() => {
      revealField(formRef.current)?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [result, formRef]);
  const issueFor = (...paths: string[]) => issueForIn(words, issues, ...paths);
  const scanWords = useText(scanText);
  const displayMissing = useDisplayMissing();
  const displayKinds = useDisplayKinds();
  // Opened for one reading (a tile), the form says which device: only that one is scanned, and only if it can be.
  const displayKnown = displayKinds.find((one) => VITAL_OF[one] === initialVitalType);
  const scansDisplay =
    kind === "vital" && !entry && displayKinds.length > 0 && (!initialVitalType || !!displayKnown);
  // Editing fills the form from the entry; a draft fills a new one the same way.
  const filled = entry ?? draft ?? undefined;
  const { id: groupId } = useGroup();
  const symptomGate = useSymptomGate({
    groupId,
    formRef,
    storedName: entry && isSymptomDetails(entry.details) ? entry.details.name : undefined,
  });
  // Symptoms, vitals and nutrition can't be in the future: the picker stops at now
  // (with the device's few minutes of skew), or at the stored time if later.
  const [latest] = useState(() => latestTime(entry?.occurredAt));
  const storedReadings = isVitalDetails(filled?.details)
    ? filled.details.readings.filter(isKnownReading)
    : [];
  const [vitalTypes, setVitalTypes] = useState<VitalType[]>(
    filled ? storedReadings.map((r) => r.type) : initialVitalType ? [initialVitalType] : [],
  );

  // Symptom's and nutrition's own fields place it among themselves; the rest take it after theirs.
  const when = (
    <DateTimeField
      name="occurredAt"
      label={t("fields.when")}
      required
      defaultValue={filled?.occurredAt ?? initialAt ?? undefined}
      max={latest}
      error={issueFor("occurredAt")}
    />
  );

  return (
    <Form
      method="post"
      ref={formRef}
      className="space-y-2 pt-2"
      noValidate
      onSubmit={submitOnce((event) => {
        if (unfinishedDay(event.currentTarget)) event.preventDefault();
        else if (kind === "symptom") symptomGate.onSubmit(event);
      })}
      onInput={symptomGate.onInput}
    >
      <input type="hidden" name="intent" value={entry ? "update" : "create"} />
      <input type="hidden" name="units" value={JSON.stringify(units)} />
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <input type="hidden" name="kind" value={kind} />

      {/* Where the scan of a device's screen would be, on an iPhone that can't run it: why, over the fields to type in. */}
      {kind === "vital" && !entry && displayMissing && (
        <NotOnThisPhone feature={scanWords("display.title")} why={displayMissing} />
      )}
      {/* Where the phone can: photos of the devices, checked beside their numbers, each saved as its own reading. */}
      {scansDisplay && (
        <DisplayScan
          known={displayKnown}
          kinds={displayKinds}
          save={(readings) => addScannedVitals(getSync(), groupId, readings)}
          onSaved={onDone}
        >
          {(open) => (
            <ScanButton
              paste={scanWords("display.title")}
              pdf={scanWords("display.title")}
              pastes={false}
              onClick={open}
            >
              {scanWords("display.title")}
            </ScanButton>
          )}
        </DisplayScan>
      )}
      {kind === "vital" && (
        <VitalReadingsFields
          key={resetKey}
          types={vitalTypes}
          onChange={setVitalTypes}
          initial={storedReadings}
          units={units}
          issues={issues}
          fixed={!!easy}
        />
      )}

      {kind === "nutrition" && (
        <NutritionFields
          key={resetKey}
          stored={isNutritionDetails(filled?.details) ? filled.details : undefined}
          storedTitle={filled?.title}
          units={units}
          issues={issues}
          when={when}
        />
      )}

      {kind === "symptom" && easy && (
        <FeelingFields
          label={easy.feelLabel}
          stored={isSymptomDetails(filled?.details) ? filled.details : undefined}
          nameError={issueFor("details.name", "details")}
          severityError={issueFor("details.severity")}
        />
      )}

      {kind === "symptom" && !easy && (
        <SymptomFields
          resetKey={resetKey}
          stored={isSymptomDetails(filled?.details) ? filled.details : undefined}
          nameError={issueFor("details.name", "details")}
          when={when}
        />
      )}

      {kind === "symptom" && symptomGate.gate && (
        <SymptomGate
          gate={symptomGate.gate}
          onUse={symptomGate.use}
          onAddNew={symptomGate.addNew}
          size={easy ? "lg" : "md"}
        />
      )}

      {(kind === "vital" || (kind === "symptom" && easy)) && when}

      {!easy && (
        <Field label={t("fields.notes")} kind="textarea" error={issueFor("body")}>
          {(control) => (
            <textarea
              {...control}
              name="body"
              rows={2}
              maxLength={TIMELINE_LIMITS.body}
              defaultValue={filled?.body ?? ""}
            />
          )}
        </Field>
      )}

      {!entry && hasFilesSheet(kind) && !onDemo() && <NewEntryFiles key={`files-${resetKey}`} busy={busy} />}
      {!entry && <HeldTags key={`tags-${resetKey}`} target="entry" />}

      {result && !result.ok && !issues.length && <Message tone="error">{result.error}</Message>}

      <FormFooter
        className="border-base-300 mt-2 border-t"
        submitLabel={
          entry
            ? t("actions.saveChanges")
            : easy
              ? t("actions.addToTimeline")
              : kind === "vital"
                ? t("titles.addVital")
                : kind === "nutrition"
                  ? t("titles.addNutrition")
                  : t("titles.addSymptom")
        }
        busy={busy}
        busyLabel={kit("actions.saving")}
        size={easy ? "lg" : "md"}
        cancel={onCancel && { label: kit("kit.cancel"), onCancel }}
      />
    </Form>
  );
}
