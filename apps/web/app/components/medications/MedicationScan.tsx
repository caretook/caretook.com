import type { ScannedMedication } from "@caretook/data/domain";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { PickableProvider } from "~/lib/medications/medicationProviders";
import type { ScanFound, ScanMatch, ScreenReader } from "~/lib/scan/scanFound";
import type { ListedMedications } from "./MedicationListReview";

import { common, scan } from "@caretook/data/i18n";
import { useState } from "react";
import { useScanDoor } from "~/components/quick-entry/useScanDoor";
import { ScanScreen } from "~/components/scan";
import { toast } from "~/components/ui";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useDrugNamesLoading } from "~/lib/medications/drugNames";
import { readAnything } from "~/lib/medications/scanFill";
import { pastedStill, readingsOf } from "~/lib/scan/readStill";
import { MedicationLabelCheck } from "./MedicationLabelCheck";
import { listedMedications, MedicationListReview } from "./MedicationListReview";
import { useMedicationReaders } from "./useMedicationReaders";

type MedicinesKind = "medicationLabel" | "medicationList";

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
  onCancel: () => void;
}) {
  const said = useText(scan);
  const shared = useText(common);
  const { id: groupId } = useGroup();
  const readers = useMedicationReaders(passes);
  // Each kind is read only where its feature is on.
  const labelScan = useFlag("labelScan");
  const listScan = useFlag("listScan");
  // A list is never sorted by the short list of names alone while the long one is on its way.
  const loading = useDrugNamesLoading();
  const [listed, setListed] = useState<{ found: ScanFound<MedicinesKind>; listed: ListedMedications } | null>(
    null,
  );
  const [label, setLabel] = useState<{
    found: ScanFound<MedicinesKind>;
    scanned: ScannedMedication;
    current: { name: string; strength: string | null }[];
  } | null>(null);
  /**
   * A check left by "Read as" with the person's work in it: its rows, by the reading they are of, for the same
   * page read that way again. Nothing else holds them here (in Jot the line does).
   */
  const [left, setLeft] = useState<{
    found: ScanFound<MedicinesKind>;
    rows: Partial<Record<MedicinesKind, readonly unknown[]>>;
  } | null>(null);
  const keptOf = <Row,>(found: ScanFound<MedicinesKind>, as: MedicinesKind) =>
    left?.found === found ? (left.rows[as] as readonly Row[] | undefined) : undefined;
  /** Rows of this page are held from another reading of it: leaving this one for good would lose them. */
  const holds = (found: ScanFound<MedicinesKind>, as: MedicinesKind) =>
    left?.found === found && Object.keys(left.rows).some((kind) => kind !== as);
  /** The device couldn't say what the group has: the scan ends, nothing is added, and that is said. */
  const failed = (error: unknown) => {
    console.error("Couldn't read the group's medications for a scan", error);
    toast({ message: shared("errors.generic") });
    onCancel();
  };

  const all: ScreenReader<MedicinesKind>[] = [
    ...(labelScan ? [readers.label] : []),
    ...(listScan ? [readers.list] : []),
  ];
  /** Opens what was found as this reading: a label's check, or a list's. `held`: rows of another reading of it are held. */
  const show = async (found: ScanFound<MedicinesKind>, reading: ScanMatch<MedicinesKind>, held = false) => {
    try {
      if (reading.rows === "many") {
        // What the group has now, read before the rows are weighed against it.
        const now = await listedMedications(groupId, reading.found, found.pages);
        setLabel(null);
        return setListed({ found, listed: now });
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
  const readAs = (found: ScanFound<MedicinesKind>, as: MedicinesKind) => {
    if (all.length < 2) return undefined;
    // Told by `onLeave` just before `onChange`, in the one tap: this check's rows are held from now.
    let leaving = false;
    return {
      as,
      ways: all.map(({ kind }) => ({ id: kind, label: said(`jot.as.${kind}`) })),
      onLeave: (rows: readonly unknown[]) => {
        leaving = true;
        setLeft((now) => ({ found, rows: { ...(now?.found === found ? now.rows : {}), [as]: rows } }));
      },
      onChange: (to: string) => {
        const reader = all.find(({ kind }) => kind === to);
        if (!reader) return;
        const held = leaving || holds(found, reader.kind);
        void readingsOf(found.still ?? pastedStill(found.text), [reader]).then(
          ([reading]) => reading && show(found, reading, held),
          failed,
        );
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
    const { found, ...check } = label;
    return (
      <MedicationLabelCheck
        {...check}
        providers={providers}
        readers={readers}
        passes={passes}
        readAs={readAs(found, "medicationLabel")}
        kept={keptOf(found, "medicationLabel")}
        held={holds(found, "medicationLabel")}
        onSaved={() => onScanned(1)}
        onMore={onDone}
        onCancel={onCancel}
      />
    );
  }

  if (door.away) return null;
  if (!listed)
    return (
      <ScanScreen
        readers={all}
        words={{
          title: said("medication.title"),
          sheet: said("medication.sheet"),
          how: said("medication.how"),
          howStill: said("medication.howStill"),
          nothing: said("medication.nothing"),
          loading: said("medication.loading"),
        }}
        loading={loading}
        another={door.another}
        onDone={door.done}
        onCancel={onCancel}
      />
    );

  return (
    <MedicationListReview
      listed={listed.listed}
      readAs={readAs(listed.found, "medicationList")}
      kept={keptOf(listed.found, "medicationList")}
      held={holds(listed.found, "medicationList")}
      readers={readers}
      passes={passes}
      onSaved={onScanned}
      onCancel={onCancel}
    />
  );
}
