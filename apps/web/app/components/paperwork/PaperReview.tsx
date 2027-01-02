import type { ComponentProps, ReactNode } from "react";
import type { MedicationForm } from "@caretook/data/schema";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { MedicationReaders } from "~/components/medications/useMedicationReaders";
import type { CheckField, CheckValues, PaperChecked, PaperHead } from "~/lib/paperwork/paperCheck";
import type { ContactHere } from "~/lib/providers/scannedContacts";
import type { PaperAct } from "~/lib/paperwork/paperRows";
import type { ContactField, PaperField, ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { PaperSaid, PickedPaper } from "./PaperFiles";
import type { ReadingOn } from "./PaperPages";

import { clockText, isContactKind, isWholeMoment, PAPER_STAY_KINDS, timeInZone } from "@caretook/data/domain";
import { labelWords, medications as medicationWords, scan } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import {
  CARE_PERIOD_LIMITS,
  MEDICATION_FORMS,
  MEDICATION_LIMITS,
  medicationTitle,
  PAPERWORK_LIMITS,
  PROVIDER_LIMITS,
  scheduleText,
  TIMELINE_LIMITS,
} from "@caretook/data/schema";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { useDosingChanges, useNewTimes, useOneStart } from "~/components/medications/useDosingChanges";
import { SearchFullLine } from "~/components/documents/SearchFullLine";
import { MEDICATION_GLYPH } from "~/components/medications";
import { PROVIDER_TYPE_ICONS } from "~/components/providers";
import { type ReviewField, ScanReview, useCanScan } from "~/components/scan";
import { KeepDocument } from "~/components/scan/KeepDocument";
import { ChangeLines, changesInLine } from "~/components/scan/ReviewUpdates";
import { Badge, Button, CheckField as Check, Field, toast, unfinishedDay } from "~/components/ui";
import { DayField, InlineCalendars } from "~/components/ui/date";
import { useGroup } from "~/lib/app-shell/group";
import { periodName, periodTypeMeta, periodTypeText } from "~/lib/care-periods/periodDisplay";
import { recordAction } from "~/lib/app-shell/recentActions";
import { formatDate, isDayFirst, localTimeZone } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { listedAsSaid, printedDirections } from "~/lib/medications/listQuestions";
import { acceptListed, isOtherStrength, sameMedication } from "~/lib/medications/scannedMedications";
import { dosingUpdate } from "~/lib/medications/listedUpdate";
import { onDemo } from "~/lib/marketing/noindex";
import { offerSchedules, unscheduled } from "~/lib/medications/scheduleOffer";
import { isWebsite } from "~/lib/native/platform";
import { useAllergyWarning } from "~/lib/medications/useAllergyWarning";
import {
  actAsSaid,
  actsOf,
  carriedOver,
  checkRows,
  contactRowsOf,
  findRowsOf,
  goneRows,
  homeAct,
  HOSPITAL_TAGS,
  inPhotos,
  momentsOf,
  newLast,
  printedIn,
  strayRows,
  paperChecked,
  paperContacts,
  paperGiven,
  paperMedications,
  paperTags,
  pickOf,
  stopWords,
  tickedOf,
  waitsForPick,
} from "~/lib/paperwork/paperCheck";
import { type FindClock, findHere, findKey, stayPeriods } from "~/lib/paperwork/paperFinds";
import { paperGroup } from "~/lib/paperwork/paperFinds.sync";
import { paperQuestions } from "~/lib/paperwork/paperQuestions";
import { isUnsureDay, keptTimes, lacksDay, readTimes } from "~/lib/paperwork/doseDay";
import { everyOf, routeOf } from "~/lib/paperwork/givenWords";
import { directionsKey, NEW_ONE } from "~/lib/paperwork/paperRows";
import { logsNew, planPaper } from "~/lib/paperwork/paperPlan";
import { aboutFor } from "~/lib/paperwork/paperSuggest";
import { pagesLeft, readFurther, readPaper } from "~/lib/paperwork/readPaper";
import { hasField, headingOf, isFind, isMedicine, PAPER_KINDS, partOf } from "~/lib/paperwork/paperKinds";
import { useContactFields } from "~/lib/providers/contactFields";
import { contactDraft } from "~/lib/providers/contactReader";
import { acceptContact, contactHere, isContactHere, sameContact } from "~/lib/providers/scannedContacts";
import { madeBy, watchKept } from "~/lib/paperwork/keptByServer.sync";
import { savePaper, undoPaper } from "~/lib/paperwork/savePaper.sync";
import { undoStaysText } from "~/lib/medications/undoStays";
import { fieldsLeft } from "~/lib/scan/fieldsLeft";
import { reviewRows } from "~/lib/scan/reviewRows";
import { printedFor } from "~/lib/scan/rowAsks";
import { getSync } from "~/lib/sync";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { dayKeyIn } from "~/lib/timeline/timelineDays";
import { DoseDay } from "./DoseDay";
import { PaperFiles } from "./PaperFiles";
import { PaperLinks } from "./PaperLinks";
import { PaperPages } from "./PaperPages";

/** A check left unsaved, as its caller holds it for the next look. */
export type PaperKept = {
  rows: readonly ReviewRow<CheckField>[];
  head: PaperHead;
  /** The paper as last read: a page may have been added in the check. */
  checked: PaperChecked;
  /** The rows were read before a file was added or taken out: they go over the files' own at the next look. */
  reread?: true;
};

const { given: GIVEN } = PAPER_KINDS;
/** The words over each kind, by its heading. */
const HEADINGS = {
  [PAPER_KINDS.stay.heading]: "stay",
  [PAPER_KINDS.condition.heading]: "conditions",
  [PAPER_KINDS.home.heading]: "home",
  [PAPER_KINDS.visit.heading]: "next",
  [PAPER_KINDS.given.heading]: "given",
  [PAPER_KINDS.contact.heading]: "contacts",
} as const satisfies Record<string, string>;
/** The icon a row's kind has everywhere else. */
const glyphOf = (values: CheckValues) => {
  const part = partOf(values);
  if (part === "stay") return periodTypeMeta(values.name ?? "").icon;
  if (part === "condition") return KIND_META.conditionChange.Icon;
  if (part === "visit") return KIND_META.event.Icon;
  return part === "contact"
    ? PROVIDER_TYPE_ICONS[isContactKind(values.kind) ? values.kind : "other"]
    : MEDICATION_GLYPH;
};
const isGiven = (values: CheckValues) => partOf(values) === "given";
/** Whether what is short of these moments is their day alone: every one has its time. */
const isDayless = (values: CheckValues) => {
  const short = momentsOf(values).filter((moment) => !isWholeMoment(moment));
  return short.length > 0 && short.every((moment) => /^\d{2}:\d{2}$/.test(moment));
};

/** The one empty list, so nothing is judged anew for it. */
const NO_STRAYS: readonly ScanRow<CheckField>[] = [];

/** What the paper says of itself. A day still to come is a slip of the reading: no paper is dated ahead. */
const headRead = ({ read }: PaperChecked, today: string) => {
  const day = read?.stay.to ?? read?.stay.from;
  return {
    title: (read?.title ?? "").slice(0, TIMELINE_LIMITS.title),
    day: day && day <= today ? day : undefined,
  };
};

/** All a paper's rows as its check opens with them: its medicines, what else it says, then the contacts it names. */
const rowsRead = (checked: PaperChecked, same: MedicationReaders["sameMedicine"], clock: FindClock) =>
  inPhotos<CheckField>(
    [
      ...checkRows(checked.read?.rows ?? [], checked.medications, same),
      ...findRowsOf(checked, clock),
      ...contactRowsOf(checked),
    ],
    checked.pictures,
  );

type Save = ComponentProps<typeof ScanReview<CheckField>>["save"];

/** The photos nothing was read of: the website sends them to the phone app, which says no such thing of itself. */
const unreadWords = (kept: boolean) =>
  isWebsite()
    ? (`paper.${kept ? "photosKept" : "photosOff"}` as const)
    : (`paper.${kept ? "photosUnreadKept" : "photosUnread"}` as const);

/**
 * A paper's check, before anything is saved: what is asked first, then the hospital stay, the conditions, the
 * medicines it lists for home, the visits, the medicines given in the hospital, then the
 * contacts it names, each kind under its heading (`ScanReview`), and under
 * them the paper itself (its title, day, summary and files). A contact the group has is linked to the paper by its tick
 * and never added again. A new medicine opens ticked where it read clearly; one that would stop or change
 * a medicine of the group's opens unticked, as a row to look at, and says what its tick does. A dose the paper
 * prints no whole time for isn't logged, and its row says so. With no row ticked, the paper alone is saved. One Save
 * writes all of it (`savePaper`) and one Undo takes it back. What was read in doubt is asked over its printed line
 * (`paperQuestions`), and a medicine for home is saved with its directions only once they are said right, as a
 * scanned list's is. Who may add the paper but no medication (an Easy
 * helper) gets the paper alone. Adding or removing a file reads the paper again, keeping what the person did
 * to the rows that still stand.
 */
export function PaperReview({
  checked: opened,
  searchFull = false,
  readers,
  passes,
  shown,
  keptRows,
  keptReread = false,
  keptHead,
  day,
  onto,
  keep,
  mayLeave = false,
  onFiles,
  onSaving,
  onSaved,
  onCancel,
  ...walk
}: {
  checked: PaperChecked;
  /** The server took no more words for search, as a stored file was read again. */
  searchFull?: boolean;
  readers: MedicationReaders;
  passes: readonly LocalPass[];
  /** The screen shows the save's Undo itself (a line in Jot), so there is no toast. */
  shown?: (action: RecentAction) => void;
  /** The rows and the paper as an earlier look left them. */
  keptRows?: readonly ReviewRow<CheckField>[];
  /** Those rows were read before a file was added or taken out. */
  keptReread?: boolean;
  keptHead?: PaperHead;
  /** The day the paper was being added on, for one that says none: else today. */
  day?: string;
  /**
   * The paper's page it is read on, and the title and summary typed there: they stand over what the paper says,
   * and Save writes on that paper where it is stored already. `at`: when it is, for a stored paper read again: that
   * day stands too, and its time while the day is left.
   */
  onto?: {
    id: string;
    title: string;
    summary: string;
    at?: { occurredAt: string; allDay: boolean; timeZone: string };
  };
  /**
   * Left unsaved: all of it as it stands, for the caller to hold. `over`: said once more, its files read since; only
   * where the caller still holds these rows.
   */
  keep?: (kept: PaperKept, over?: readonly ReviewRow<CheckField>[]) => void;
  /** The paper came from a file put into Jot: "Keep this document" may be switched off, and only what is ticked saved. */
  mayLeave?: boolean;
  /** A file was added or taken out in the check. */
  onFiles?: (files: readonly PickedPaper[]) => void;
  /** Save was pressed (true), or it was refused or failed (false). */
  onSaving?: (now: boolean) => void;
  /** Null where the paper itself wasn't kept. */
  onSaved: (entryId: string | null) => void;
  onCancel: (worked?: boolean) => void;
} & Pick<ComponentProps<typeof ScanReview<CheckField>>, "step" | "onSkip" | "readAs">) {
  const t = useText(scan);
  const same = readers.sameMedicine;
  const med = useText(medicationWords);
  const contact = useContactFields();
  const words = useWords();
  const saidOf = useDosingChanges(passes);
  const newTimes = useNewTimes(passes);
  const oneStart = useOneStart();
  const { id: groupId, canWrite, recipient } = useGroup();
  const allergyTo = useAllergyWarning();
  const canScan = useCanScan();
  const timeZone = recipient?.timeZone ?? localTimeZone();
  const [clock, setClock] = useState<FindClock>(() => ({ timeZone, now: new Date() }));
  const [today] = useState(() => dayKeyIn(clock.now.toISOString(), timeZone));

  /** The paper as last read: `version` grows with each reading, and the review opens anew with it. */
  const [now, setNow] = useState(() => ({
    checked: opened,
    kept: undefined as readonly ReviewRow<CheckField>[] | undefined,
    version: 0,
    /** After its further pages were read: the order the rows stand in, and how many of them are new. */
    on: undefined as ReturnType<typeof newLast> | undefined,
    /** Rows the person worked on that the paper, read since, gives no more: they stand last. */
    stray:
      canWrite && keptRows && keptReread
        ? strayRows(printedIn(keptRows, opened.still), rowsRead(opened, same, clock))
        : NO_STRAYS,
  }));
  const { checked } = now;
  const { medications, contacts, group } = checked;
  const read = headRead(checked, today);
  /** The day and time a stored paper has. */
  const stood = onto?.at && {
    day: dayKeyIn(onto.at.occurredAt, onto.at.allDay ? onto.at.timeZone : timeZone),
    time: onto.at.allDay ? null : timeInZone(new Date(onto.at.occurredAt), timeZone),
  };
  const [head, setHead] = useState<PaperHead>(
    () =>
      keptHead ?? {
        title: onto?.title || read.title,
        day: stood?.day ?? read.day ?? (day && day < today ? day : today),
        summary: onto?.summary ?? "",
        tagged: true,
        about: null,
        event: null,
        // The demo's server refuses files: only what is ticked is saved there. A stored paper stays one.
        keep: !!onto || !onDemo(),
      },
  );
  /** What the person set of the paper itself: a page read after it fills only the rest. */
  const mine = useRef({ title: !!keptHead || !!onto?.title, day: !!keptHead || !!onto?.at });
  const [touched, setTouched] = useState(!!keptHead);
  /** The day the field opened with, or a later reading gave: the field shows it from then on. */
  const [dayGiven, setDayGiven] = useState(head.day);
  /** The paper's day stands cleared or half typed: nothing is saved on the one it showed before. */
  const noDay = useRef(false);
  const say = (next: Partial<PaperHead>) => {
    mine.current = { title: mine.current.title || "title" in next, day: mine.current.day || "day" in next };
    setHead((was) => ({ ...was, ...next }));
    setTouched(true);
  };

  // Kept between draws: each row is looked for in every photo.
  const { on, stray } = now;
  const found = useMemo(() => {
    const rows = canWrite ? rowsRead(checked, same, clock) : [];
    return [...(on ? on.turn.flatMap((at) => rows[at] ?? []) : rows), ...stray];
  }, [canWrite, checked, same, clock, on, stray]);
  /** The rows of files taken out in this check, as the person left them. */
  const gone = useRef<readonly ReviewRow<CheckField>[]>([]);

  /** Whom the paper is about, of those it names that the group has. */
  const suggested = useMemo(
    () =>
      aboutFor(
        checked.named.map(({ reading }) => reading),
        contacts,
      ),
    [checked, contacts],
  );
  const titleOf = (id: string) => medications.find((one) => one.id === id)?.title ?? "";
  const nameOf = (id: string) => medications.find((one) => one.id === id)?.name;
  /** A day, with its year where that isn't this one: a December paper is often read in January. */
  const dayWord = (day: string, year = day.slice(0, 4) !== today.slice(0, 4)) =>
    formatDate(`${day}T00:00:00Z`, year ? "monthDayYear" : "monthDay", "UTC");
  /** A moment as its paper prints it, in the paper's own clock: "Dec 18, 9:00 PM", or the part it gives. */
  const momentWord = (moment: string, year?: true) => {
    const [day, time] = moment.includes("T")
      ? moment.split("T")
      : moment.includes("-")
        ? [moment, undefined]
        : [undefined, moment];
    return [day && dayWord(day, year), time && clockText(time, words)].filter(Boolean).join(", ");
  };
  /** The same with its year, as a person may type it into the box of times. */
  const momentTyped = (moment: string) => {
    const [day, time] = moment.includes("T") ? moment.split("T") : [undefined, undefined];
    return day && time
      ? `${formatDate(`${day}T00:00:00Z`, "monthDayYear", "UTC")} ${clockText(time, words)}`
      : momentWord(moment);
  };
  const formWord = (form: string) => labelWords({ medicationForm }, form as MedicationForm, words);
  const draftOf = ({ values, unsure }: Pick<ReviewRow<CheckField>, "values" | "unsure">) => {
    const draft = readers.paperTarget.toDraft({
      values,
      // Of a medicine's row, none is a contact's.
      unsure: unsure.filter((key) => key !== "which") as PaperField[],
    });
    return { ...draft, medication: { ...draft.medication, schedule: oneStart(draft.medication.schedule) } };
  };

  const rules: ReviewRules<CheckField> = {
    name: "name",
    apart: "directions",
    lacks: (values) => partOf(values) === "visit" && !values.when,
    isHere: (values) =>
      isMedicine(values)
        ? homeAct(values, medications, same)?.act === "here"
          ? "here"
          : false
        : isFind(values)
          ? findHere(values, group, timeZone)
            ? "here"
            : false
          : isContactHere(values, contacts),
    // Two kinds of row are never one entry, whatever they are called.
    same: (values) => {
      const own = isFind(values)
        ? findKey(values)
        : !isMedicine(values)
          ? sameContact(values)
          : isGiven(values)
            ? ""
            : sameMedication(values);
      return own && `${partOf(values)} ${own}`;
    },
    // Which medication of several is meant is answered, never looked away.
    holds: (key, values) => key === "which" && isMedicine(values) && waitsForPick(values, medications, same),
    // An edit may make the row one that stops or changes a medicine of the group's: that is the person's to
    // tick, and the review takes the tick off (`ReviewWords.acts`).
    edited: (values, key) => {
      if (!isMedicine(values)) return { values, unsure: [] };
      if (waitsForPick(values, medications, same)) return { values, unsure: ["which"] };
      // Corrected directions whose dose times are only near ask, as the first reading's do.
      const near = key === "directions" && !!draftOf({ values, unsure: [] }).medication.scheduleNear;
      return { values, unsure: near ? [key] : [] };
    },
  };

  /** The rows it opens with: those an earlier look left, over the files' own where they were read before a file came or went. */
  const [keptFirst] = useState(() =>
    keptRows && keptReread ? carriedOver(keptRows, reviewRows(found, rules)) : keptRows,
  );
  /** The rows as they stand in the review, with what its boxes hold, for a reading that keeps them. */
  const rowsNow = useRef<() => readonly ReviewRow<CheckField>[]>(null);

  /** How often and how, in the reader's language; words nobody knows stay as the paper prints them. */
  const everyWord = (printed: string | undefined) => {
    const often = printed && everyOf(printed);
    if (!often) return printed;
    const { say, withAsNeeded, ...counts } = often;
    const said = t(`paper.often.${say}`, counts as { count: number; from: number; to: number });
    return withAsNeeded ? `${said} ${t("paper.often.asNeeded")}` : said;
  };
  const routeWord = (printed: string | undefined) => {
    const how = printed && routeOf(printed);
    return how ? t(`paper.how.${how}`) : printed;
  };
  const given = (values: CheckValues) => {
    const moments = momentsOf(values);
    const every = everyWord(values.every);
    const whole = moments.filter(isWholeMoment);
    const short = moments.filter((moment) => !whole.includes(moment)).map((one) => momentWord(one));
    if (!whole.length)
      return [
        t(isDayless(values) ? "paper.unloggedDay" : "paper.unlogged"),
        [...short, every].filter(Boolean).join(" · "),
      ]
        .filter(Boolean)
        .join("\n");
    const unlogged = short.length ? `\n${t("paper.someUnlogged", { at: short.join(", ") })}` : "";
    const [first, last] = [momentWord(whole[0]!), momentWord(whole.at(-1)!)];
    // One dose given once is said once.
    const often = values.every ? everyOf(values.every) : null;
    if (whole.length === 1)
      return every && !(often?.say === "once" && !often.withAsNeeded)
        ? `${[t("paper.doses", { count: 1 }), first, every].join(" · ")}${unlogged}`
        : `${t("paper.once", { at: first })}${unlogged}`;
    return `${[
      // A first and a last are the two doses it prints, however many there were between them.
      values.times && t("paper.doses", { count: whole.length }),
      t("paper.firstLast", { first, last }),
      every,
    ]
      .filter(Boolean)
      .join(" · ")}${unlogged}`;
  };

  const ofOurs = (does: string | null): ReactNode => (
    <>
      <Badge>{t("paper.here")}</Badge> {does}
    </>
  );
  /** What a changed row writes, by the one rule for a list's row and a paper's (`dosingUpdate`). */
  const changeOf = ({ was, now }: Extract<PaperAct, { act: "change" }>, values: CheckValues) =>
    dosingUpdate(now, was, passes, draftOf({ values, unsure: [] }).medication.schedule);
  /** Whether a row as it stands would write its directions, and whether it would write nothing else. */
  const directionsIn = (row: ReviewRow<CheckField>, rows: readonly ReviewRow<CheckField>[]) => {
    const act = actOf(row, rows);
    const none = { asks: false, only: false };
    if (act?.act === "add") return { asks: true, only: false };
    // One the paper stops and the group doesn't have is asked once the person wants it.
    if (act?.act === "addStopped") return { asks: row.ticked, only: false };
    if (act?.act !== "change") return none;
    const { patch } = changeOf(act, row.values);
    if (!("directions" in patch)) return none;
    return { asks: true, only: !("strength" in patch) };
  };
  /** What a row does, judged with every other row as it stands: what is said is what Save writes. */
  const [saidBy, setSaidBy] = useState(() => same);
  // The names' own list may come late, and then a brand is its generic: `same` anew, all is judged anew.
  const [judged] = useState(() => new WeakMap<object, WeakMap<object, WeakMap<object, PaperAct[]>>>());
  const actOf = (row: ReviewRow<CheckField>, rows: readonly ReviewRow<CheckField>[]) => {
    // Each row asks, several times a drawing: judged once for the rows as they stand.
    const by = judged.get(same) ?? new WeakMap<object, WeakMap<object, PaperAct[]>>();
    judged.set(same, by);
    const of = by.get(medications) ?? new WeakMap<object, PaperAct[]>();
    by.set(medications, of);
    const acts = of.get(rows) ?? actsOf(rows, medications, same);
    of.set(rows, acts);
    return acts[rows.findIndex(({ id }) => id === row.id)];
  };
  /** How many of the ticked rows add something, and how many write a change: a link alone is neither. */
  const tally = (
    chosen: readonly ReviewRow<CheckField>[],
    rows: readonly ReviewRow<CheckField>[],
    given = checked.given,
  ) => {
    const acts = chosen.map((row) => {
      const act = actOf(row, rows);
      return { act: act && actAsSaid(act, row), values: row.values };
    });
    return {
      added: chosen.filter((row, i) => {
        const { act, values } = acts[i]!;
        if (isFind(values)) return !findHere(values, group, timeZone);
        if (!isMedicine(values)) return !contactHere(values, contacts);
        if (act?.act !== "given") return act?.act === "add" || act?.act === "addStopped";
        // Doses the group's medication has already are logged once.
        return (
          act.onto === "new" ||
          // Its home row unticked, it is saved as a stopped medicine of its own, doses or none.
          ("row" in act.onto && (!rows[act.onto.row]?.ticked || draftOf(row).doses.length > 0)) ||
          ("id" in act.onto && logsNew(draftOf(row).doses, given[act.onto.id] ?? [], timeZone))
        );
      }).length,
      updated: acts.filter(
        ({ act, values }) =>
          act?.act === "stop" || (act?.act === "change" && changeOf(act, values).changes.length > 0),
      ).length,
      /** Of those updated, the ones stopped. */
      stopped: acts.filter(({ act }) => act?.act === "stop").length,
    };
  };
  /** What a paper says otherwise of a medicine the group has. */
  const differsFrom = (id: string, values: CheckValues) => {
    const was = medications.find((one) => one.id === id);
    const hold = values.said === "hold" ? [t("paper.onHold")] : [];
    const other = (["strength", "directions"] as const).flatMap((key) => {
      const [paper, yours] = [values[key], was?.[key]];
      const differs =
        key === "strength"
          ? !!was && isOtherStrength(paper, was)
          : !!directionsKey(paper) && !!directionsKey(yours) && directionsKey(paper) !== directionsKey(yours);
      return differs ? [t("paper.stopOther", { paper: paper!, was: yours! })] : [];
    });
    return [...hold, ...other];
  };
  /** The paper may mean another one than the group has to stop: its dose is said beside theirs. */
  const otherStrength = (act: Extract<PaperAct, { act: "stop" }>, { strength }: CheckValues) =>
    isOtherStrength(strength, { ...act.was, name: nameOf(act.id) })
      ? t("paper.stopOther", { paper: strength!, was: act.was.strength! })
      : null;
  /** What ticking a home row does, where it is more than adding it. */
  const homeNote = (act: PaperAct, { values, unsure, here }: ReviewRow<CheckField>): ReactNode => {
    if (act.act === "stop") {
      const stop = t("paper.stopLine", { day: dayWord(head.day) });
      const other = otherStrength(act, values);
      return ofOurs(other ? `${stop}. ${other}` : stop);
    }
    if (act.act === "add") {
      // Every so many hours starts at once: a row that opens ticked says the dose it makes due.
      const { schedule, scheduleNear } = draftOf({ values, unsure: [] }).medication;
      const lines = [
        act.beside && t("paper.beside", { name: titleOf(act.beside) }),
        // The times its directions give are saved with them: they are said right together.
        schedule &&
          t(scheduleNear ? "list.scheduleNear" : "list.schedule", {
            schedule: newTimes(schedule).replace(scheduleNear ? /\.$/ : "", ""),
          }),
      ].filter(Boolean);
      return lines.length ? lines.join(" ") : null;
    }
    if (act.act === "change") {
      const { changes, after } = saidOf(changeOf(act, values));
      if (!changes.length) return ofOurs(t("paper.nowSame"));
      return (
        <>
          {ofOurs(null)}
          <ChangeLines changes={changes} unsure={unsure} />
          {after.map((line) => (
            <p key={line} className="text-muted">
              {line}
            </p>
          ))}
        </>
      );
    }
    if (act.act === "pick") return t("paper.pick");
    if (act.act === "here") {
      // Linked and never changed: what the paper says otherwise is said all the same, and that yours stays.
      const differs = differsFrom(act.id, values);
      const does = t(
        !head.keep
          ? "paper.hereNothing"
          : differs.length
            ? "paper.hereYours"
            : values.said === "change"
              ? "paper.hereStays"
              : "paper.hereLine",
      );
      // The review itself marks a row nothing tells from yours.
      if (!differs.length) return here ? does : ofOurs(does);
      return (
        <>
          {!here && ofOurs(null)}
          <p>{`${differs.join(". ")}.`.replaceAll("..", ".")}</p>
          <p>{does}</p>
        </>
      );
    }
    return act.act === "addStopped" ? t("paper.stoppedNew") : null;
  };
  /** What a stay, a visit or a condition does by its tick beyond adding it. */
  const findNote = (
    values: CheckValues,
    has = group,
    people: readonly ContactHere[] = contacts,
    at = clock,
  ) => {
    const part = partOf(values);
    if (findHere(values, has, timeZone))
      return t(head.keep && part === "visit" ? "paper.hereLine" : "paper.hereNothing");
    // Where they went after it is written with a stay: said before the tick is.
    const [, after] = part === "stay" ? stayPeriods(values, has, people, at) : [];
    return after
      ? t("paper.stayThen", {
          place: periodName({ type: after.type, label: after.label ?? null }),
          day: dayWord(values.to!.slice(0, 10)),
        })
      : null;
  };
  const note = (row: ReviewRow<CheckField>, rows: readonly ReviewRow<CheckField>[]): ReactNode => {
    if (isFind(row.values)) return findNote(row.values);
    if (!isMedicine(row.values))
      return contactHere(row.values, contacts) ? t(head.keep ? "paper.hereLine" : "paper.hereNothing") : null;
    const act = actOf(row, rows);
    if (!act) return null;
    if (!isGiven(row.values)) return homeNote(act, row);
    if (act.act === "pick") return t("paper.pick");
    if (act.act !== "given") return null;
    // It goes on at home only as the row that adds it, while that one is ticked: else it is saved as stopped.
    const { onto: to } = act;
    const goesOn = act.goesOn && (to === "new" || !("row" in to) || !!rows[to.row]?.ticked);
    const last = goesOn && draftOf(row).doses.length > 0;
    const onto = act.onto !== "new" && "id" in act.onto ? titleOf(act.onto.id) : "";
    // Nothing at home takes it: a tick adds it to the group's list as stopped, and the row says so.
    if (row.ticked && (to === "new" || ("row" in to && !rows[to.row]?.ticked))) return t("paper.stoppedNew");
    if (!last && !onto) return null;
    return (
      <>
        {last && (
          <Badge tone="info" data-paper-last-dose="">
            {t("paper.lastDose")}
          </Badge>
        )}{" "}
        {onto && t("paper.ontoHere", { name: onto })}
      </>
    );
  };

  /** The group's medicines a row may mean, each with its directions to tell it by. */
  const whichOf = (values: CheckValues) => {
    const ids = pickOf(values, medications, same) ?? [];
    return (
      medications
        .filter((one) => ids.includes(one.id))
        .map((one) => ({ value: one.id, label: [one.title, one.directions].filter(Boolean).join(", ") }))
        // What the paper stops is one they have.
        .concat(values.said === "stop" ? [] : { value: NEW_ONE, label: t("paper.asks.another") })
    );
  };

  const [reading, setReading] = useState(false);
  const fileSaid = useState<PaperSaid | null>(null);
  const files = useRef(checked.files);
  /** The files as the rows in the check were read from them. */
  const readFrom = useRef(checked.files);
  const [picked, setPicked] = useState(checked.files);
  /** The latest reading asked for: an earlier one that ends after it is dropped. */
  const asked = useRef(0);
  /** The files were read again: the review opens anew over the last one, which nobody left, so it keeps nothing. */
  const rereads = useRef(false);
  useEffect(() => {
    rereads.current = false;
  }, [now.version]);
  /** On screen, and what was handed over as the check was left: files still being read then are handed over once read. */
  const here = useRef(false);
  /** Ends as the check is left, or another reading takes over: nothing waits for a field any longer. */
  const left = useRef(new AbortController());
  /** The files' other pages being read, what stops them, and that they couldn't be. */
  const [further, setFurther] = useState<ReadingOn | null>(null);
  const [furtherFailed, setFurtherFailed] = useState(false);
  /** The files as they are now couldn't be read: the rows are those of the files before. */
  const [againFailed, setAgainFailed] = useState(false);
  const enough = useRef<AbortController>(null);
  /** The reading of other pages in hand: a file added or taken out waits for its end. */
  const readingOn = useRef<Promise<void>>(undefined);
  useEffect(() => {
    here.current = true;
    left.current = new AbortController();
    return () => {
      here.current = false;
      left.current.abort();
      enough.current?.abort();
    };
  }, []);
  const leftWith = useRef<{ rows: readonly ReviewRow<CheckField>[]; head: PaperHead } | null>(null);
  /**
   * The files as they were read last, taken into the check, with what the person did to the rows that still stand.
   * `more`: other pages of theirs, whose new rows wait for the field in hand and stand last. Answers whether the
   * check took them: not once a later reading was asked for, or the check was left with pages still to give.
   */
  const takeRead = async (turn: number, more = false) => {
    const still = await readPaper(
      files.current.map((one) => one.file),
      canScan === true,
    );
    const again = await paperChecked(getSync(), groupId, files.current, still, readers);
    // Asked first too: a reading that came after this one never waits for a field on its account.
    if (turn !== asked.current) return false;
    if (more) await fieldsLeft(left.current.signal);
    if (turn !== asked.current || (more && !here.current)) return false;
    const rows = rowsRead(again, same, clock);
    const read = headRead(again, today);
    const filled = (was: PaperHead) => ({
      ...was,
      ...(!mine.current.title && read.title && { title: read.title }),
      ...(!mine.current.day && read.day && { day: read.day }),
    });
    if (!here.current) {
      const last = leftWith.current;
      if (!last) return false;
      const stray = strayRows(printedIn(last.rows, again.still), rows);
      const kept = carriedOver(last.rows, reviewRows([...rows, ...stray], rules));
      keep?.(
        { rows: kept, head: filled(last.head), checked: again, ...(stray.length && { reread: true }) },
        last.rows,
      );
      return true;
    }
    const standing = rowsNow.current?.() ?? [];
    const before = [...standing, ...gone.current];
    const isOut = readFrom.current.some(({ id }) => !files.current.some((one) => one.id === id));
    // A file taken out takes its rows along, and one brought back has its own again; no other file moves them.
    const stray = strayRows(
      [
        ...(isOut ? printedIn(standing, again.still) : standing),
        ...(more ? [] : printedIn(gone.current, again.still)),
      ],
      rows,
    );
    const on = more ? newLast(before, reviewRows(rows, rules)) : undefined;
    const fresh = reviewRows([...(on ? on.turn.map((at) => rows[at]!) : rows), ...stray], rules);
    const kept = carriedOver(before, fresh);
    // A file taken out takes its rows along; its Undo brings them back as the person left them.
    gone.current = goneRows(before, fresh, kept);
    readFrom.current = files.current;
    setAgainFailed(false);
    rereads.current = true;
    setNow(({ version }) => ({ checked: again, kept, version: version + 1, on, stray }));
    setHead(filled);
    if (!mine.current.day && read.day) {
      noDay.current = false;
      setDayGiven(read.day);
    }
    return true;
  };
  /** Read the files' other pages, while the person goes on with the check. */
  const readOn = () => {
    const turn = ++asked.current;
    const stop = new AbortController();
    enough.current = stop;
    const from = checked.still?.text.pagesRead ?? 0;
    const to = from + pagesLeft(files.current.map((one) => one.file)).left;
    setFurtherFailed(false);
    setFurther({ from, to, page: from + 1 });
    readingOn.current = (async () => {
      let takeBack: (() => void) | undefined;
      try {
        takeBack = await readFurther(
          files.current.map((one) => one.file),
          canScan === true,
          {
            onPage: (page) =>
              turn === asked.current && !stop.signal.aborted && setFurther({ from, to, page }),
            enough: stop.signal,
          },
        );
        // A file came or went: its own reading has these pages too.
        if (turn !== asked.current) return;
        setFurther({ from, to, page: null });
        const taken = await takeRead(turn, true);
        if (!taken && turn === asked.current) takeBack();
      } catch (error) {
        if (turn !== asked.current) return;
        takeBack?.();
        console.error("Couldn't read a paper's other pages", error);
        setFurtherFailed(true);
      } finally {
        if (turn === asked.current) setFurther(null);
      }
    })();
  };
  const change = (next: (now: readonly PickedPaper[]) => PickedPaper[]) => {
    files.current = next(files.current);
    setPicked(files.current);
    onFiles?.(files.current);
    const turn = ++asked.current;
    enough.current?.abort();
    // Other pages that waited for a field wait no longer: this reading has them.
    left.current.abort();
    left.current = new AbortController();
    setFurther(null);
    setFurtherFailed(false);
    setAgainFailed(false);
    setReading(true);
    void (async () => {
      try {
        await readingOn.current;
        await takeRead(turn);
      } catch (error) {
        // The rows stand as they were read before; the file is kept with the paper all the same.
        console.error("Couldn't read a paper's files again", error);
        if (turn === asked.current) setAgainFailed(true);
      } finally {
        if (turn === asked.current) setReading(false);
      }
    })();
  };

  const saved = useRef<{ entry: string | null } | null>(null);
  const aboutRef = useRef<HTMLDivElement>(null);
  /** The demo keeps no paper: with nothing read to tick either, there is nothing to save and no day to ask. */
  const closeOnly = !head.keep && !found.length && onDemo();
  /** First of all: the file itself and whether it is kept, then whom the paper is about and its visit. */
  const first = (
    <div className="space-y-3 pb-2">
      <section aria-label={t("paper.files")} className="space-y-1.5" data-paper-kept={String(picked.length)}>
        {onDemo() ? (
          // No switch to say it beside: files are never kept there.
          !head.keep && (
            <p className="text-muted text-sm">{t(closeOnly ? "paper.notKeptFile" : "paper.notKept")}</p>
          )
        ) : (
          <PaperFiles
            files={picked}
            onChange={change}
            undoHere={fileSaid}
            beside={
              mayLeave &&
              !onto && (
                <KeepDocument
                  keep={head.keep}
                  help={head.keep ? undefined : t("paper.notKept")}
                  onChange={(keep) => say({ keep })}
                />
              )
            }
          />
        )}
        {!reading && checked.still && (
          <PaperPages
            text={checked.still.text}
            {...pagesLeft(picked.map((one) => one.file))}
            found={on?.added}
            reading={further}
            failed={furtherFailed}
            onRead={readOn}
            onStop={() => {
              enough.current?.abort();
              setFurther((was) => was && { ...was, page: null });
            }}
          />
        )}
        {!reading && checked.still && head.keep && picked.length > 0 && (
          <SearchFullLine
            stored={picked.every((one) => one.stored) ? picked[0]!.id : undefined}
            refused={searchFull}
          />
        )}
        <p role="status" className="text-muted text-sm empty:hidden" data-paper-status="">
          {[
            reading && t("paper.reading"),
            !reading && againFailed && t("paper.notReadAgain"),
            !reading && checked.unread > 0 && t(unreadWords(head.keep), { count: checked.unread }),
            !reading &&
              checked.failed > 0 &&
              t(head.keep ? "paper.notRead" : "paper.notReadOff", { count: checked.failed }),
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
        {!reading && againFailed && (
          <Button size="sm" data-paper-again="" onClick={() => change((now) => [...now])}>
            {t("paper.readAgain")}
          </Button>
        )}
      </section>
      {canWrite && head.keep && (
        <PaperLinks
          entryId={onto?.id}
          // Today alone is the day of a paper that says none: no visit is told by it.
          day={read.day || stood || head.day !== today ? head.day : null}
          suggested={suggested}
          contacts={contacts}
          about={head.about}
          event={head.event}
          onChange={say}
        />
      )}
    </div>
  );
  const about = closeOnly ? undefined : (
    <div ref={aboutRef} className="space-y-3 pb-3">
      {head.keep && (
        <Field label={t("paper.name")} kind="input">
          {(control) => (
            <input
              {...control}
              name="paper-title"
              value={head.title}
              maxLength={TIMELINE_LIMITS.title}
              onChange={(e) => say({ title: e.target.value })}
            />
          )}
        </Field>
      )}
      <InlineCalendars>
        <DayField
          // A day another page gave shows in the field.
          key={dayGiven}
          label={t("paper.day")}
          name="paper-day"
          defaultValue={head.day}
          required
          help={!read.day && !stood && head.day === today ? t("paper.dayToday") : undefined}
          onChange={(day) => {
            noDay.current = !day;
            if (day) say({ day });
          }}
        />
      </InlineCalendars>
      {head.keep && (
        <Field label={t("paper.summary")} kind="textarea">
          {(control) => (
            <textarea
              {...control}
              name="paper-summary"
              rows={3}
              value={head.summary}
              maxLength={PAPERWORK_LIMITS.summary}
              onChange={(e) => say({ summary: e.target.value })}
            />
          )}
        </Field>
      )}
    </div>
  );

  /** What was saved, where the paper itself wasn't. */
  const doesOnly = (added: number, updated: number) =>
    [added && t("paper.onlyAdded", { count: added }), updated && t("paper.onlyUpdated", { count: updated })]
      .filter(Boolean)
      .join(", ");
  const write: Save = async (rows, left, all, _day, unsaid) => {
    // What is being read may add rows nobody has seen yet.
    if (reading) return { failed: t("paper.stillReading") };
    if (further) return { failed: t("paper.pages.still") };
    // The rows are those of the files before, and may say what only a file taken out since said.
    if (againFailed && readFrom.current.some(({ id }) => !files.current.some((one) => one.id === id)))
      return { failed: t("paper.notReadAgain") };
    if (unfinishedDay(aboutRef.current) || noDay.current) return { failed: t("review.pickDay") };
    // A stay or a visit with its day taken out would write nothing.
    const [dayless, ...more] = rows.flatMap(({ values }, row) => {
      const part = partOf(values);
      if (part === "stay" && !values.from) return { row, field: "from" };
      return part === "visit" && !values.when ? { row, field: "when" } : [];
    });
    if (dayless) return { failed: t("review.pickDay"), ...dayless, more };
    const db = getSync();
    const at: FindClock = { timeZone, now: new Date() };
    // Written only as it was shown: where the group's medications have changed since the paper was read and
    // a ticked row would now do something else, or to another one, nothing is saved and the row says it anew.
    const fresh = await paperMedications(db, groupId);
    // A dose logged since, here or on another phone, is not logged again.
    const logged = await paperGiven(db, groupId);
    const contactsNow = await paperContacts(db, groupId);
    const groupNow = await paperGroup(
      db,
      groupId,
      // The rows left out too: they say what the group has as well.
      all.filter(({ values }) => isFind(values)).map(({ values }) => ({ reading: { values, unsure: [] } })),
    );
    const idIn = (all: readonly ContactHere[], { values }: ReviewRow<CheckField>) =>
      contactHere(values, all)?.id;
    // The names' own list may have come since, too: what it turned is said once before it is written.
    const showed = actsOf(all, medications, saidBy);
    const does = actsOf(all, fresh, same);
    const other = rows.findIndex((row) => {
      if (isFind(row.values))
        return (
          findHere(row.values, group, timeZone) !== findHere(row.values, groupNow, timeZone) ||
          findNote(row.values) !== findNote(row.values, groupNow, contactsNow, at)
        );
      if (!isMedicine(row.values)) return idIn(contacts, row) !== idIn(contactsNow, row);
      const place = all.findIndex(({ id }) => id === row.id);
      // One of several of the group's, and nobody has said which: never left out unsaid.
      return does[place]?.act === "pick" || JSON.stringify(showed[place]) !== JSON.stringify(does[place]);
    });
    if (other >= 0) {
      setSaidBy(() => same);
      setClock(at);
      setNow((was) => ({
        ...was,
        checked: {
          ...was.checked,
          medications: fresh,
          given: logged,
          contacts: contactsNow,
          group: groupNow,
        },
      }));
      return { failed: t("review.updateChanged"), row: other };
    }
    const ticked = tickedOf(
      rows.filter(({ values }) => isMedicine(values)),
      all,
      medications,
      same,
    ).map(({ key, act, row }) => ({
      key,
      act: actAsSaid(act, row),
      // A medicine for home has the directions the person said are right; a given one's say how it was given.
      draft: draftOf(isGiven(row.values) ? row : { ...row, values: { ...listedAsSaid(row) } }),
    }));
    const { added, updated } = tally(rows, all, logged);
    if (!head.keep && !added && !updated) {
      /** Whether a tick would save something: not on a row the group has already. */
      const isToTick = (row: ReviewRow<CheckField>) => {
        const act = actOf(row, all);
        // New directions alone count too: its tick is the yes to them, until which `tally` has the old ones.
        if (act?.act === "change") return changeOf(act, row.values).changes.length > 0;
        const one = tally([row], all, logged);
        return one.added + one.updated > 0 || act?.act === "pick";
      };
      return {
        // The demo has no switch to keep the document with.
        failed: t(
          !onDemo()
            ? "paper.nothingTicked"
            : all.some(isToTick)
              ? "paper.nothingTickedDemo"
              : "paper.nothingToTick",
        ),
      };
    }
    const title = head.title.trim();
    const plan = planPaper(ticked, {
      canWrite,
      paper: {
        title: title || null,
        day: head.day,
        time: stood?.day === head.day ? stood.time : null,
        summary: head.summary.trim() || null,
      },
      timeZone,
      given: logged,
      passes,
      // One deleted since is made again, never named to a save that would refuse it.
      tags: await paperTags(db, groupId),
      hospitalTag: head.tagged ? { name: t("paper.tag"), names: Object.values(HOSPITAL_TAGS) } : null,
      lastDoseNote: t("paper.lastDose"),
      same,
      contacts: rows
        .filter(({ values }) => partOf(values) === "contact")
        .map((row) => ({
          key: all.findIndex(({ id }) => id === row.id),
          draft: contactDraft({ values: row.values, unsure: [] }),
          here: idIn(contactsNow, row) ?? null,
        })),
      contactsHere: contactsNow,
      finds: rows
        .filter(({ values }) => isFind(values))
        .map(({ id, values }) => ({ key: all.findIndex((one) => one.id === id), values })),
      group: groupNow,
      now: at.now,
      taken: { about: head.about, event: head.event },
      keep: head.keep,
    });
    const result = await savePaper(db, groupId, plan, files.current, { onto: onto?.id });
    if (!result.ok) {
      const at = result.row === undefined ? -1 : rows.findIndex(({ id }) => id === all[result.row!]?.id);
      return { failed: result.error, ...(at >= 0 && { row: at }) };
    }
    saved.current = { entry: result.entry };
    const label = !head.keep
      ? doesOnly(added, updated)
      : updated
        ? added
          ? t("paper.savedAddedUpdated", { added, updated })
          : t("paper.savedUpdated", { count: updated })
        : added
          ? t("paper.savedAdded", { count: added })
          : t("paper.saved");
    // Those the paper added with no times yet: each one's row offers to set them.
    const medicationIds = unscheduled(
      result.medications.map(({ row, id }) => ({
        id,
        content: plan.medications.find((one) => one.row === row)?.content,
      })),
    );
    const action = recordAction({
      groupId,
      quiet: !!shown,
      data: { medicationIds },
      label: [label, left && t("labs.notAdded", { count: left }), unsaid].filter(Boolean).join(" · "),
      toastData: { "data-paper-saved": result.entry ?? "" },
      undo: async () => {
        const made = madeBy(result);
        const undone = await undoPaper(db, groupId, result);
        if (!undone.ok) return undone;
        if (undone.text) toast({ message: undone.text });
        // The server may keep one that somebody changed on another phone: said once it has answered.
        void watchKept(db, made, (stays) => {
          const text = undoStaysText(stays);
          if (text) toast({ message: text });
        }).catch((error: unknown) => console.warn("Couldn't watch what an Undo left", error));
        return undone;
      },
    });
    if (shown) shown(action);
    else offerSchedules({ groupId, medicationIds });
    return { ok: true };
  };

  const medicineFields: ReviewField<CheckField>[] = [
    {
      key: "name",
      label: (values) => {
        const part = partOf(values);
        return isFind(values) ? t(`paper.find.${part as "stay"}`) : med("form.name");
      },
      // A stay is one of two kinds.
      options: (values) =>
        partOf(values) === "stay"
          ? PAPER_STAY_KINDS.map((value) => ({ value, label: periodTypeText(value) }))
          : undefined,
      maxLength: MEDICATION_LIMITS.name,
    },
    {
      key: "which",
      label: t("paper.which"),
      options: whichOf,
      shows: (values) => isMedicine(values) && !!pickOf(values, medications, same),
    },
    {
      key: "strength",
      label: med("form.strength"),
      maxLength: MEDICATION_LIMITS.strength,
    },
    {
      key: "form",
      label: med("form.form"),
      options: MEDICATION_FORMS.map((value) => ({ value, label: formWord(value) })),
    },
    {
      key: "directions",
      label: med("form.directions"),
      long: true,
      maxLength: MEDICATION_LIMITS.directions,
    },
    {
      key: "reason",
      label: med("form.reason"),
      maxLength: MEDICATION_LIMITS.reason,
    },
    {
      key: "amount",
      label: t("paper.amount"),
      maxLength: MEDICATION_LIMITS.doseAmount,
    },
    { key: "route", label: t("paper.route"), maxLength: 80 },
    { key: "every", label: t("paper.every"), maxLength: 80 },
    {
      key: "first",
      label: t("paper.first"),
      input: "moment",
      say: momentWord,
      shows: (values) => !values.times,
    },
    {
      key: "last",
      label: t("paper.last"),
      input: "moment",
      say: momentWord,
      shows: (values) => !values.times,
    },
    {
      key: "times",
      label: t("paper.times"),
      long: true,
      say: (value) =>
        value
          .split(/\s+/)
          .map((one) => momentWord(one))
          .join("; "),
      typed: (value) => value.split(/\s+/).map(momentTyped).join(", "),
      over: (box) => <DoseDay {...box} />,
      overWhen: (value) => lacksDay(value, isDayFirst()),
      waits: isUnsureDay,
      shows: (values) => !!values.times,
    },
  ];
  const findFields: ReviewField<CheckField>[] = [
    ...(["from", "to", "when"] as const).map((key) => ({
      key,
      label: t(`paper.find.${key}`),
      input: "dayOrMoment" as const,
      say: momentWord,
      emptyUnder: true as const,
    })),
    { key: "who", label: t("paper.find.who"), maxLength: PROVIDER_LIMITS.name },
    { key: "where", label: t("paper.find.where"), maxLength: CARE_PERIOD_LIMITS.placeDetail },
  ];
  const contactFields = contact.fields.filter(({ key }) => key !== "name") as ReviewField<CheckField>[];
  /** Every kind's fields in one order: a row shows those its kind has. */
  const fields = [...medicineFields, ...findFields, ...contactFields].map((field) => ({
    ...field,
    shows: (values: CheckValues) => hasField(values, field.key) && (field.shows?.(values) ?? true),
  }));
  /** A stay's or a visit's own values in a line: when, then whom it is with and where. */
  const findUnder = ({ part, name, from, to, when, soon, who, where }: CheckValues) =>
    [
      from && to
        ? t("paper.fromTo", { from: momentWord(from), to: momentWord(to) })
        : from && momentWord(from),
      // With no day, when it is in the paper's own words.
      when ? momentWord(when) : part === "visit" && (soon ?? t("paper.noDayGiven")),
      who && !name?.includes(who) && who,
      where,
    ]
      .filter(Boolean)
      .join(" · ");
  const askedOf = (row: ReviewRow<CheckField>) =>
    paperQuestions(row, readers.nearestNames, {
      ask: (key) => t(`list.asks.${key}`),
      label: (key) => med(`form.${key}`),
      form: formWord,
      leaveOut: t("list.leaveOut"),
      nearName: t("review.nearName"),
      which: {
        ask: t("paper.asks.which"),
        label: t("paper.which"),
        answers: whichOf(row.values),
      },
      when: (key, alone) => t(alone ? "paper.asks.once" : `paper.asks.${key}`),
      whenLabel: (key) => t(`paper.${key}`),
      // With its year: that may be all the paper leaves out.
      moments: (value) =>
        value
          .split(/\s+/)
          .map((one) => momentWord(one, true))
          .join("; "),
      find: (key) => ({ ask: t(`paper.asks.${key}`), label: t(`paper.find.${key}`) }),
      contact: contact.questionWords,
    });

  return (
    <ScanReview<CheckField>
      {...walk}
      // A paper read again with another page is a review of its own, opened with what the person had done.
      key={now.version}
      found={found}
      kept={now.version ? now.kept : keptFirst}
      held={touched || now.version > 0}
      rules={rules}
      about={about}
      first={first}
      rowQuestions={{
        of: askedOf,
        // One the group has, of which the paper says something else: never folded away as nothing new.
        seen: (row, rows) => {
          const act = isMedicine(row.values) ? actOf(row, rows) : null;
          return act?.act === "here" && differsFrom(act.id, row.values).length > 0;
        },
        pictures: checked.pictures,
        whole: (row, rows) =>
          !isMedicine(row.values) || ["add", "addStopped", "given"].includes(actOf(row, rows)?.act ?? ""),
        shows: (row, rows) => {
          if (!isMedicine(row.values)) return null;
          const act = actOf(row, rows)?.act;
          const printed = printedFor(row.source, row.values.name ?? row.values.nameRead);
          // The gravest thing a tick does here: the words that say it are in sight.
          if (act === "stop" || act === "addStopped")
            return { printed: stopWords(row.source, checked.still?.text.lines ?? []) };
          if (act === "change") return directionsIn(row, rows).asks ? null : { printed };
          if (!isGiven(row.values) || act === "pick") return null;
          if (momentsOf(row.values).length && momentsOf(row.values).every(isWholeMoment)) return null;
          const { times, first, last } = row.values;
          return {
            printed,
            fix: times ? "times" : last && (!first || isWholeMoment(first)) ? "last" : "first",
          };
        },
        apart: {
          ask: t("list.askDirections"),
          label: med("form.directions"),
          yes: t("list.directionsYes"),
          printed: ({ source, values }) => printedDirections(source, values.directions ?? ""),
          all: (count) => t("list.directionsAll", { count }),
          right: t("list.directionsRight"),
          allRight: (count) => t("list.directionsRightAll", { count }),
          asks: (row, rows) => directionsIn(row, rows).asks,
          only: (row, rows) => directionsIn(row, rows).only,
          left: (count) => t("list.directionsLeft", { count }),
        },
      }}
      saveNone={closeOnly ? undefined : t("paper.save")}
      closeOnly={closeOnly}
      rowsNow={rowsNow}
      fields={fields}
      accept={(key, value) =>
        // A name is as long as either kind's may be; the contact's other fields are its own.
        key !== "name" && PAPER_KINDS.contact.fields.has(key)
          ? acceptContact(key as ContactField, value)
          : key === "name" || key === "strength" || key === "form" || key === "directions" || key === "reason"
            ? acceptListed(key, value)
            : key === "amount"
              ? value.slice(0, MEDICATION_LIMITS.doseAmount)
              : key === "times"
                ? // "12/18 9:15 PM" as typed is the moment it says; a time alone has the day of a one-day visit.
                  keptTimes(value, checked.read?.stay, isDayFirst())
                : value
      }
      compact={{
        value: "strength",
        icon: (values) =>
          createElement(glyphOf(values), { "aria-hidden": true, className: "text-muted size-4 shrink-0" }),
        beside: (values) => (isGiven(values) ? (values.amount ?? "") : ""),
        under: (values) =>
          isFind(values)
            ? findUnder(values)
            : !isMedicine(values)
              ? [
                  values.kind && contact.kindWords(values.kind),
                  values.specialty,
                  values.phone,
                  values.phone2,
                  values.email,
                  values.address,
                  values.placeName,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : isGiven(values)
                ? [given(values), routeWord(values.route)].filter(Boolean).join(" · ")
                : [values.said && t(`paper.said.${values.said as "new"}`), values.directions]
                    .filter(Boolean)
                    .join(" · "),
      }}
      groups={{
        of: headingOf,
        title: (key) => t(`paper.${HEADINGS[key] ?? "home"}`),
        count: (count) => t("paper.count", { count }),
        whole: {
          after: (key, away) =>
            key === GIVEN.heading && (
              <Check
                size="sm"
                className="text-muted"
                label={
                  away
                    ? t("paper.tagOnKind", { kind: t("paper.given"), tag: t("paper.tag") })
                    : t("paper.tagOn", { tag: t("paper.tag") })
                }
                checked={head.tagged}
                data-paper-tag=""
                onChange={(event) => say({ tagged: event.target.checked })}
              />
            ),
        },
      }}
      words={{
        title: t("paper.title"),
        hereMore: (count) => t("list.hereMore", { count }),
        lead: t(found.length ? "paper.lead" : head.keep ? "paper.leadNone" : "paper.leadNoneOff"),
        add: (_count, _updates, chosen = [], rows = []) => {
          const { added, updated, stopped } = tally(chosen, rows);
          if (stopped) {
            const changed = updated - stopped;
            const does = [
              added && t("paper.countAdd", { count: added }),
              changed && t("paper.countUpdate", { count: changed }),
              t("paper.countStop", { count: stopped }),
            ]
              .filter(Boolean)
              .join(", ");
            return head.keep ? t("paper.saveDo", { does }) : does.charAt(0).toUpperCase() + does.slice(1);
          }
          if (!head.keep) {
            if (added && updated) return t("list.addUpdate", { added, updated });
            if (updated) return t("list.updateOnly", { count: updated });
            return added ? t("paper.onlyAdd", { count: added }) : t("paper.save");
          }
          if (!updated) return added ? t("paper.saveAdd", { count: added }) : t("paper.save");
          return added
            ? t("paper.saveAddUpdate", { added, updated })
            : t("paper.saveUpdate", { count: updated });
        },
        summary: (values) => {
          const { name } = values;
          if (partOf(values) === "stay") return periodTypeText(name ?? "");
          if (!isMedicine(values)) return name ?? "";
          const strength = isGiven(values) ? values.amount : values.strength;
          return name ? medicationTitle({ name, strength }) : (values.nameRead ?? strength ?? "");
        },
        under: (key, typed, { over }) => {
          if (key === "when" && !typed.when && typed.soon) return t("list.printed", { text: typed.soon });
          if (!isMedicine(typed)) return null;
          // The times as the box says them, where each can be read.
          const times = key === "times" && typed.times && readTimes(typed.times, isDayFirst());
          const values = times ? { ...typed, times } : typed;
          if (key === "name")
            return values.nameRead && values.name && values.name !== values.nameRead
              ? t("list.printed", { text: values.nameRead })
              : null;
          // A moment short of its day or its time: what is missing, under its box.
          if (key === "first" || key === "last" || key === "times") {
            if (key === "times" && isUnsureDay(typed.times!))
              return t("paper.eitherDay", { example: momentTyped(`${today}T21:15`) });
            if (values[key]!.split(/\s+/).every(isWholeMoment)) return null;
            // The box takes no day without its time, so it is empty: the day read is said under it.
            if (key !== "times" && /^\d{4}-\d{2}-\d{2}$/.test(values[key]!))
              return t("paper.noTimeDay", { day: momentWord(values[key]!) });
            // Said once, under the first, where neither has its whole time.
            if (key === "last" && values.first && !isWholeMoment(values.first)) return null;
            if (!isDayless(values)) return t("paper.noTime");
            if (key !== "times") return t("paper.noDay");
            return over
              ? t("paper.noDayOpen")
              : t("paper.noDayEach", { example: momentTyped(`${today}T21:15`) });
          }
          if (key !== "directions") return null;
          const { schedule, scheduleNear } = draftOf({ values, unsure: [] }).medication;
          const act = homeAct(values, medications, same)?.act;
          // One stopped has no times, and one every so many hours says its first dose in the row's own note.
          if (act === "stop" || act === "addStopped") return null;
          if (schedule)
            return t(scheduleNear ? "list.scheduleNear" : "list.schedule", {
              schedule: scheduleText(schedule, passes, null, words),
            });
          return act === "add" ? t("list.noTimes") : null;
        },
        // What is stopped or was given is taken no more: only a medicine to take is held up to the allergies.
        warn: (values) =>
          partOf(values) !== "home" || values.said === "stop" || values.said === "hold"
            ? null
            : allergyTo(values.name),
        picks: ({ values: { nameRead } }) =>
          nameRead
            ? {
                said: t(readers.nearestNames(nameRead).length ? "label.nameRead" : "label.nameReadOnly", {
                  text: nameRead,
                }),
                label: t("label.picks"),
                names: readers.nearestNames(nameRead),
              }
            : null,
        note,
        stops: (row, rows) => {
          const act = isMedicine(row.values) && !isGiven(row.values) ? actOf(row, rows) : null;
          if (act?.act !== "stop") return null;
          const name = titleOf(act.id);
          const says = t("paper.stopSays", { name, day: dayWord(head.day) });
          const other = otherStrength(act, row.values);
          return { name, text: other ? `${says} ${other}.` : says };
        },
        acted: (row, rows) => {
          const act = isMedicine(row.values) && !isGiven(row.values) ? actOf(row, rows) : null;
          const line = row.values.directions ?? null;
          if (act?.act === "stop") return { line, answer: t("paper.willStop", { day: dayWord(head.day) }) };
          if (act?.act !== "change") return null;
          const { changes } = saidOf(changeOf(act, row.values));
          return {
            line: changesInLine(changes) || line,
            answer: t("review.willUpdate"),
          };
        },
        acting: (row, rows) => {
          const act = actOf(row, rows)?.act;
          return act === "stop" || act === "change" ? act : null;
        },
        // A medicine the group has is added by no yes: it is linked, and with no document kept there is nothing to do.
        linking: (row, rows) =>
          isMedicine(row.values) && !isGiven(row.values) && actOf(row, rows)?.act === "here"
            ? head.keep
              ? { ask: t("paper.linkThis"), yes: t("paper.linkYes") }
              : { ask: t("paper.here"), yes: t("paper.hereYes") }
            : null,
        tickSays: (row, rows) => {
          const act = actOf(row, rows)?.act;
          return act === "stop" ? t("paper.tickStop") : act === "change" ? t("paper.tickChange") : null;
        },
        needs: (row, rows) => (actOf(row, rows)?.act === "pick" ? "which" : null),
        acts: (row, rows) => {
          const act = actOf(row, rows);
          // One of several of the group's: its tick writes nothing until the person says which.
          if (act?.act === "pick") return "pick";
          if (isGiven(row.values)) return null;
          if (act?.act === "stop") return `stop ${act.id}`;
          if (act?.act !== "change") return null;
          return JSON.stringify([
            act.id,
            ...saidOf(changeOf(act, row.values)).changes.map(({ text }) => text),
          ]);
        },
      }}
      keep={
        keep &&
        ((now) => {
          if (rereads.current) return;
          // The files as they are now, a page just added too; the rows may still be those of the last reading,
          // and then a file just brought back has its own among those that went with it.
          const changed = files.current !== checked.files;
          // New rows stood last here, and the next look has the paper's own order: the rows go over that anew. So they
          // do where some are the person's alone, no reading's.
          const reread = changed || !!on || stray.length > 0;
          const rows = changed ? [...now, ...gone.current] : now;
          leftWith.current = { rows, head };
          keep({ rows, head, checked: { ...checked, files: files.current }, ...(reread && { reread }) });
        })
      }
      save={async (...args) => {
        // Said from its first line: the page may be left while the group is read again, before anything is written.
        onSaving?.(true);
        let done = false;
        try {
          const result = await write(...args);
          done = "ok" in result;
          return result;
        } finally {
          if (!done) onSaving?.(false);
        }
      }}
      onSaved={() => saved.current && onSaved(saved.current.entry)}
      onCancel={onCancel}
    />
  );
}
