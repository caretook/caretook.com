import type { ScanKind, ScanRow } from "@caretook/data/domain";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { PickedPaper } from "~/components/paperwork/PaperFiles";
import type { PaperHead } from "~/lib/paperwork/paperCheck";
import type { StillRefusal } from "./readStill";
import type { ReviewRow } from "./reviewRows";
import type { PagesRead, ScanFound, ScanMatch } from "./scanFound";

import { specimensApart } from "@caretook/data/domain";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { addUnsaved } from "~/lib/app-shell/unsaved";
import { onForget } from "~/lib/auth/onForget";
import { onDemo } from "../marketing/noindex";
import { useDisplaysWaitingIn } from "./displaysWaiting";

// What Jot was given and hasn't saved: each paste, file and scan is a line under its box until it is saved,
// removed or Jot closes on it saved. Held here, not in the box, because the box goes when Jot closes (a label's
// "More details" opens the form over it) and every other line, with the edits made in its check, must still be
// there when Jot opens again. In memory only, as `scanHandover`: never in history state or storage, and dropped
// at sign-out with the rest a person leaves on a device (`onForget`). Each is its person's besides: nobody else
// on the device is shown one.

/** What a line can be read as: a reader's kind, or a note, which every text is. */
export type ReadAs = ScanKind | "note";
/**
 * What was put into Jot: pasted words, a file, or the files of one paper, chosen as that. `perhaps`: only
 * picked together, so one paper unless each of them alone is a lab report, then a line each.
 */
export type Given = { text: string } | { file: Blob } | { paper: readonly PickedPaper[]; perhaps?: true };
/** A check's rows as it left them, whichever kind's. */
type KeptRows = readonly ReviewRow<string>[];

/** One line of Jot's. With neither `given` nor `found` its camera screen is still up. */
export type WaitingScan = {
  id: number;
  /** When it was given or scanned: where it stands among the other scans, a device's photos too. */
  at?: number;
  groupId: string;
  userId: string;
  /** Pasted or picked, and not read yet. */
  given?: Given;
  /**
   * What was given is a photo from the scanner, read behind its camera: it may be a device's screen. `taken` with
   * the camera just now, or `chosen` from the phone's files.
   */
  shot?: "taken" | "chosen";
  /** That photo, kept while its row says nothing came of it: it shows which one. In memory only, gone with the row. */
  picture?: Blob;
  /** Its words are a saved note's: the note stays as it is, so it is no note to add, and what is found is added. */
  saved?: true;
  /** The medicines a note's words name, asked for from that note's line (its id): read one way only. */
  of?: number;
  /**
   * The files it was read from, which the person picked, in their order: a PDF, and a photo too where files are
   * documents (`keepScan`'s `document`); a line that grew has each page's own. In memory only, unless they are
   * kept (`keepPdf`).
   */
  pdfs?: readonly File[];
  /** Every file it was made of, photos too: what a paper is kept with. In memory only, as the PDF. */
  files?: readonly PickedPaper[];
  /** The paper's own title, day and summary, as its check was left. */
  paper?: PaperHead;
  /**
   * Read before a file was added or taken out: its kept `rows` alone, which the check then lays over the files'
   * own, or `all` of it, the words its other readings are made of too (`rereadWords`).
   */
  reread?: "all" | "rows";
  /** Whether the files are kept with the entry made of it: on at first where files are documents, else the person's to switch on. */
  keepPdf?: boolean;
  /** Why a file gave no words. */
  refused?: StillRefusal;
  /** The name of the file that was refused: the file itself is let go. */
  refusedName?: string;
  found: ScanFound<ScanKind> | null;
  /** What it is shown as; the person's pick wins over the likeliest. */
  as: ReadAs;
  /** The rows each kind's check was left with, edits and all. */
  kept?: Partial<Record<ScanKind, KeptRows>>;
  /** The day each kind's check had picked for a page that names none. */
  keptDay?: Partial<Record<ScanKind, string>>;
  /** It was saved: that action, with its Undo; and the medication a label's check added, whose schedule its line offers to set, or those a list's or a paper's did. */
  added?: Pick<RecentAction, "id" | "label"> & { medicationId?: string; medicationIds?: readonly string[] };
  /** The person took it away: its Undo shows in its place for a while. */
  removed?: boolean;
};

let scans: readonly WaitingScan[] = [];
let next = 0;
const listeners = new Set<() => void>();

const set = (to: readonly WaitingScan[]) => {
  scans = to;
  for (const listener of listeners) listener();
};
const change = (id: number, to: (one: WaitingScan) => WaitingScan) =>
  set(scans.map((one) => (one.id === id ? to(one) : one)));
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const all = () => scans;

