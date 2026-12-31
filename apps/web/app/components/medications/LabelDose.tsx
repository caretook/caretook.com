import type { LastGivenRow } from "~/lib/medications/doseFeed.sync";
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
import { useMemo, useRef } from "react";
import { Button, Message } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { recentActionsSnapshot, type RecentAction } from "~/lib/app-shell/recentActions";
import { useMessageText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { lastGivenQuery } from "~/lib/medications/doseFeed.sync";
import { useDueDoses } from "~/lib/medications/dueDoses.sync";
import { toMedications } from "~/lib/medications/medications.sync";
import { doseUndoLabel, offerUndo } from "~/lib/medications/passUndo";
import { useRememberedQuery } from "~/lib/sync/useRememberedQuery";
import { fromLocalTimestamp } from "~/lib/timeline/timeline.sync";
import { AsNeededLogButton, useAsNeededLog } from "./AsNeededLog";
import { usePassUndo } from "./PassUndoStatus";

// A dose logged from a scanned label of a medicine the group has (`MedicationLabelCheck`): the as-needed Log, its
// warnings and its Undo, or the Dose sheet for a scheduled one, as the Medications list's Log.

type Doses = ReturnType<typeof useDueDoses>;

/** The medication as it stands now; null once it is stopped or gone. */
const useCurrent = ({ rows }: Doses, id: string) =>
  useMemo(() => {
    const row = rows.medications.find((one) => one.id === id);
    const [medication] = row ? toMedications([row]) : [];
    return medication?.status === "current" ? medication : null;
  }, [rows, id]);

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
  onLogged: (doseId: string) => void;
  onSheet: () => void;
}) {
  const t = useText(medicationPages);
  const said = useMessageText();
  const logging = useAsNeededLog(medication.groupId, due, medication, onLogged);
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

/** The check's primary button, where the label says nothing new. `onLogged`: with its Undo's words. */
export function LabelDosePrimary({
  id,
  onLogged,
  onSheet,
}: {
  id: string;
  onLogged: (doseId: string, label: string) => void;
  onSheet: () => void;
}) {
  const { id: groupId } = useGroup();
  const doses = useDueDoses(groupId);
  const medication = useCurrent(doses, id);
  if (!medication) return null;
  return (
    <LogDose
      primary
      medication={medication}
      doses={doses}
      onLogged={(doseId) => onLogged(doseId, doseUndoLabel(medication.name, "given", activeWords()))}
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
  primary,
  onSheet,
}: {
  ids: readonly string[];
  primary: boolean;
  onSheet: (id: string) => void;
}) {
  const t = useText(medicationPages);
  const { id: groupId } = useGroup();
  const doses = useDueDoses(groupId);
  const alike = ids.length > 1;
  return (
    <div className="space-y-2 py-1" data-label-doses="">
      {alike && <h3 className="pt-1 text-base font-medium">{t("log.aDose")}</h3>}
      {ids.map((id) => (
        <DoseBlock
          key={id}
          id={id}
          doses={doses}
          alike={alike}
          primary={primary}
          onSheet={() => onSheet(id)}
        />
      ))}
    </div>
  );
}

function DoseBlock({
  id,
  doses,
  alike,
  primary,
  onSheet,
}: {
  id: string;
  doses: Doses;
  alike: boolean;
  primary: boolean;
  onSheet: () => void;
}) {
  const t = useText(medicationPages);
  const shared = useText(common);
  const said = useMessageText();
  const words = useWords();
  const { id: groupId } = useGroup();
  const { due } = doses;
  const medication = useCurrent(doses, id);
  const last = useRememberedQuery<LastGivenRow>(
    { groupId, name: `labelDose:last:${id}` },
    lastGivenQuery(groupId, id),
  );
  // The check is a dialog, which a toast would lie under: Undo stands here instead.
  const place = `label:${id}`;
  const { shown, error, busy, undo } = usePassUndo(groupId, place);
  const box = useRef<HTMLDivElement>(null);
  if (!medication) return null;
  const asNeeded = due.asNeeded.find((one) => one.medication.id === id);
  const next = asNeeded && nextAllowedText(asNeeded, due, words);
  const at = last.value?.[0]?.occurred_at;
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
          {!shown && last.value && (
            <p className={muted} data-label-dose-last="">
              {lastDoseText(at ? fromLocalTimestamp(at) : null, due, words)}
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
            onLogged={(doseId) => {
              const time = clockAt(new Date().toISOString(), due.timeZone, words);
              offerUndo({
                groupId,
                label: t("log.loggedAt", { medication: medication.name, time }),
                doseIds: [doseId],
                place,
              });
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
