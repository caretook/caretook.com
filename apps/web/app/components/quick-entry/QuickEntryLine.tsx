import type { ScannedMedication, ScannedNutrition } from "@caretook/data/domain";
import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import type { ScanMatch } from "~/lib/scan/scanFound";
import type { ReadAs, WaitingScan } from "~/lib/scan/waitingScans";

import { common, profilePages, scan } from "@caretook/data/i18n";
import { medicationTitle } from "@caretook/data/schema";
import { Contact, PillBottle } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { MedicationScheduleStrip } from "~/components/medications/ScheduleStrip";
import { givenAs, ScanStatus } from "~/components/scan";
import { FileLead, ScanRow, ScanRowFailed } from "~/components/scan/ScanRow";
import { Button, IconChip, List, Message } from "~/components/ui";
import {
  RECENT_UNDO_TOAST_MS,
  recentActions,
  recentActionsSnapshot,
  subscribeRecentActions,
  undoAction,
} from "~/lib/app-shell/recentActions";
import { appUrls } from "~/lib/app-shell/appUrls";
import { noteWords } from "~/lib/assistant/plainNote";
import { formatDate } from "~/lib/core/format";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { fromJot, medicationSheetStateAt } from "~/lib/medications/medicationSheets";
import { readAnything } from "~/lib/medications/scanFill";
import { papersPdfOnly } from "~/lib/paperwork/pdfOnly";
import { pagesSaid } from "~/lib/scan/scanFound";
import { endScan, leaveForForm, markAdded, removeScan } from "~/lib/scan/waitingScans";
import { isMaybeLabs } from "~/lib/timeline/labScan";
import { KIND_META } from "~/lib/timeline/entryDisplay";

const ICONS: Record<ReadAs, { icon: LucideIcon; accent?: "teal" | "indigo" }> = {
  medicationLabel: { icon: PillBottle, accent: "teal" },
  medicationList: { icon: PillBottle, accent: "teal" },
  contacts: { icon: Contact, accent: "indigo" },
  labResults: { icon: KIND_META.labResults.Icon },
  paperwork: { icon: KIND_META.paperwork.Icon },
  note: { icon: KIND_META.note.Icon },
  // store-build:
  nutritionLabel: { icon: KIND_META.nutrition.Icon },
  // store-build end
};

/** A line's round icon, by what it is read as: on the line, and on its compact form in the scanner's box. */
/** Read as a kind and none of it was there: each kind's door says the same sentence. */
const NONE = {
  medicationLabel: "jot.none.medicationLabel",
  medicationList: "medication.nothing",
  contacts: "contact.nothing",
  labResults: "labs.nothing",
  paperwork: "jot.none.paperwork",
  // store-build:
  nutritionLabel: "jot.none.nutritionLabel",
  // store-build end
} as const;

export const lineIcon = (as: ReadAs, size: "sm" | "md" = "md") => (
  <IconChip icon={ICONS[as].icon} accent={ICONS[as].accent} size={size} />
);

/**
 * What stands at a line's start: its kind's icon; or a scanner's photo while it is read, and when nothing came of
 * it, for that shows which one (it has no kind).
 */
export const lineLead = (line: WaitingScan) => {
  const photo = line.picture ?? (line.shot && line.given && "file" in line.given ? line.given.file : null);
  return photo ? <FileLead file={photo} reading={!line.refused} /> : lineIcon(line.as);
};
/** A file that is no PDF, on the website: which one, and why. */
function NotPdf({ name }: { name?: string }) {
  const t = useText(profilePages);
  const why = t("documents.refused.websitePdfOnly");
  return (
    <Message tone="error" className="wrap-anywhere">
      {name ? `${name}: ${why}` : why}
    </Message>
  );
}
/** What a file or a photo nothing came of says. */
export const lineFailed = (line: WaitingScan) =>
  line.refused?.kind === "notPdf" && papersPdfOnly() ? (
    <NotPdf name={line.refusedName} />
  ) : (
    line.refused && (
      <ScanStatus
        note={line.refused}
        words={{ nothing: "" }}
        given={line.shot === "taken" ? "shot" : givenAs(line.given)}
      />
    )
  );