/** A new line of this person's for the group: what was `given`, or a camera screen about to open; its id. */
export function startScan(
  groupId: string,
  userId: string,
  given?: Given,
  { saved, shot }: { saved?: true; shot?: WaitingScan["shot"] } = {},
) {
  const id = next++;
  set([
    ...scans,
    {
      id,
      at: Date.now(),
      groupId,
      userId,
      found: null,
      as: "note",
      ...(given && { given }),
      ...(saved && { saved }),
      ...(shot && { shot }),
    },
  ]);
  return id;
}

/**
 * A line of what a note's words name, beside the note's own (which stays a note to add): read already, and
 * `saved`, since nothing of it is a note to add. Its id.
 */
export function startNamed(groupId: string, userId: string, found: ScanFound<ScanKind>, of: number) {
  const id = next++;
  set([
    ...scans,
    { id, at: Date.now(), groupId, userId, found, as: found.readings[0]?.kind ?? "note", saved: true, of },
  ]);
  return id;
}

/**
 * What it read, shown the likeliest way; a text no reader knows is a note (a saved note's, a list with nothing in
 * it). `document`: its file is one to keep, a photo too.
 */
export const keepScan = (id: number, found: ScanFound<ScanKind>, { document }: { document?: boolean } = {}) =>
  change(id, ({ given, ...one }) => {
    const paper = given && "paper" in given ? given.paper : undefined;
    // Only a file that was picked, in Jot's box or on the scan's screen: never a picture just taken.
    const file = one.shot === "taken" ? undefined : (pickedFile(given) ?? found.file);
    const files = paper ?? (file && [{ id: crypto.randomUUID(), file }]);
    // A paper is its files: words alone, or a photo the camera took to read, make none.
    const readings = files ? found.readings : found.readings.filter(({ kind }) => kind !== "paperwork");
    return {
      ...one,
      // A camera's line was made before anything was scanned: it is scanned now.
      ...(!given && { at: Date.now() }),
      found: { ...found, readings },
      as: readings[0]?.kind ?? (one.saved ? "medicationList" : "note"),
      ...(files && { files }),
      ...(file && (document || isPdf(found)) && { pdfs: [file] }),
      ...(document && !onDemo() && { keepPdf: true }),
    };
  });
/** The file a line was given, which the person picked; undefined for words, a paper's files, or a bare picture. */
export const pickedFile = (given: Given | undefined) =>
  given && "file" in given && given.file instanceof File ? given.file : undefined;
/** Read from a PDF's pages: a file whose text isn't a picture's. */
export const isPdf = ({ still }: Pick<ScanFound, "still">) => !!still && !still.photo;
/** Whether the entry made of a line can keep its files: a note or lab results have Files; medicines and contacts don't. */
export const canKeepPdf = ({ pdfs, as }: WaitingScan) =>
  !!pdfs?.length && (as === "note" || as === "labResults");
/** The person's switch: the files are kept, or not. */
export const tickPdf = (id: number, keepPdf: boolean) => change(id, (one) => ({ ...one, keepPdf }));
/** The PDFs to keep with what a line's save made: none where the switch is off. */
export const pdfsToKeep = (line: WaitingScan): readonly File[] =>
  line.keepPdf && canKeepPdf(line) ? line.pdfs! : [];

/** A scan's rows, each saying which photo it is from once there may be more than one: `before` it come others'. */
const placed = ({ pictures }: ScanFound<ScanKind>, rows: readonly ScanRow[], before: number) =>
  rows.map((row) => {
    const own = row.photo ?? (pictures?.length === 1 ? 0 : -1);
    return { ...row, photo: own < 0 ? -1 : own + before };
  });

/** Two pages of one thing as one scan: the words of both, and each kind's rows together. Read again, it is from its words. */
const joined = (was: ScanFound<ScanKind>, more: ScanFound<ScanKind>): ScanFound<ScanKind> => {
  const pages = was.pages ?? more.pages;
  const pictures = [...(was.pictures ?? []), ...(more.pictures ?? [])];
  const own = (reading: ScanMatch<ScanKind>, from: ScanFound<ScanKind>, before: number) =>
    reading.rows === "many" && pictures.length
      ? { ...reading, found: placed(from, reading.found, before) }
      : reading;
  const later = more.readings.map((reading) => own(reading, more, was.pictures?.length ?? 0));
  return {
    text: `${was.text}\n${more.text}`,
    readings: [
      ...was.readings.map((one) => {
        const reading = own(one, was, 0);
        const other = later.find(({ kind }) => kind === reading.kind);
        return reading.rows === "many" && other?.rows === "many"
          ? { ...reading, found: [...reading.found, ...specimensApart(other.found, reading.found.length)] }
          : reading;
      }),
      // What only the later page reads as stays a way to read the line ("Read as").
      ...later.filter(({ kind }) => !was.readings.some((reading) => reading.kind === kind)),
    ],
    ...(pages && { pages }),
    ...(pictures.length > 0 && { pictures }),
  };
};
/** Another page of what a line holds (a report's second page): the line grows, with that page's own file, and stays one. */
export const growScan = (id: number, more: ScanFound<ScanKind>) =>
  change(id, (one) => {
    if (!one.found) return one;
    const { file } = more;
    return {
      ...one,
      found: joined(one.found, more),
      kept: undefined,
      keptDay: undefined,
      ...(file && isPdf(more) && { pdfs: [...(one.pdfs ?? []), file] }),
      ...(file && one.files && { files: [...one.files, { id: crypto.randomUUID(), file }] }),
    };
  });

