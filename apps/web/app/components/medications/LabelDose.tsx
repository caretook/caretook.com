import type { GivenAtRow, LastGivenRow } from "~/lib/medications/doseFeed.sync";
import type { ReviewRow } from "~/lib/scan/reviewRows";
import type { LocalMedication } from "~/lib/medications/medications.sync";

import { medicationPages, common } from "@caretook/data/i18n";
import {
  asNeededCountText,
  chosenMedicationName,
  clockAt,
  hasNoSlot,
  lastDoseText,
  medicationTitle,
  nextAllowedText,
  scheduleWithPasses,
} from "@caretook/data/schema";
import { Plus } from "lucide-react";
import { useEffect, useRef } from "react";
import { useLeaveReview } from "~/components/scan";
import { Button, Message } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { recentActionsSnapshot, type RecentAction } from "~/lib/app-shell/recentActions";
import { useMessageText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { givenAtQuery, lastGivenQuery } from "~/lib/medications/doseFeed.sync";
import { useDueDoses } from "~/lib/medications/dueDoses.sync";
import { toMedications } from "~/lib/medications/medications.sync";
import { doseUndoLabel, offerUndo, type PassUndo } from "~/lib/medications/passUndo";
import { getSync } from "~/lib/sync";
import { useRememberedQuery } from "~/lib/sync/useRememberedQuery";
import { fromLocalTimestamp, readRows } from "~/lib/timeline/timeline.sync";
import { AsNeededLogButton, useAsNeededLog } from "./AsNeededLog";
import { usePassUndo } from "./PassUndoStatus";

// A dose logged from a scanned label of a medicine the group has (`MedicationLabelCheck`): the as-needed Log, its
// warnings and its Undo, or the Dose sheet for a scheduled one, as the Medications list's Log.

type Doses = ReturnType<typeof useDueDoses>;

/** The medication as it stands now; null once it is stopped or gone, or is no longer what the label says (`is`). */
const currentOf = ({ rows }: Doses, id: string, is: (medication: LocalMedication) => boolean) => {
  const row = rows.medications.find((one) => one.id === id);
  const [medication] = row ? toMedications([row]) : [];
  return medication?.status === "current" && is(medication) ? medication : null;
};

/** Where a dose's Undo stands in the check: a toast would lie under that dialog. */
const placeOf = (id: string) => `label:${id}`;

/** Offers a dose just logged its Undo in its medication's block of the check, with the time it was saved with. */
function useOfferHere({ due: { timeZone } }: Doses) {
  const t = useText(medicationPages);
  const words = useWords();
  return async ({ id, groupId, name }: LocalMedication, doseId: string) => {
    const [dose] = await readRows<GivenAtRow>(getSync(), givenAtQuery(doseId)).catch((error: unknown) => {
      console.error("Couldn't read the time of a dose just logged", error);
      return [];
    });
    const time = dose?.occurred_at && clockAt(fromLocalTimestamp(dose.occurred_at), timeZone, words);
    offerUndo({
      groupId,
      // The dose stands, and has its way back, also where its time can't be read.
      label: time ? t("log.loggedAt", { medication: name, time }) : doseUndoLabel(name, "given", words),
      doseIds: [doseId],
      place: placeOf(id),
    });
  };
}

/** The dose logged in this medication's block `since` then and not taken back: its action, if there is one. */
export const doseLoggedHere = (groupId: string, id: string, since: number): RecentAction | undefined =>
  recentActionsSnapshot().find(
    ({ groupId: of, data, at }) =>
      of === groupId && at >= since && (data as PassUndo | undefined)?.place === placeOf(id),
  );

/** A dose just logged, its Undo kept for the caller to show: the action that takes it back. */
export function offerLoggedDose(groupId: string, label: string, doseId: string): RecentAction {
  const offer = offerUndo({ groupId, label, doseIds: [doseId], place: "label" });
  return recentActionsSnapshot().find((action) => action.data === offer)!;
}

/** "Log a dose": one tap for a medication with no times of its own, else on to the Dose sheet. */
function LogDose({
  medication,
  doses: { due, fresh, passes },
  primary = false,
  onLogged,
  onSheet,
}: {
  medication: LocalMedication;
  doses: Doses;
  primary?: boolean;
  onLogged: (doseId: string) => void | Promise<void>;
  onSheet: () => void;
}) {
  const t = useText(medicationPages);
  const said = useMessageText();
  const logging = useAsNeededLog(medication.groupId, due, medication, (doseId) => void onLogged(doseId));
  const look = {
    variant: primary ? "primary" : "outlined",
    size: "md",
    className: primary ? "px-3 max-[23rem]:px-1.5" : undefined,
  } as const;
  return (
    <>
      {logging.error && (
        <div className="w-full">
          <Message tone="error">{said(logging.error)}</Message>
        </div>
      )}
      {hasNoSlot(scheduleWithPasses(medication.schedule, passes)) ? (
        // Its warnings go by today's doses: until they are known it keeps its place, unseen.
        <span className={fresh ? "flex" : "invisible flex"}>
          <AsNeededLogButton {...look} medication={medication} logging={logging} label={t("log.aDose")} />
        </span>
      ) : (
        <Button
          {...look}
          icon={Plus}
          aria-label={t("log.doseOf", { medication: chosenMedicationName(medication) })}
          data-log-dose=""
          onClick={onSheet}
        >
          {t("log.aDose")}
        </Button>
      )}
    </>
  );
}

/** The check's primary button, where the label says nothing new. `onLogged`: with its Undo's words, and the way to offer it in the block. */
export function LabelDosePrimary({
  id,
  is,
  onLogged,
  onSheet,
}: {
  id: string;
  is: (medication: LocalMedication) => boolean;
  onLogged: (doseId: string, label: string, offerHere: () => Promise<void>) => void;
  onSheet: () => void;
}) {
  const { id: groupId } = useGroup();
  const doses = useDueDoses(groupId);
  const offerHere = useOfferHere(doses);
  const medication = currentOf(doses, id, is);
  if (!medication) return null;
  return (
    <LogDose
      primary
      medication={medication}
      doses={doses}
      onLogged={(doseId) =>
        onLogged(doseId, doseUndoLabel(medication.name, "given", activeWords()), () =>
          offerHere(medication, doseId),
        )
      }
      onSheet={onSheet}
    />
  );
}

/**
 * The medicines a label may be of, each with when it was last given and its own "Log a dose" (none where that is the
 * check's `primary`). Of two alike, each says which it is, and the person's tap picks.
 */
export function LabelDose({
  ids,
  is,
  primary,
  onSheet,
}: {
  ids: readonly string[];
  is: (medication: LocalMedication) => boolean;
  primary: boolean;
  /** `rows`: the check as it is left. */
  onSheet: (id: string, rows: readonly ReviewRow<string>[]) => void;
}) {
  const t = useText(medicationPages);
  const leave = useLeaveReview();
  const { id: groupId } = useGroup();
  const doses = useDueDoses(groupId);
  const { value: given } = useRememberedQuery<LastGivenRow>(
    { groupId, name: "labelDose:last" },
    lastGivenQuery(groupId),
  );
  // Two as they stand now: one stopped or renamed since leaves the other alone.
  const alike = ids.filter((id) => currentOf(doses, id, is)).length > 1;
  return (
    <div className="space-y-2 py-1" data-label-doses="">
      {alike && <h3 className="pt-1 text-base font-medium">{t("log.aDose")}</h3>}
      {ids.map((id) => (
        <DoseBlock
          key={id}
          id={id}
          is={is}
          doses={doses}
          alike={alike}
          primary={primary}
          last={given && (given.find((row) => row.medication_id === id)?.last_given ?? null)}
          onSheet={() => leave((rows) => onSheet(id, rows))}
        />
      ))}
    </div>
  );
}

function DoseBlock({
  id,
  is,
  doses,
  alike,
  primary,
  last,
  onSheet,
}: {
  id: string;
  is: (medication: LocalMedication) => boolean;
  doses: Doses;
  alike: boolean;
  primary: boolean;
  /** When it was last given, as saved: null for never, undefined until that is known. */
  last: string | null | undefined;
  onSheet: () => void;
}) {
  const t = useText(medicationPages);
  const shared = useText(common);
  const said = useMessageText();
  const words = useWords();
  const { id: groupId } = useGroup();
  const { due } = doses;
  const medication = currentOf(doses, id, is);
  const offerHere = useOfferHere(doses);
  const { shown, error, busy, undo } = usePassUndo(groupId, placeOf(id));
  const box = useRef<HTMLDivElement>(null);
  // Logged by the check's own button, which went with it: the focus comes to its Undo's block.
  const wasPrimary = useRef(primary);
  useEffect(() => {
    if (wasPrimary.current && !primary && shown) box.current?.focus();
    wasPrimary.current = primary;
  }, [primary, shown]);
  if (!medication) return null;
  const asNeeded = due.asNeeded.find((one) => one.medication.id === id);
  const next = asNeeded && nextAllowedText(asNeeded, due, words);
  const muted = alike ? "text-muted" : "";
  return (
    <div
      ref={box}
      tabIndex={-1}
      className="border-base-300 rounded-box border px-3 py-2 text-sm outline-none"
      data-label-dose={id}
    >
      {alike && (
        <>
          <p className="text-base font-medium wrap-anywhere">{medicationTitle(medication)}</p>
          {medication.directions && (
            <p className="text-muted wrap-anywhere whitespace-pre-line">{medication.directions}</p>
          )}
        </>
      )}
      <div className="flex items-center gap-2">
        <div className="min-w-0 grow">
          <p role="status" data-label-dose-logged={shown ? "" : undefined}>
            {shown?.label}
          </p>
          {!shown && last !== undefined && (
            <p className={muted} data-label-dose-last="">
              {lastDoseText(last ? fromLocalTimestamp(last) : null, due, words)}
            </p>
          )}
          {!alike && asNeeded && asNeeded.max !== null && (
            <p data-label-dose-count="">{asNeededCountText(asNeeded, words)}</p>
          )}
          {!alike && !shown && next && <p>{next}</p>}
          {!shown && asNeeded && asNeeded.max === null && !asNeeded.minMinutes && (
            <p className={muted} data-label-dose-no-limits="">
              {t("log.noLimits")}
            </p>
          )}
        </div>
        {shown && (
          <Button
            variant="ghost"
            busy={busy}
            data-label-dose-undo=""
            onClick={() => {
              undo();
              box.current?.focus();
            }}
          >
            {shared("kit.undo")}
          </Button>
        )}
      </div>
      {error && <Message tone="error">{said(error)}</Message>}
      {!primary && !shown && (
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <LogDose
            medication={medication}
            doses={doses}
            onLogged={async (doseId) => {
              await offerHere(medication, doseId);
              // The button goes: the focus stays in its block.
              box.current?.focus();
            }}
            onSheet={onSheet}
          />
        </div>
      )}
    </div>
  );
}