/** A food or drink, by its panel or its front. */
const isFood = (reading: ScanMatch) => reading.kind === "nutritionLabel";
const holds = (reading: ScanMatch) => {
  if (reading.rows === "many") return reading.found.length > 0;
  if (!isFood(reading)) return readAnything(reading.draft as ScannedMedication);
  const { panel, name } = reading.draft as ScannedNutrition;
  return panel || !!name;
};

/** What a line has to check: the reading it is shown as. None for a note, or where nothing of that kind was found. */
export const toCheck = (line: WaitingScan): ScanMatch | null => {
  if (line.added || line.removed || line.as === "note") return null;
  const reading = line.found?.readings.find(({ kind }) => kind === line.as);
  // A paper is something to save with nothing read of it: its check holds its files and what is typed there.
  return reading && (holds(reading) || (line.as === "paperwork" && !!line.files)) ? reading : null;
};

/**
 * Shown as lab results, or as a medicine's label, it may not be (too few results; fewer than two things only a
 * label has, or from the live camera a name alone, B-3669): neither of its ways on is the main one.
 */
const isMaybe = (line: WaitingScan, reading: ScanMatch | null) => {
  if (line.as === "labResults") return reading?.rows === "many" && isMaybeLabs(reading.found);
  if (line.as !== "medicationLabel" || reading?.rows !== "one") return false;
  const { maybe, name, nameRead, strength, directions } = reading.draft as ScannedMedication;
  // A photo, a file or pasted words: by what only a label has. What the camera followed live was held up to it
  // as a label, and so may a note be: a label when, beside a name, it read a strength or directions.
  return line.found?.still ? !!maybe : !((name || nameRead) && (strength || directions));
};

/** What a line is, in two pieces: its title, and what is under it. */
export function useLineWords() {
  const t = useText(scan);
  /** What a paper's line holds: its files, and how many medicines were read of them. */
  const paperWords = useCallback(
    ({ files = [] }: WaitingScan, reading: ScanMatch) => {
      const [first] = files;
      const photos = files.every(({ file }) => file.type.startsWith("image/"));
      const count = reading.rows === "many" ? reading.found.length : 0;
      return [
        photos && first
          ? t("paper.photos", { count: files.length })
          : files.length === 1
            ? t("paper.pdf")
            : t("paper.files", { count: files.length }),
        count > 0 && t("jot.medications", { count }),
      ]
        .filter(Boolean)
        .join(" · ");
    },
    [t],
  );
  return useCallback(
    (line: WaitingScan): { title: string; under: string } => {
      const { found, as } = line;
      const text = found?.text ?? (line.given && "text" in line.given ? line.given.text : "");
      const printed = text.split("\n").filter((one) => one.trim());
      const words = printed.length
        ? t("jot.words", { count: printed.length, first: printed[0]!.trim().slice(0, 40) })
        : "";
      if (!found) {
        // A photo's own name says nothing: its picture is on the row.
        if (line.shot) return { title: t("jot.reading"), under: "" };
        const name = line.given && "file" in line.given && line.given.file instanceof File;
        return { title: t("jot.reading"), under: name ? (line.given as { file: File }).file.name : words };
      }
      if (as === "note") return { title: t("jot.kind.note"), under: words };
      const reading = toCheck({ ...line, added: undefined, removed: undefined });
      if (!reading)
        return {
          title: t(NONE[as]),
          under: `${t(line.saved ? "jot.stillNote" : "jot.still")} ${words}`,
        };
      if (reading.rows === "many" && as === "labResults") {
        const days = [...new Set(reading.found.flatMap(({ reading: { values } }) => values.day ?? []))];
        const count = t("labs.count", { count: reading.found.length });
        const when =
          days.length > 1
            ? t("jot.dates", { count: days.length })
            : days[0] && formatDate(`${days[0]}T00:00:00Z`, "monthDayYear", "UTC");
        return {
          title: t(isMaybe(line, reading) ? "jot.maybeLabs" : "jot.kind.labResults"),
          under: when ? `${count} · ${when}` : count,
        };
      }
      if (as === "paperwork") return { title: t("jot.kind.paperwork"), under: paperWords(line, reading) };
      if (reading.rows === "many")
        return {
          title: t(`jot.kind.${as}`),
          under: t(as === "contacts" ? "jot.contacts" : "jot.medications", { count: reading.found.length }),
        };
      // store-build:
      if (isFood(reading)) {
        const { name } = reading.draft as ScannedNutrition;
        const kind = t("jot.kind.nutritionLabel");
        return name ? { title: name.text, under: kind } : { title: kind, under: words };
      }
      // store-build end
      const { name, strength, nameRead } = reading.draft as ScannedMedication;
      const said = name ? medicationTitle({ name, strength }) : nameRead?.text;
      const kind = t(isMaybe(line, reading) ? "jot.maybeLabel" : `jot.kind.${as}`);
      return said ? { title: said, under: kind } : { title: kind, under: words };
    },
    [t, paperWords],
  );
}

