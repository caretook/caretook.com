import type { ScannedMedication } from "@caretook/data/domain";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { ReadAsChoice } from "~/components/scan";
import type { ScanMatch } from "~/lib/scan/scanFound";
import type { ReadAs, WaitingScan } from "~/lib/scan/waitingScans";

import { common, scan } from "@caretook/data/i18n";
import { medicationTitle } from "@caretook/data/schema";
import { Contact, PillBottle, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { givenAs, ReadAsMenu, ScanStatus } from "~/components/scan";
import { Button, IconButton, IconChip, Message } from "~/components/ui";
import {
  RECENT_UNDO_TOAST_MS,
  recentActions,
  recentActionsSnapshot,
  subscribeRecentActions,
  undoAction,
} from "~/lib/app-shell/recentActions";
import { noteWords } from "~/lib/assistant/plainNote";
import { formatDate } from "~/lib/core/format";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { onDemo } from "~/lib/marketing/noindex";
import { readAnything } from "~/lib/medications/scanFill";
import { pagesSaid } from "~/lib/scan/scanFound";
import { canKeepPdf, endScan, markAdded, removeScan, tickPdf } from "~/lib/scan/waitingScans";
import { isMaybeLabs } from "~/lib/timeline/labScan";
import { KIND_META } from "~/lib/timeline/entryDisplay";

const ICONS: Record<ReadAs, { icon: LucideIcon; accent?: "teal" | "indigo" }> = {
  medicationLabel: { icon: PillBottle, accent: "teal" },
  medicationList: { icon: PillBottle, accent: "teal" },
  contacts: { icon: Contact, accent: "indigo" },
  labResults: { icon: KIND_META.labResults.Icon },
  note: { icon: KIND_META.note.Icon },
};

/** A line's round icon, by what it is read as: on the line, and on its compact form in the scanner's box. */
/** Read as a kind and none of it was there: each kind's door says the same sentence. */
const NONE = {
  medicationLabel: "jot.none.medicationLabel",
  medicationList: "medication.nothing",
  contacts: "contact.nothing",
  labResults: "labs.nothing",
} as const;

export const lineIcon = (as: ReadAs, size: "sm" | "md" = "md") => (
  <IconChip icon={ICONS[as].icon} accent={ICONS[as].accent} size={size} />
);

const holds = (reading: ScanMatch) =>
  reading.rows === "many" ? reading.found.length > 0 : readAnything(reading.draft as ScannedMedication);

/** What a line has to check: the reading it is shown as. None for a note, or where nothing of that kind was found. */
export const toCheck = (line: WaitingScan): ScanMatch | null => {
  if (line.added || line.removed || line.as === "note") return null;
  const reading = line.found?.readings.find(({ kind }) => kind === line.as);
  return reading && holds(reading) ? reading : null;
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
  return useCallback(
    (line: WaitingScan): { title: string; under: string } => {
      const { found, as } = line;
      const text = found?.text ?? (line.given && "text" in line.given ? line.given.text : "");
      const printed = text.split("\n").filter((one) => one.trim());
      const words = printed.length
        ? t("jot.words", { count: printed.length, first: printed[0]!.trim().slice(0, 40) })
        : "";
      if (!found) {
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
      if (reading.rows === "many")
        return {
          title: t(`jot.kind.${as}`),
          under: t(as === "contacts" ? "jot.contacts" : "jot.medications", { count: reading.found.length }),
        };
      const { name, strength, nameRead } = reading.draft as ScannedMedication;
      const said = name ? medicationTitle({ name, strength }) : nameRead?.text;
      const kind = t(isMaybe(line, reading) ? "jot.maybeLabel" : `jot.kind.${as}`);
      return said ? { title: said, under: kind } : { title: kind, under: words };
    },
    [t],
  );
}

/**
 * One line of Jot's: something pasted, picked or scanned, under the box until it is saved or removed. It names
 * what it was taken for, with every other way to read it a tap away ("Read as"), its action at the right, and X.
 * Saved, it says so with its Undo, which brings it back as it was checked; removed, it says that, for about 20 s.
 * These are the line's own words, not toasts, which a modal sheet keeps out of reach.
 */
export function QuickEntryLine({
  line,
  ways,
  busy,
  primary,
  failed,
  onReadAs,
  onCheck,
  onAddNote,
  onReadNote,
  named = 0,
  onList,
}: {
  line: WaitingScan;
  /** What it can be read as. */
  ways: ReadAsChoice["ways"];
  busy: boolean;
  /** Its action is the main one: not where one button checks them all. */
  primary: boolean;
  failed?: string;
  onReadAs: (as: ReadAs) => void;
  onCheck: () => void;
  onAddNote: () => void;
  /** A note it added, read for something else in it. */
  onReadNote: () => void;
  /** How many listed medicines a note names, when two or more: it offers them as a list, each a question. */
  named?: number;
  onList?: () => void;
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
      ?.querySelector<HTMLElement>(state === "removed" ? "[data-quick-undo]" : "[data-quick-line-go]")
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

  if (state !== "waiting")
    return (
      <li ref={box} data-quick-line={state}>
        <p
          className="rounded-box bg-info/10 flex min-h-11 items-center justify-between gap-3 px-3 py-1.5 text-sm"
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
      </li>
    );

  const reading = toCheck(line);
  const note = line.as === "note";
  const pages = line.found?.pages;
  const more: ReactNode[] = [
    pages && pagesSaid(pages, t),
    note && line.found && noteWords(line.found.text).cut && t("jot.cut"),
  ].filter(Boolean);
  return (
    <li
      ref={box}
      className="rounded-box bg-base-100 border-base-300 border p-3"
      data-quick-line={line.refused ? "refused" : line.found ? line.as : "reading"}
      data-quick-maybe={reading && isMaybe(line, reading) ? "" : undefined}
      aria-labelledby={id}
    >
      <div className="flex items-start gap-2">
        {lineIcon(line.as)}
        <div className="min-w-0 flex-1">
          {line.refused ? (
            <div id={id}>
              <ScanStatus note={line.refused} words={{ nothing: "" }} given={givenAs(line.given)} />
            </div>
          ) : (
            <>
              <p id={id} className="font-medium break-words" data-quick-title="">
                {keepUnits(title)}
              </p>
              <p className="text-muted text-sm break-words" data-quick-under="">
                {under}
                {more.map((one, i) => (
                  <span key={i} className="block">
                    {one}
                  </span>
                ))}
              </p>
            </>
          )}
        </div>
        <IconButton
          label={line.found ? t("jot.remove", { name: title }) : t("jot.removeThis")}
          icon={X}
          onPress={() => (line.refused ? endScan(line.id) : removeScan(line.id, true))}
        />
      </div>
      {canKeepPdf(line) && !onDemo() && (
        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="checkbox checkbox-sm"
            checked={!!line.keepPdf}
            disabled={busy}
            data-quick-keep-pdf=""
            onChange={(e) => tickPdf(line.id, e.target.checked)}
          />
          <span>{t("jot.keepPdf")}</span>
        </label>
      )}
      {line.found && note && !line.saved && named >= 2 && (
        <div className="mt-2 flex items-center justify-between gap-2" data-quick-named="">
          <p className="text-muted text-sm">{t("jot.named", { count: named })}</p>
          <Button size="sm" className="shrink-0" disabled={busy} data-quick-offer="" onClick={onList}>
            {t("jot.checkNamed")}
          </Button>
        </div>
      )}
      {line.found && (
        <div
          className={`mt-2 flex items-center gap-2 ${line.of === undefined ? "justify-between" : "justify-end"}`}
        >
          {/* The medicines a note names were asked for as that: no other way to read them is offered. */}
          {line.of === undefined && (
            <ReadAsMenu as={line.as} ways={ways} disabled={busy} onChange={(as) => onReadAs(as as ReadAs)} />
          )}
          {(reading || !line.saved) && (
            <Button
              // Nothing of that kind found, or it may be no lab report: one way out of two, not the thing to do.
              variant={primary && (note || (reading && !isMaybe(line, reading))) ? "primary" : undefined}
              size="sm"
              className="shrink-0"
              busy={busy}
              data-quick-line-go=""
              onClick={reading ? onCheck : onAddNote}
            >
              {t(reading ? "jot.check" : note ? "jot.addNote" : "jot.addAsNote")}
            </Button>
          )}
        </div>
      )}
      <Message tone="error">{failed}</Message>
    </li>
  );
}