/** Every line as it stands now, for a handler that can't wait for a render. */
export const scansNow = () => scans;

/** A file that gave no words. */
export const refuseScan = (id: number, refused: StillRefusal) =>
  change(id, ({ given, ...one }) => ({
    ...one,
    refused,
    ...(one.shot && given && "file" in given && { picture: given.file }),
    ...(given && "file" in given && given.file instanceof File && { refusedName: given.file.name }),
  }));

/** Shown another way, with that way's reading when it was only now read so. The line as it is then. */
export const readScanAs = (id: number, as: ReadAs, reading?: ScanMatch<ScanKind>) => {
  change(id, (one) => ({
    ...one,
    as,
    found:
      one.found && reading
        ? {
            ...one.found,
            readings: [...one.found.readings.filter(({ kind }) => kind !== reading.kind), reading],
          }
        : one.found,
  }));
  return scans.find((one) => one.id === id);
};

/** A line's panel was photographed again from its check: its reading, photo and rows as they are now. */
export const keepRetaken = (
  id: number,
  reading: ScanMatch<ScanKind>,
  pictures: ScanFound["pictures"],
  row: ReviewRow<string>,
) => {
  change(id, (one) => ({ ...one, found: one.found && { ...one.found, pictures } }));
  readScanAs(id, reading.kind, reading);
  keepRows(id, reading.kind, [row]);
};

/** More pages of a line's file were read in the check of this kind (`ReadOn`): its rows now, and how much they are from. */
export const readOnIn = (
  id: number,
  kind: ScanKind,
  found: readonly ScanRow[],
  pages: PagesRead | undefined,
) =>
  change(id, (one) => ({
    ...one,
    found: one.found && {
      ...one.found,
      readings: one.found.readings.map((reading) =>
        reading.kind === kind && reading.rows === "many"
          ? { ...reading, found, pages: pages ?? null }
          : reading,
      ),
    },
  }));

/** A check was left: its rows as they stand, and the day picked for its page, for the next look. */
export const keepRows = (id: number, kind: ScanKind, rows: KeptRows, day?: string) =>
  change(id, ({ keptDay: { [kind]: _, ...days } = {}, ...one }) => ({
    ...one,
    kept: { ...one.kept, [kind]: rows },
    keptDay: { ...days, ...(day && { [kind]: day }) },
  }));

/**
 * A paper's check was left: its rows, what was typed of the paper itself, and its files with what was read of
 * them, which a page added there changed. `reread`: these rows and words are from before that change. `over`: for
 * files read after the check was left, only where these rows are still the ones held, and it is neither read
 * another way by now nor was worked on so.
 */
export const keepPaper = (
  id: number,
  {
    rows,
    paper,
    files,
    reread,
  }: { rows: KeptRows; paper: PaperHead; files: readonly PickedPaper[]; reread?: boolean },
  found: ScanFound<ScanKind>,
  over?: KeptRows,
) =>
  change(id, (one) => {
    const moved =
      one.as !== "paperwork" || one.kept?.paperwork !== over || Object.keys(one.kept ?? {}).length > 1;
    if (over && moved) return one;
    const same =
      one.reread !== "all" &&
      files.length === one.files?.length &&
      files.every((file, i) => file.id === one.files?.[i]?.id);
    // Other files are other words: how they read as anything else goes, with what those checks held, and it is
    // the paper it was left as.
    return {
      ...one,
      paper,
      files,
      reread: reread ? "all" : undefined,
      ...(!same && { found, as: "paperwork" as const }),
      kept: { ...(same && one.kept), paperwork: rows },
    };
  });

/** The words of a paper's files as they are now, for its other readings; its kept rows are still the older ones. */
export const rereadWords = (id: number, found: ScanFound<ScanKind>) =>
  change(id, (one) => (one.reread === "all" ? { ...one, found, reread: "rows" } : one));