/** Whether a line's check has something in doubt: a row's value marked, or a line that only may be its kind. */
const inDoubt = (line: WaitingScan, reading: ScanMatch | null) =>
  !!reading &&
  (isMaybe(line, reading) ||
    (reading.rows === "many" && reading.found.some((row) => !!row.doubt || row.reading.unsure.length > 0)));

/** Whether a waiting line's check has something in doubt: its row's one "?". */
export const lineDoubt = (line: WaitingScan) => inDoubt(line, toCheck(line));

/**
 * One line of Jot's: something pasted, picked or scanned, under the box until it is saved or removed. It is the
 * one row every scan is (`ScanRow`, B-4059): what it was taken for, what was read, a "?" where its check has a
 * doubt, and the x. A tap opens its check, or for words no reader takes its small step (`QuickEntryNote`); the
 * other ways to read it are there, in the check's head. Saved, it says so with its Undo, which brings it back as
 * it was checked; removed, it says that, for about 20 s. These are the line's own words, not toasts, which a
 * modal sheet keeps out of reach.
 */
export function QuickEntryLine({
  line,
  busy,
  fresh,
  failed,
  onOpen,
  onReadNote,
}: {
  line: WaitingScan;
  busy: boolean;
  /** The newest, in the scanner's list: tinted. */
  fresh?: boolean;
  failed?: string;
  /** Opens its check, or a note's step. */
  onOpen: () => void;
  /** A note it added, read for something else in it. */
  onReadNote: () => void;
}) {
  const t = useText(scan);
  const c = useText(common);
  const { title, under } = useLineWords()(line);
  const id = useId();
  const box = useRef<HTMLLIElement>(null);
  const state = line.removed ? "removed" : line.added ? "added" : "waiting";

  // The button pressed is gone with the change: the focus goes to Undo, which says what it undoes, and on Undo
  // back to the line's action. After a save the box says where it goes (Scan, for the next one).
  const was = useRef(state);
  const placed = useRef(false);
  useEffect(() => {
    const before = was.current;
    was.current = state;
    if (before === state || state === "added") return;
    placed.current = state === "removed";
    box.current
      ?.querySelector<HTMLElement>(state === "removed" ? "[data-quick-undo]" : "[data-scan-item-open]")
      ?.focus();
    placed.current = false;
  }, [state]);

  // The time waits while the person holds the line: one who moved to it would lose their place if it went. The
  // focus put on Undo above holds nothing, or the line would never go.
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (state !== "removed" || held) return;
    // A removed line can be brought back as long as any other Undo.
    const timer = setTimeout(() => endScan(line.id), RECENT_UNDO_TOAST_MS);
    return () => clearTimeout(timer);
  }, [state, held, line.id]);

  // An action past its time, or pushed out by newer ones, can't be undone: the line says what it added, no more.
  const actions = useSyncExternalStore(subscribeRecentActions, recentActionsSnapshot, recentActionsSnapshot);
  const canUndo = !!line.added && actions.some((one) => one.id === line.added?.id);
  const [undoing, setUndoing] = useState(false);
  const [undoFailed, setUndoFailed] = useState("");
  const undo = async () => {
    if (!line.added) return;
    setUndoing(true);
    setUndoFailed("");
    const result = await undoAction(line.added.id);
    setUndoing(false);
    if (result?.ok) return markAdded(line.id, null);
    if (!result) return;
    setUndoFailed(result.error);
    // What failed can be tried again, as a new action.
    const again = recentActions(line.groupId)[0];
    if (again) markAdded(line.id, again);
  };

  const moreOf = (medicationId: string): ComponentProps<typeof MedicationScheduleStrip>["more"] => ({
    to: appUrls.editMedication(line.groupId, medicationId, "list"),
    state: fromJot(medicationSheetStateAt("schedule")),
    // Jot closes as the page changes, with its lines kept for when the sheet brings it back. Opened in a tab of
    // its own, Jot stays.
    onClick: (e) => {
      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) leaveForForm();
    },
  });

  if (state !== "waiting")
    return (
      <li ref={box} data-quick-line={state}>
        <p
          className="bg-info/10 flex min-h-14 items-center justify-between gap-3 px-3 py-1.5 text-sm"
          onFocus={() => setHeld(!placed.current)}
          onBlur={() => setHeld(false)}
        >
          <span id={id} className="min-w-0 break-words">
            {keepUnits(line.removed ? t("jot.removed", { name: title }) : (line.added?.label ?? ""))}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {line.added && line.as === "note" && (
              <Button
                variant="ghost"
                size="sm"
                aria-describedby={id}
                data-quick-read-note=""
                onClick={onReadNote}
              >
                {t("jot.readNoteAs")}
              </Button>
            )}
            {(line.removed || canUndo || undoing) && (
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0"
                aria-describedby={id}
                busy={undoing}
                data-quick-undo=""
                onClick={() => (line.removed ? removeScan(line.id, false) : void undo())}
              >
                {c("kit.undo")}
              </Button>
            )}
          </span>
        </p>
        <Message tone="error">{undoFailed}</Message>
        {line.added?.medicationId && (
          <div className="px-3 pt-1 pb-3 empty:hidden">
            <MedicationScheduleStrip
              groupId={line.groupId}
              medicationId={line.added.medicationId}
              more={moreOf(line.added.medicationId)}
            />
          </div>
        )}
        {line.added?.medicationIds && (
          // Not an empty box while none of them has a row: not read yet, or all stopped or gone since.
          <div className="hidden px-3 pt-1 pb-3 has-[li]:block">
            <List label={line.added.label}>
              {line.added.medicationIds.map((medicationId) => (
                <MedicationScheduleStrip
                  key={medicationId}
                  card
                  groupId={line.groupId}
                  medicationId={medicationId}
                  more={moreOf(medicationId)}
                />
              ))}
            </List>
          </div>
        )}
      </li>
    );

  const reading = toCheck(line);
  const note = line.as === "note";
  const pages = line.found?.pages;
  const more: ReactNode[] = [
    pages && pagesSaid(pages, t),
    note && line.found && noteWords(line.found.text).cut && t("jot.cut"),
  ].filter(Boolean);
  const remove = {
    label: line.found ? t("jot.remove", { name: title }) : t("jot.removeThis"),
    onPress: () => (line.refused ? endScan(line.id) : removeScan(line.id, true)),
  };
  return (
    <li
      ref={box}
      data-quick-line={line.refused ? "refused" : line.found ? line.as : "reading"}
      data-quick-maybe={reading && isMaybe(line, reading) ? "" : undefined}
      aria-labelledby={id}
    >
      {line.refused ? (
        <ScanRowFailed id={id} lead={lineLead(line)} remove={remove}>
          {lineFailed(line)}
        </ScanRowFailed>
      ) : (
        <span id={id} className="block">
          <ScanRow
            lead={lineLead(line)}
            name={title}
            under={under}
            more={more}
            doubt={lineDoubt(line)}
            fresh={fresh}
            busy={busy}
            // Its check; or, with nothing to check, its small step: the words, and the other ways to read them.
            onOpen={line.found ? onOpen : undefined}
            remove={remove}
          />
        </span>
      )}
      <Message tone="error">{failed}</Message>
    </li>
  );
}
