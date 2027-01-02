import type { ScannedMedication } from "@caretook/data/domain";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { PickableProvider } from "~/lib/medications/medicationProviders";
import type { ReviewRow } from "~/lib/scan/reviewRows";
import type { ScanFound, ScanMatch } from "~/lib/scan/scanFound";
import type { ListedMedications } from "./MedicationListReview";

import { common, scan } from "@caretook/data/i18n";
import { useState } from "react";
import { useScanDoor } from "~/components/quick-entry/useScanDoor";
import { RetakeScan, ScanScreen, useCanScan } from "~/components/scan";
import { toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { type CheckField, retakenLabel } from "~/lib/medications/labelCheck";
import { readAnything } from "~/lib/medications/scanFill";
import { pastedStill, readingsOf } from "~/lib/scan/readStill";
import { scanFrom } from "~/lib/scan/scanFound";
import { keepRows, keepScan, startScan } from "~/lib/scan/waitingScans";
import { MedicationLabelCheck } from "./MedicationLabelCheck";
import { listedMedications, MedicationListReview } from "./MedicationListReview";
import { type MedicinesKind, useMedicationScanner } from "./useMedicationScanner";

/** A check as "Read as" left it: the reading it was of, and its rows. */
type LeftCheck = { reading: ScanMatch<MedicinesKind>; rows: readonly ReviewRow<string>[] };

/**
 * The scan of a medicine's label or box, or of a whole medication list, for the Add medication form. A label
 * is checked here in its quick check (`MedicationLabelCheck`) and saved, then `onScanned`; "More details"
 * there, or a form that already holds something of the person's (`toForm`), hands its reading to the form
 * (`onDone`). A list is checked row by row here, saved, and then `onScanned`. Where `onMany` is given (a new
 * medicine's form) one scan can follow another ("Done, scan another"): with more than one they wait in Jot,
 * which opens over the form (`useScanDoor`). Loaded only when it opens.
 */
export default function MedicationScan({
  passes,
  providers,
  toForm,
  onDone,
  onScanned,
  onMany,
  onDoseSheet,
  onCancel,
}: {
  passes: readonly LocalPass[];
  providers: readonly PickableProvider[];
  /** The form holds what the person typed: a label fills what is empty there, with no check of its own. */
  toForm?: boolean;
  onDone: (scanned: ScannedMedication) => void;
  /** A list's medications were added: how many. */
  onScanned: (count: number) => void;
  /** Several were scanned and wait in Jot, these lines of it: the scan is over. Left out, a scan is always one. */
  onMany?: (lines: readonly number[]) => void;
  /**
   * On to the Dose sheet, for a label of a scheduled medication the group has. A label with something still to do
   * waits in Jot, as it was left.
   */
  onDoseSheet: (medicationId: string) => void;
  onCancel: () => void;
}) {
  const said = useText(scan);
  const shared = useText(common);
  const { id: groupId, userId } = useGroup();
  const { readers, all, words, loading } = useMedicationScanner(passes, providers);
  const [listed, setListed] = useState<{
    found: ScanFound<MedicinesKind>;
    reading: ScanMatch<MedicinesKind>;
    listed: ListedMedications;
  } | null>(null);
  const [label, setLabel] = useState<{
    found: ScanFound<MedicinesKind>;
    scanned: ScannedMedication;
    current: ListedMedications["current"];
    /** Its panel was photographed again: the row as the person left it, and how often. */
    again?: { row: ReviewRow<CheckField>; times: number };
  } | null>(null);
  /** The label's panel is being photographed again: its check's row as it stands. */
  const [retaking, setRetaking] = useState<ReviewRow<CheckField> | null>(null);
  const canScan = useCanScan();
  /**
   * The checks left by "Read as" with the person's work in them: each one's reading and its rows, for the same page
   * read that way again. Nothing else holds them here (in Jot the line does).
   */
  const [left, setLeft] = useState<{ found: ScanFound<MedicinesKind>; checks: readonly LeftCheck[] } | null>(
    null,
  );
  const leftOf = (found: ScanFound<MedicinesKind>) => (left?.found === found ? left.checks : []);
  const keptOf = <Row,>(found: ScanFound<MedicinesKind>, as: MedicinesKind) =>
    leftOf(found).find(({ reading }) => reading.kind === as)?.rows as readonly Row[] | undefined;
  /** What is held of this page from another reading of it: leaving this one for good would lose it. */
  const othersOf = (found: ScanFound<MedicinesKind>, as: MedicinesKind) =>
    leftOf(found).filter(({ reading }) => reading.kind !== as);
  const holds = (found: ScanFound<MedicinesKind>, as: MedicinesKind) => othersOf(found, as).length > 0;
  /** The device couldn't say what the group has: the scan ends, nothing is added, and that is said. */
  const failed = (error: unknown) => {
    console.error("Couldn't read the group's medications for a scan", error);
    toast({ message: shared("errors.generic") });
    onCancel();
  };

  /** Opens what was found as this reading: a label's check, or a list's. `held`: rows of another reading of it are held. */
  const show = async (found: ScanFound<MedicinesKind>, reading: ScanMatch<MedicinesKind>, held = false) => {
    try {
      if (reading.rows === "many") {
        // What the group has now, read before the rows are weighed against it.
        const now = await listedMedications(groupId, reading.found, scanFrom(found, reading));
        setLabel(null);
        return setListed({ found, reading, listed: now });
      }
      const scanned = reading.draft as ScannedMedication;
      // Read this way from a check whose rows are held: they aren't dropped for a reading that holds nothing
      // (that check stays, and says so), nor for the form (this one's check opens, "More details" its way on).
      if (held && !readAnything(scanned)) return void toast({ message: said("jot.none.medicationLabel") });
      // Nothing read, or a form with the person's own words in it: the form takes it, as it always did.
      if (!held && (toForm || !readAnything(scanned))) return onDone(scanned);
      // What the group has now, for "Already here".
      const { current } = await listedMedications(groupId, []);
      setListed(null);
      setLabel({ found, scanned, current });
    } catch (error) {
      failed(error);
    }
  };
  /** Under a review's title, where both readings are on: the same page as a list, or as one label. */
  const readAs = (found: ScanFound<MedicinesKind>, now: ScanMatch<MedicinesKind>) => {
    if (all.length < 2) return undefined;
    const as = now.kind;
    // Told by `onLeave` just before `onChange`, in the one tap: this check's rows are held from now.
    let leaving = false;
    return {
      as,
      ways: all.map(({ kind }) => ({ id: kind, label: said(`jot.kind.${kind}`) })),
      onLeave: (rows: readonly unknown[]) => {
        leaving = true;
        setLeft({
          found,
          checks: [...othersOf(found, as), { reading: now, rows: rows as LeftCheck["rows"] }],
        });
      },
      onChange: (to: string) => {
        const reader = all.find(({ kind }) => kind === to);
        if (!reader) return;
        const held = leaving || holds(found, reader.kind);
        // As its check left it, with what was read on there, where its rows are held; else as the scan read it: a label's holds what the camera had, which the photo alone may not say.
        const read =
          leftOf(found).find(({ reading }) => reading.kind === to)?.reading ??
          found.readings.find(({ kind }) => kind === to);
        const readings = read
          ? Promise.resolve([read])
          : readingsOf(found.still ?? pastedStill(found.text), [reader]);
        void readings.then(([reading]) => reading && show(found, reading, held), failed);
      },
    };
  };

  const door = useScanDoor<MedicinesKind>({
    on: !!onMany,
    onOne: (found) => {
      const first = found.readings[0];
      if (first) void show(found, first);
      else onCancel();
    },
    onMany: (lines) => onMany?.(lines),
    onCancel,
  });

  if (label) {
    const { found, again, ...check } = label;
    const own: ScanMatch<MedicinesKind> = { kind: "medicationLabel", rows: "one", draft: check.scanned };
    return (
      <>
        {retaking && (
          <RetakeScan
            first={!found.pictures?.length}
            reader={readers.label}
            panel={check.scanned.panel ?? "supplement"}
            onCancel={() => setRetaking(null)}
            onTaken={({ readings, pictures }) => {
              setRetaking(null);
              const photo = readings.find(({ kind }) => kind === own.kind);
              if (photo?.rows !== "one") return;
              const { scanned, row } = retakenLabel(
                check.scanned,
                photo.draft as ScannedMedication,
                retaking,
                providers,
              );
              const draft = { ...own, draft: scanned };
              setLabel({
                ...check,
                scanned,
                found: {
                  ...found,
                  pictures,
                  readings: found.readings.map((one) => (one.kind === own.kind ? draft : one)),
                },
                again: { row, times: (again?.times ?? 0) + 1 },
              });
            }}
          />
        )}
        <MedicationLabelCheck
          {...check}
          key={again?.times ?? 0}
          onRetake={canScan ? setRetaking : undefined}
          providers={providers}
          pictures={found.pictures}
          readAs={readAs(found, own)}
          kept={again ? [again.row] : keptOf(found, "medicationLabel")}
          held={holds(found, "medicationLabel")}
          onSaved={() => onScanned(1)}
          onMore={onDone}
          onDoseSheet={(medicationId, rows) => {
            const others = othersOf(found, "medicationLabel");
            if (rows || others.length) {
              // The first is what the line is shown as: the label while something is still to do on it.
              const checks = [...(rows ? [{ reading: own, rows }] : []), ...others];
              const worked = checks.map(({ reading }) => reading);
              const all = [own, ...found.readings.filter(({ kind }) => kind !== own.kind)];
              const rest = all.filter(({ kind }) => !worked.some((one) => one.kind === kind));
              const id = startScan(groupId, userId);
              keepScan(id, { ...found, readings: [...worked, ...rest] });
              for (const { reading, rows } of checks) keepRows(id, reading.kind, rows);
            }
            onDoseSheet(medicationId);
          }}
          onCancel={onCancel}
        />
      </>
    );
  }

  if (door.away) return null;
  if (!listed)
    return (
      <ScanScreen
        readers={all}
        words={words}
        loading={loading}
        another={door.another}
        onDone={door.done}
        onCancel={onCancel}
      />
    );

  return (
    <MedicationListReview
      listed={listed.listed}
      readAs={readAs(listed.found, listed.reading)}
      kept={keptOf(listed.found, "medicationList")}
      held={holds(listed.found, "medicationList")}
      readers={readers}
      passes={passes}
      onGrown={(rows, pages) =>
        setListed(
          (was) =>
            was && {
              ...was,
              reading: { kind: "medicationList", rows: "many", found: rows, pages: pages ?? null },
            },
        )
      }
      onSaved={onScanned}
      onCancel={onCancel}
    />
  );
}