/** It was saved, by this action; null: that was undone, and it waits again as it was checked. */
export const markAdded = (
  id: number,
  action: (Pick<RecentAction, "id" | "label"> & { data?: unknown }) | null,
) =>
  change(id, ({ added: _, ...one }) => {
    if (!action) return one;
    const { data, label } = action;
    const medicationId =
      typeof data === "object" && data && "medicationId" in data && typeof data.medicationId === "string"
        ? data.medicationId
        : undefined;
    const medicationIds =
      typeof data === "object" && data && "medicationIds" in data && Array.isArray(data.medicationIds)
        ? data.medicationIds.filter((id) => typeof id === "string")
        : [];
    return {
      ...one,
      added: {
        id: action.id,
        label,
        ...(medicationId && { medicationId }),
        ...(medicationIds.length > 0 && { medicationIds }),
      },
    };
  });

/** Taken away by the person, or brought back. */
export const removeScan = (id: number, removed: boolean) => change(id, (one) => ({ ...one, removed }));

/** A line is over: removed, cancelled, or saved from the full form. */
export const endScan = (id: number) => set(scans.filter((one) => one.id !== id));

/** Jot is closing for the full form ("More details"), not for good: it comes back when the form closes. */
let away = false;
export const leaveForForm = () => {
  away = true;
};

/** A saved note read again in which nothing was found: there is nothing to add, or to lose. */
const isSpent = ({ saved, found }: WaitingScan) => !!saved && !!found && !found.readings.length;
/**
 * Jot closed: what it added goes, unless it only left for the form. What was removed goes for good, and a camera
 * screen that was up doesn't open by itself again.
 */
export const endSitting = () => {
  const stays = (one: WaitingScan) =>
    !one.removed && !isSpent(one) && (one.added ? away : !!(one.given ?? one.refused ?? one.found));
  if (!scans.every(stays)) set(scans.filter(stays));
  away = false;
};

/**
 * A scanner opened from a form (`useScanDoor`) asks for one line's check: Jot, which holds the checks, opens with
 * it and closes again when it is left. `gone`: the check left for the full form, so the scanner isn't come back to.
 */
let asked: { id: number; gone: () => void } | null = null;
export const askCheck = (id: number, gone: () => void) => {
  asked = { id, gone };
  for (const hear of askers) hear();
};
/** The one Jot has opened, until it is left. */
let answering: { id: number; gone: () => void } | null = null;
/** The check asked for, taken: it is asked once. */
export const takeAskedCheck = () => {
  answering = asked;
  asked = null;
  return answering;
};
/** Whether a form's scanner asked for the check in hand: Jot closes as it is left, and shows no line of it. */
export const checkIsAsked = () => answering !== null;
/** The check in hand is left: what asked for it, if a form's scanner did. */
export const endAskedCheck = () => {
  const was = answering;
  answering = null;
  return was;
};
const askers = new Set<() => void>();
/** Hear `askCheck` (Jot's lines); returns the cleanup. */
export const onAskedCheck = (hear: () => void) => {
  askers.add(hear);
  return () => void askers.delete(hear);
};

let drops = 0;
/** How many times every line was dropped (`dropWaitingScans`): a pick still being looked at adds none once it has changed. */
export const scanDrops = () => drops;

/** Every line goes. */
export const dropWaitingScans = () => {
  drops += 1;
  asked = answering = null;
  if (scans.length) set([]);
};

onForget(dropWaitingScans);

/** Someone else's go: the person here now is `userId`. */
const dropOthers = (userId: string) => {
  if (scans.some((one) => one.userId !== userId)) set(scans.filter((one) => one.userId === userId));
};

/** This person's lines for the group, the oldest first. Whoever was here before has theirs dropped. */
export function useWaitingScans(groupId: string, userId: string) {
  const now = useSyncExternalStore(subscribe, all, all);
  useEffect(() => dropOthers(userId), [userId]);
  return useMemo(
    () => now.filter((one) => one.groupId === groupId && one.userId === userId),
    [now, groupId, userId],
  );
}

/** Waiting lines are what a person still has to check or add: not one added, removed, refused or still in the camera. */
const isWaiting = (one: WaitingScan) =>
  !one.added && !one.removed && !isSpent(one) && !!(one.given ?? one.found);
const waiting = (groupId: string) => scans.filter((one) => one.groupId === groupId && isWaiting(one)).length;
// They are in memory only, and Jot closed shows none: the page doesn't reload by itself over them.
addUnsaved(() => scans.some(isWaiting));
const none = () => 0;
/** How many lines wait in Jot for the group, for its button. */
export const useWaitingCount = (groupId: string) =>
  // A device's photo waits in the same list: it counts as a line does.
  useSyncExternalStore(subscribe, () => waiting(groupId), none) + useDisplaysWaitingIn(groupId);
