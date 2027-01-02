import type { ReadAsChoice } from "./ReadAsMenu";
import type { ScanRow } from "@caretook/data/domain";
import type { ReactNode, Ref } from "react";
import type { Waved } from "~/lib/scan/asideRows";
import type { Here, ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { RowAsk } from "~/lib/scan/rowAsks";
import type { PagesRead, ScanPicture } from "~/lib/scan/scanFound";

import { common, scan as scanText } from "@caretook/data/i18n";
import { Check, CheckCheck, Plus } from "lucide-react";
import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  Badge,
  Button,
  Chevron,
  ConfirmDialog,
  Field,
  hasUnfinishedPart,
  Message,
  unfinishedDay,
} from "~/components/ui";
import { DayField, InlineCalendars } from "~/components/ui/date";
import { useText } from "~/lib/i18n/useText";
import {
  answerAsk,
  askedNo,
  askOf,
  asideLines,
  seenChange,
  heldForOrder,
  heldLines,
  unwaveAside,
  waveAside,
  wavedIn,
} from "~/lib/scan/asideRows";
import { workedRows } from "~/lib/scan/furtherRows";
import {
  apartOpen,
  clear,
  asksLook,
  askedOf,
  besideAs,
  canTick,
  doneRow,
  doubtsOf,
  editRow,
  isTouched,
  keepsTick,
  leaveRow,
  lookOrder,
  reviewRows,
  rowsOver,
  sayRight,
  secondsOf,
  settleAll,
  settleRow,
  tickedRows,
  standUpdate,
  tickNew,
  tickRow,
  tickUpdate,
  settleUpdates,
  standingValues,
  updateHeldBy,
  weighAgain,
  twins,
} from "~/lib/scan/reviewRows";
import { printedFor } from "~/lib/scan/rowAsks";
import { pagesSaid } from "~/lib/scan/scanFound";
import { tapGuard } from "~/lib/scan/tapGuard";
import type { CardHandle, ReviewCards } from "./ReviewCards";

import { CheckCard, CheckedPart, CheckPart, questionOf, Settled } from "./CheckCard";
import { NamePicks } from "./NamePicks";
import { ReviewAside, ReviewAsk, ReviewHeld, ReviewSeen } from "./ReviewAside";
import { CardItem } from "./ReviewCards";
import { ReadAsLine } from "./ReadAsMenu";
import { CHANGE, ChangeTap, LINE, optionsOf, saidIn, TAP } from "./reviewParts";
import { ChangeLines, type ReviewChange, changesInLine } from "./ReviewUpdates";
import { ScanDialog } from "./ScanDialog";
import { DoubtMark } from "./ScannedMark";
import { useRowStrips, type RowPiece } from "./useRowStrips";
import { ScanRowGone } from "./ScanRow";
import {
  ANSWERS,
  PieceImage,
  PrintedPiece,
  StripQuestion,
  type StripAnswer,
  type StripAsk,
} from "./StripQuestion";

type ReviewOptions = readonly { value: string; label: string }[];

/** What a control over a box still has to do to its words: them as they are to be kept, or null while it can't. */
type Late = (typed: string) => string | null;
/**
 * The box a control stands over: its value, a way to set it, and Escape's way out of the row. `typing`: the person is
 * in the box. `onLate`: what the row does to the words as it is kept (null: nothing more); while that can't be done
 * the row stays open.
 */
export type OverBox = {
  value: string;
  typing: boolean;
  onValue: (value: string) => void;
  onLate: (late: Late | null) => void;
  onBack: () => void;
};
/** From leaving a box to what that brings: a press on a button under it lands before anything moves. */
const LEFT_MS = 300;

/** One of a row's fields, as the review shows it to fix. */
export type ReviewField<Key extends string> = {
  key: Key;
  /** What the field is called; by the row's values, where a kind of row calls it something else. */
  label: string | ((values: Partial<Record<Key, string>>) => string);
  /** A choice among these, in place of typed words; by the row's values, where they say which there are. */
  options?: ReviewOptions | ((values: Partial<Record<Key, string>>) => ReviewOptions | undefined);
  /** Room for a sentence. */
  long?: boolean;
  maxLength?: number;
  /** Whether a row with these values has this field at all. */
  shows?: (values: Partial<Record<Key, string>>) => boolean;
  /** A day or a count: its box is the phone's own for one. */
  /**
   * `moment`: a day with its time ("2026-12-18T21:00"), in any check. `dayOrMoment`: a day, with its time where the
   * value has one.
   */
  input?: "date" | "number" | "moment" | "dayOrMoment";
  /** What an open row says under this value while it is in doubt, in place of the usual line; "" for nothing. */
  doubt?: (values: Partial<Record<Key, string>>) => string;
  /** How a value is said on its line, when not as it is kept (a day, in the reader's order). One record's only. */
  say?: (value: string) => string;
  /** How a long value stands in its box, when not as it is kept: typed so, it is taken as the same. */
  typed?: (value: string) => string;
  /** A control on a line of its own over the box in an open row; a value it sets stands in the box as `typed` says. */
  over?: (box: OverBox) => ReactNode;
  /** The values that bring `over`: as the row opens, or as the box is left. Come, it stays until the row closes. */
  overWhen?: (value: string) => boolean;
  /** Typed words the row can't keep as they stand: it stays open over them, and `words.under` says why. */
  waits?: (typed: string) => boolean;
  /** Its box has its line under it (`words.under`) while it is empty too. */
  emptyUnder?: true;
  /** With a value, it stands under one folded line with the others like it ("Also read: …"). One record's only. */
  folded?: boolean;
};

/**
 * One record's quick check, in place of a page's rows: no tick (the button adds the one
 * thing), `line` under the title, the row's name picks while its name is typed, and `more` as a plain way on to
 * the record's full form, at the end of its fields.
 */
export type ReviewOne<Key extends string> = {
  /** Where it asks about its values (`questions`) there is none: the record's name and what is to check stand there. */
  line?: string;
  /** What heads the folded values: it is given their labels, joined. */
  also: (labels: string) => string;
  /** Over the name, when the group has it already: said as a sentence, with what adding does. */
  here: (values: Partial<Record<Key, string>>, here: "here" | "other") => string | null;
  /** Under an open box whose value is in doubt: what to compare it with. */
  doubt: string;
  /** Over the printed row a value in hand was read from: what it was read off ("Read from the label:"). */
  from?: string;
  /**
   * `line`: over its button, what waits there, by how many values are in doubt and not asked about. `also`: what
   * was read that the check doesn't have, and leaves out of what it adds.
   */
  more?: {
    label: string;
    line?: (count: number) => string;
    also?: string;
    onPress: (row: ReviewRow<Key>) => void;
  };
  /**
   * Values too many for a line each, in a table of the kind's own after the rest, folded till it is opened. Those in
   * doubt are asked as any other (`questions`); a tap on any line asks about it there, in its place (`ask`).
   */
  table?: {
    holds: (row: ReviewRow<Key>, key: Key) => boolean;
    ask: (row: ReviewRow<Key>, key: Key) => StripAsk | null;
    show: (row: ReviewRow<Key>, at: ReviewTable<Key>) => ReactNode;
    /**
     * The printed row of each of its values, shown with its question where one of `pictures` has it. `photo`: which,
     * where there are several. `apart`: it is no row of the table, and is cut out alone, without neighbors.
     */
    printed?: readonly { key: Key; printed: string; photo?: number; apart?: true }[];
    pictures?: readonly ScanPicture[];
    /**
     * A line the person says isn't there goes with its value, with an Undo: `by` is the value that says it is gone,
     * kept with the row's others (null: that line can't go), and `gone` the lines gone so far, each with what its
     * Undo stands beside.
     */
    off?: {
      by: (key: Key) => Key | null;
      gone: (row: ReviewRow<Key>) => readonly { key: Key; said: string }[];
    };
  };
  /**
   * What is asked of its values in doubt, in order, one at a time under the values, with the row it was read from and
   * a few answers; answered, it stands under "Checked". `needed`: nothing is saved while it is open. A value in doubt with no question here
   * stands plainly on its line, counted over the way to the form (`more`), and holds nothing. Asked of the values that opened in doubt, for as long as the check is open.
   */
  questions?: (row: ReviewRow<Key>) => readonly (StripAsk & { key: Key; needed?: true })[];
  /** Those of `questions` that another answer or an edit may bring (`ReviewRules.edited`), so asked whenever they come. */
  later?: readonly Key[];
  /**
   * The record as it stands is one the group has already, and this is a newer look at it (a refill's label):
   * null where it isn't. Then `note` stands over the name in place of `here`, what would change shows as lines
   * (`changes`, each a field of the row: its "?" goes with it), the primary is `label` and writes them (`save`),
   * and `addNew` stays as a plain button at the end of the fields. With no change the primary only closes the
   * check, or is `instead`.
   * `addNew` saves at once where adding asks nothing; else the row is one to add (`ReviewRow.as`), for which this
   * is null, and its questions are answered first.
   */
  update?: (row: ReviewRow<Key>) => ReviewUpdate<Key> | null;
  /**
   * Under what is said of the record the group has: what else can be done with it from here. `asking`: an answered
   * question opened again, whose value is unsettled until it is answered.
   */
  beside?: (row: ReviewRow<Key>, asking: Key | null) => ReactNode;
};

/** How the table of one record's values stands (`ReviewOne.table`). */
export type ReviewTable<Key extends string> = {
  open: boolean;
  onToggle: () => void;
  /** The line asked about, and its question, which stands in the line's place. */
  asking: { key: Key; card: ReactNode } | null;
  onAsk: (key: Key) => void;
  disabled: boolean;
};

/** One record's table of values, in the place the review gives it. */
function TablePart<Key extends string>({
  show,
  row,
  asked,
  children,
  ...at
}: Omit<ReviewTable<Key>, "asking"> & {
  /** The value asked about in its line; `children` is its question. */
  asked: Key | null;
  children: ReactNode;
  show: NonNullable<ReviewOne<Key>["table"]>["show"];
  row: ReviewRow<Key>;
}) {
  return show(row, {
    ...at,
    asking: asked && {
      key: asked,
      card: (
        <CheckCard first={false} anew>
          {children}
        </CheckCard>
      ),
    },
  });
}

type LeaveReview = (to: (rows: readonly ReviewRow<string>[]) => void) => void;
const Leaving = createContext<LeaveReview>((to) => to([]));
/**
 * The way to another screen, for what a caller draws in a check (`beside`, `instead`): what a box still open holds is
 * taken in, and `to` gets the rows as they stand.
 */
export const useLeaveReview = () => useContext(Leaving);

/**
 * What a page's rows ask (`of`): each value of a row in doubt, one after the other, over the line it was read from,
 * cut out of `pictures` where it is found there. Answered, a row is ticked and stands as a line where it asked, and
 * left out nothing ticks it but the person. A row in doubt with nothing asked of it, or whose lines
 * may have run together, is asked about whole ("Add this?").
 */
export type ReviewRowQuestions<Key extends string> = {
  of: (row: ReviewRow<Key>) => readonly RowAsk<Key>[];
  pictures?: readonly ScanPicture[];
  /**
   * A value asked once over the rows that stand together on the page, before anything else is asked of them: `of` gives
   * a row's group and its question, null for one that isn't asked. Its answer is said for all of them; "Other" has each
   * row ask its own (`ReviewRowQuestions.of`), and a tap on the answer asks again.
   *
   * Not a heading's question (`ReviewGroups.ask`): that one is of the value the page is saved and headed by (`by`, its
   * day), one a page's kind has, and a row may wait for its day and for this at once. Nor can that one be handed to
   * its rows one by one.
   */
  over?: {
    key: Key;
    of: (row: Pick<ReviewRow<Key>, "values" | "source">) => { group: string; asked: StripAsk } | null;
  };
  /**
   * Whether a row in doubt as a whole is asked "Add this?". Not where its tick is no adding: one that would stop or
   * change what the group has says so on its row, and its tick is the answer to that.
   */
  whole?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => boolean;
  /**
   * The printed words a row shows as it stands though nothing is asked of it: what it would do, or can't, is read off
   * them. `fix`: with "Fix it" under them, which opens the row at this value.
   */
  shows?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => { printed: string; fix?: Key } | null;
  /**
   * A row the group has that is to be seen all the same, though nothing is asked of it (the page
   * says something else of it than the group does). It stands among what is to check, never folded away.
   */
  seen?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => boolean;
  /**
   * What is asked of the value a row's tick doesn't stand for (`ReviewRules.apart`): under it on every row, over the
   * line it was read from. `all`: under the rows, one tap that says it is right in each with no mark.
   */
  apart?: {
    ask: string;
    label: string;
    yes: string;
    printed: (row: ReviewRow<Key>) => string;
    all: (count: number) => string;
    /** Said under it once the person said it is right. */
    right: string;
    /** The same of all the rows the one tap for all said it of, once, beside its Undo. */
    allRight: (count: number) => string;
    /** Whether the row as it stands would write that value; without it, wherever it has one. */
    asks?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => boolean;
    /** Its tick would write nothing else (`ReviewWords.acts`): saying the value right is the tick. */
    only?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => boolean;
    /** Said once they are added: the rows nobody said it of, saved without it. */
    left: (count: number) => string;
  };
};
/** The strip of what a row shows unasked (`ReviewRowQuestions.shows`). */
const SHOWN = "shown";
/** How many of the values asked next are named under the card. */
const NEXT_NAMES = 3;
/** With fewer rows to say it of, each row's own answer is as near. */
const SAY_ALL_FROM = 2;
/** "Other" of a question whose value has boxes of its own (`RowAsk.opens`). */
const OPENS = "opens";
/** The answer that opens a box for another day (`ReviewGroups.confirm`). */
const OTHER_DAY = "other";
/** An answer on a card about a whole row. */
const ANSWER = "bg-base-100 min-h-12";
/** The question about a whole row, beside those about its values. */
const WHOLE = "row";

/** What a record already there would take from this one (`ReviewOne.update`). */
export type ReviewUpdate<Key extends string> = {
  note: string;
  /** The check's lead while Update is what it does, where not the check's own; null: none (there is nothing to do). */
  line?: string | null;
  /** `text`: as shown ("2 → 5"); `heard`: the same in words for a screen reader. */
  changes: readonly ReviewChange<Key>[];
  /** Under them: what stays as it is, and is to be looked at now. */
  stays?: string | null;
  /** The values that say which record it is, beside the name: one in doubt holds Update as a changed one does. */
  by?: readonly Key[];
  /** Of those, the ones the record has: a scan that lacks one is looked at before Update. */
  needs?: readonly Key[];
  label: string;
  /** None where a question offered it, whose line takes back to it. */
  addNew: string | null;
  save: () => Promise<ReviewSaved>;
  /** The primary button itself, where nothing would change and something else is worth doing; Cancel is beside it. */
  instead?: (asking: Key | null) => ReactNode;
};

/**
 * What a list's row would change in the entry the group has (`ReviewWords.update`): `note` over its changes
 * (or alone, where it says nothing new), and `after` under them, what stays as it is.
 */
export type ReviewRowUpdate<Key extends string> = {
  note: string;
  /** The entry's name as `note` says it: it stands in a name's weight there. */
  name?: string;
  /** Which entry it is: a tick given for one is never another's. */
  id?: string;
  /** The values that say which entry it is, beside the name: one in doubt holds the tick as a changed one does. */
  by?: readonly Key[];
  /** Of those, the ones the entry has: a row that lacks one is looked at before its tick. */
  needs?: readonly Key[];
  changes: readonly ReviewChange<Key>[];
  after?: readonly string[];
  /**
   * With no changes: the page says something of the entry that is to be seen all the same, though nothing can be done
   * about it here ("On hold"). The row stands in sight under this badge, over its printed line, with nothing to tap.
   */
  badge?: string;
};

/** The words a kind of row gives the review. */
export type ReviewWords<Key extends string> = {
  title: string;
  /**
   * The button, for this many ticked rows: it says what it adds ("Add 2 contacts"). `updates`: how many of
   * them update an entry the group has, and add nothing ("Add 2, update 1"). `chosen`: those rows, and every
   * row, for a kind whose ticks do more than that.
   */
  add: (
    count: number,
    updates?: number,
    chosen?: readonly ReviewRow<Key>[],
    rows?: readonly ReviewRow<Key>[],
  ) => string;
  /** What a row is, in a line: its tick is named by it ("Add Lisinopril 10 mg"). */
  summary: (values: Partial<Record<Key, string>>) => string;
  /**
   * A line under one of a row's values: what follows from it, said so it is checked with it. `asUpdate`: the
   * row stands as an update of an entry the group has, which says what it writes in its own lines. `doubt`:
   * the row's own (`ReviewRow.doubt`), for one the page says was stopped. `over`: the field's own control stands
   * over its box.
   */
  under?: (
    key: Key,
    values: Partial<Record<Key, string>>,
    row: { asUpdate: boolean; doubt: ReviewRow<Key>["doubt"]; over?: boolean },
  ) => string | null;
  /** The badge on a row the group has under the same name, with something else said. */
  hereOther?: string;
  /** Under a row's name field while it is empty: what was read, and names to pick from. */
  picks?: (row: ReviewRow<Key>) => { said: string; label: string; names: readonly string[] } | null;
  /** Under a row: what saving it will do beyond its fields. `rows`: every row as it stands, with this one. */
  note?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => ReactNode;
  /**
   * What a row's tick does to an entry the group has already, as text (a paper that stops or changes a
   * medication): null for one that only adds. Such a row is never the app's to tick, nor "Tick all"'s, and its
   * tick holds only for what its `note` said as the person gave it (`settleUpdates`).
   */
  acts?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => string | null;
  /** On the card of a row that stops an entry (`acting`), all it says over its printed line; null: the row itself. */
  stops?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => { text: string; name: string } | null;
  /** Of a row that does something to an entry, under "Checked": it in a line, and what will be done. */
  acted?: (
    row: ReviewRow<Key>,
    rows: readonly ReviewRow<Key>[],
  ) => { line: string | null; answer: string } | null;
  /** What the yes to a row does to an entry the group has, where it isn't added: its card asks that. */
  acting?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => "stop" | "change" | null;
  /** The card's question and its yes, where the yes to a row neither adds nor changes anything ("Link this?"). */
  linking?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => { ask: string; yes: string } | null;
  /** Said on an unticked row whose tick does more than add it, in place of "Check this row" ("Tick to stop it"). */
  tickSays?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => string | null;
  /** The value without which a row's tick would write nothing: a tap on its tick opens the row there. */
  needs?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => Key | null;
  /** A warning on a row as its values stand, right under its name (an allergy it matches). It blocks nothing. */
  warn?: (values: Partial<Record<Key, string>>) => string | null;
  /**
   * The line under the title, in place of how many were found: what these rows are and where they go; by the
   * rows as they stand, where an answer changes it (a day picked for a date that read two ways).
   */
  lead?: string | ((rows: readonly ReviewRow<Key>[]) => string);
  /** Why rows with no doubt of their own open unticked, said once over them ("From a list of past results…"). */
  reason?: string;
  /** With it, the rows the group has already are folded into this one line at the list's foot. */
  hereMore?: (count: number) => string;
  /**
   * A row whose entry the group has, where the kind can say which one and what the row would change in it;
   * null where it can't (the row stands as any the group has). With changes, the row is one to check: it
   * shows them, and the yes to it updates that entry (`ReviewRow.as`), never ticked for
   * the person; "Add as a new one" adds a second instead. With none it is folded under `hereMore`. Which rows
   * stand where is fixed as the review opens. Not for the short rows (`ReviewCompact`).
   */
  update?: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => ReviewRowUpdate<Key> | null;
};

/**
 * The short form of a row, for rows that are a name and a number and come by the dozen: the tick, the name,
 * the value at the right as its record shows it, and one line under the name for the rest. A tap on any of them
 * opens the row as the full form does. The printed line shows only on a row in doubt or opened. A value in
 * doubt carries a "?".
 */
export type ReviewCompact<Key extends string> = {
  /** The value at the right. */
  value: Key;
  /**
   * What kind of thing a row is, before its name, for a page of several kinds. With it, a kind of one row stands under
   * no heading (`ReviewGroups.whole`): a paper that names one of each would be all headings.
   */
  icon?: (values: Partial<Record<Key, string>>) => ReactNode;
  /** What stands beside the value as read: its unit. On a row whose kind has no `value` it stands in its place. */
  beside: (values: Partial<Record<Key, string>>) => string;
  /** The word a reader looks for after it, in the value's weight: its flag's. */
  mark?: (values: Partial<Record<Key, string>>) => string;
  /** The row's other values in one line under the name ("Range 135 to 145"). */
  under: (values: Partial<Record<Key, string>>) => string | null;
  /** The same in a few signs ("135–145"): a row nothing is asked of is one line with it. */
  short?: (values: Partial<Record<Key, string>>) => string | null;
};

/**
 * Rows under headings, as they will be saved: `of` is a row's heading's key, and the headings stand with the
 * greatest key first (days: the newest). One key on the page: no heading.
 */
export type ReviewGroups<Key extends string> = {
  of: (values: Partial<Record<Key, string>>) => string;
  title: (key: string) => string;
  /** The field a group is of (a row's day): in doubt in a row, its mark stands on the row's own heading word. */
  by?: Key;
  count: (count: number) => string;
  /**
   * A `by` value read whole but in doubt is asked once over the page, for every row that has it: right for them
   * all, or another day for them all. `rows`: those rows, `alone` where they are all the page has. `label`: what
   * the value is called.
   */
  confirm?: (
    key: string,
    rows: readonly Partial<Record<Key, string>>[],
    alone: boolean,
  ) => { ask: string; label: string; yes: string; other: string; title?: string };
  /**
   * A row whose `by` value is in doubt because what the page prints for it reads more than one way (a date,
   * the day or the month first): asked once over the rows that print the same, never row by row. `key` names
   * the question, `title` is what was printed, the rows' heading until it is answered; `said` the question;
   * `picks` the answers, each the value `by` takes and the `way` of reading it is: one answer goes for every
   * question asked `together` with it (one page's dates) that nobody answered by hand.
   */
  ask?: (values: Partial<Record<Key, string>>) => ReviewQuestion | null;
  /**
   * In each section the rows stand under their headings, and what is said over the page stands over them all: for
   * a page whose headings are kinds of thing (a paper's medicines, what a
   * hospital gave), where a row is looked for under its kind. A heading stands even alone. `after`: the
   * last line under a heading's rows (a choice about them), which keeps the heading there. `away`: they stand
   * under no heading ("Checked"), so it names their kind.
   */
  whole?: { after?: (key: string, away?: boolean) => ReactNode };
};

/** The page's day, as a thing to check. */
const PAGE_DAY = "day";

/**
 * One thing to check, of the page's or a row's: the page's day, a day in doubt, a date that reads two ways, the
 * question over a list, a value asked over rows, a row, a card.
 */
type Thing = { key: string } & (
  | { kind: "day" }
  | { kind: "list" }
  | { kind: "confirm"; group: Doubted }
  | { kind: "head"; group: Doubted }
  | { kind: "over"; group: { key: string; asked: StripAsk; ids: number[] } }
  | { kind: "row"; id: number }
  | { kind: "card"; id: number }
);
const rowThing = (id: number): Thing => ({ key: `row-${id}`, kind: "row", id });

/** What a heading in doubt is asked (`ReviewGroups.ask`). */
export type ReviewQuestion = {
  key: string;
  title: string;
  said: string;
  together?: string;
  picks: readonly { label: string; value: string; way: string }[];
};

/**
 * The rows under one heading whose own value is in doubt, as the page was read: `asked` where it is a question.
 * `here`: those of a day asked over the page that the group has under it, which stay folded while it has them.
 */
type Doubted = {
  key: string;
  asked: boolean;
  together?: string;
  ids: readonly number[];
  here: readonly number[];
};

/**
 * A day for the whole page, asked once under the review's title: `value` is the day it opens with ("YYYY-MM-DD",
 * an entry's own, or the one an earlier look picked), or null for none yet, and then Save waits until one is picked. The day in hand reaches `save`.
 */
export type ReviewDay<Key extends string = string> = {
  /** The question over its field, on its card. */
  ask?: string;
  label: string;
  value: string | null;
  /** The field whose doubt a picked day settles in every row: a row with nothing else against it ticks then. */
  settles?: Key;
  /** Whether a row with none waits for it (every one, when left out): one whose own date can't be read may not. */
  isFor?: (values: Partial<Record<Key, string>>) => boolean;
  /**
   * A day the page itself gives a reason to offer (the one day its dated rows have): `said` asks, and one tap
   * on `label` picks `value`, as a heading's answers do. The field stays for any other day.
   */
  offer?: { said: string; label: string; value: string };
};

/** A check as it stands, for a caller that reads more of its page meanwhile (`ReadOn`). */
export type ReviewStand<Key extends string = string> = {
  rows: readonly ReviewRow<Key>[];
  day?: string;
  /** The ids of the rows the person did anything to. */
  worked: ReadonlySet<number>;
};

/** What a save answers: done, or why not, and for which of the rows it was given. */
// Here and not in reviewRows.ts: the build puts every small module of lib/ the app's first screen can reach in
// what each /app page loads, and only this screen takes a page's answer back.
/**
 * A row with nothing against it but the doubt of one field that is asked over its heading, never in the row (its
 * day's): named, that field alone in doubt, neither in the group nor a twin.
 */
export const clearBut = <Key extends string>(row: ReviewRow<Key>, key: Key, rules: ReviewRules<Key>) =>
  canTick(row, rules) &&
  row.unsure.length > 0 &&
  row.unsure.every((one) => one === key) &&
  row.doubt === "unsure" &&
  !!row.byField &&
  !row.left &&
  !row.here &&
  !row.twice;

/**
 * The rows after what was said for the whole page (`settleAll`) is taken back: the rows `ids` names lose that
 * field's value and wait for it again, unticked; everything else of them stays (a value the person typed, a
 * tick they took off, or gave to a row that gets none by itself). With `read`, the value as the page has it stands
 * again, in doubt as it opened. All are weighed again, for twins and for what the group has, as `settleAll` weighs
 * them: by the page as it now is.
 */
export function takeBackAll<Key extends string>(
  rows: readonly ReviewRow<Key>[],
  ids: ReadonlySet<number>,
  key: Key,
  rules: ReviewRules<Key>,
  read?: string,
): ReviewRow<Key>[] {
  const before = secondsOf(rows, rules);
  const back = rows.map((row, i): ReviewRow<Key> => {
    if (!ids.has(row.id)) return row;
    // The app's own tick, a turned-down row's twin's too, waits for the value with the row.
    const isApps = row.ticked && clear({ ...row, twice: before[i]! }, rules);
    const { [key]: _gone, ...values } = row.values;
    const as = { ...values, ...(read && { [key]: read }) } as Partial<Record<Key, string>>;
    const kept = rules.follows?.(as, key) ?? as;
    return {
      ...row,
      values: kept,
      unsure: row.unsure.includes(key) ? row.unsure : [...row.unsure, key],
      ...(!row.doubt && { doubt: "unsure" as const, byField: true }),
      ticked: row.ticked && !isApps,
      ...(isApps && { waits: true as const }),
    };
  });
  const twice = twins(back, rules);
  const second = secondsOf(back, rules);
  return back.map((row, i) => {
    const now = { ...row, twice: twice[i]!, here: rules.isHere(row.values, back, row.doubt) };
    if (ids.has(row.id)) return { ...now, ticked: keepsTick(row, now, second[i]!) };
    return besideAs(row, now, { isSecond: second[i]!, isTwin: now.twice }, rules);
  });
}

/**
 * How many of one record's values still need a look: each one read in doubt (a "?") that the person has neither
 * changed nor looked at since (Done on its row settles them).
 */
export const valuesToLook = <Key extends string>(
  row: Pick<ReviewRow<Key>, "values" | "unsure"> | undefined,
  fields: readonly ReviewField<Key>[],
) =>
  row
    ? fields.filter(
        ({ key, shows }) => (shows?.(row.values) ?? true) && !!row.values[key] && row.unsure.includes(key),
      ).length
    : 0;

/** A printed line no row took that looks like one, offered as a row to add: it asks nothing and is counted nowhere. */
const isMissed = <Key extends string>(row: Pick<ReviewRow<Key>, "doubt">) => row.doubt === "missed";

/** The foot's buttons on the narrowest phone: each a little less wide, so three, or two with long words, share one row. */
const NARROW = "max-[22rem]:px-2.5";

/**
 * `field` of a refusal: the value of that row at fault. The row opens on it, and its box says why. `more`: other rows
 * refused for the same reason, each marked where it stands.
 */
export type ReviewSaved =
  | { ok: true }
  | { failed: string; row?: number; field?: string; more?: readonly { row: number; field?: string }[] };

/** What a save was refused for, and the rows it is said on: with none, over the button. */
type Refusal = { message: string; at: readonly { row: number; field?: string }[] };
/** A refusal once a row was looked at again: still said on the others. */
const lookedAt = (was: Refusal | null, row: number): Refusal | null => {
  if (!was?.at.some((one) => one.row === row)) return was;
  const at = was.at.filter((one) => one.row !== row);
  return at.length ? { ...was, at } : null;
};

/** What the value that says a line is gone holds: whether the line was asked about, for its Undo. */
const [WAS_ASKED, WAS_SURE] = ["asked", "sure"] as const;

/**
 * What a scanned page held, a row an entry, before anything is saved: a tick, each value read on a line of its
 * own in one order (a missing one says "+ Add" in its place), the printed lines it came from, and why a row
 * isn't ticked. One tap on any line opens the whole row as boxes where its lines stood, the page's line pinned
 * over them and the cursor in the box tapped; Enter goes box to box, and Done closes the row and ticks it. One
 * row is open at a time. Save hands the ticked rows to `save`, all or none; a refusal keeps every row as it
 * stands. It knows no medication and no contact: `rules` and `words` say what a row is.
 *
 * One of several checks walked in a row (Jot's "Check 3"): `step` says which in the title ("1 of 3"), `onSkip`
 * gives a Skip beside Cancel, and `keep` takes the rows as they stand when it is left unsaved (Cancel, Skip),
 * to open with again as `kept`; nothing is lost then, so leaving asks nothing.
 */
export function ScanReview<Key extends string>({
  found,
  fields,
  rules,
  words,
  accept,
  pages,
  compact,
  groups,
  one,
  cards,
  rowQuestions,
  step,
  kept,
  held,
  day,
  keep,
  save,
  onSaved,
  onSkip,
  onCancel,
  readAs,
  extra,
  first,
  about,
  saveNone,
  closeOnly = false,
  onRows,
  rowsNow,
  grown,
  standNow,
}: {
  found: readonly ScanRow<Key>[];
  fields: readonly ReviewField<Key>[];
  rules: ReviewRules<Key>;
  words: ReviewWords<Key>;
  /** A typed value as it is kept: cut to its field's limit. */
  accept?: (key: Key, value: string) => string;
  pages?: PagesRead;
  compact?: ReviewCompact<Key>;
  groups?: ReviewGroups<Key>;
  /** The quick check of one record (`ReviewOne`): `found` is that one row. */
  one?: ReviewOne<Key>;
  /** The rows as cards, a photo each (`ReviewCards`): no ticks, and `found` may grow and fill in while it is open. */
  cards?: ReviewCards<Key>;
  /** What a page's rows ask of their values in doubt. */
  rowQuestions?: ReviewRowQuestions<Key>;
  step?: { at: number; of: number };
  /** The rows as an earlier look at this page left them: it opens with these. */
  kept?: readonly ReviewRow<Key>[];
  /** The caller holds this page's rows as another reading left them, and only while this is open: Cancel asks. */
  held?: boolean;
  /** The day the page's rows are saved on, where the page itself names none: said once, and picked there. */
  day?: ReviewDay<Key>;
  /** Left unsaved: the rows as they stand and the page's day as picked, for the caller to hold. */
  keep?: (rows: readonly ReviewRow<Key>[], day?: string) => void;
  /** `left`: the rows in doubt that stay unticked, so what is said after can say they weren't added. */
  /** `all`: every row of the page as it stands, the unticked too, for what a save needs to know of the page. */
  /** `day`: the day picked for the page (`ReviewDay`), where one is asked for. */
  /** `unsaid`: in words, how many rows go without the value nobody said is right (`apart.left`). */
  save: (
    rows: readonly ReviewRow<Key>[],
    left: number,
    all: readonly ReviewRow<Key>[],
    day?: string,
    unsaid?: string,
  ) => Promise<ReviewSaved>;
  onSaved: (count: number) => void;
  /** On to the next check, this one left as it stands. */
  onSkip?: () => void;
  /** `worked`: the rows it leaves were ticked or typed in (told only where `keep` holds them). */
  onCancel: (worked?: boolean) => void;
  /** The other ways to read this page, last in it: this review is left as it stands, and the caller opens that one. */
  readAs?: ReadAsChoice;
  /** The caller's own choice about the page as a whole, under the title (a lab report's "Keep the PDF"). */
  extra?: ReactNode;
  /** Over the rows, scrolling with them: the page's own file and what it belongs to (a paper's). */
  first?: ReactNode;
  /** Under the rows, scrolling with them: what the page as a whole is saved with (a paper's title, day, summary). */
  about?: ReactNode;
  /**
   * With it, Save goes with no row ticked too, and says this then: the page itself is something to save (a
   * paper kept with none of its rows). `save` is given no rows.
   */
  saveNone?: string;
  /** Nothing was read and the page itself can't be saved either: no primary, and Cancel reads Close. */
  closeOnly?: boolean;
  /** Told the rows as they stand after each change. */
  onRows?: (rows: readonly ReviewRow<Key>[]) => void;
  /**
   * What gives the rows as leaving now would hand them over, with all that is typed in a box: for a caller that may
   * read the page again meanwhile.
   */
  rowsNow?: Ref<() => readonly ReviewRow<Key>[]>;
  /**
   * More pages of the file were read since (`ReadOn`): `kept` are the rows as they stood, without those that open as
   * they now read. `worked`: the person had done something to them. `before`: how many rows there were.
   */
  grown?: { worked: boolean; before: number };
  /** As `rowsNow`, with the page's day as picked and which of the rows the person worked on. */
  standNow?: Ref<() => ReviewStand<Key>>;
}) {
  const t = useText(scanText);
  const kit = useText(common);
  /** A card once it is read: its numbers in doubt and those not read are what is asked of it, for good. */
  const cardAsked = (row: ReviewRow<Key>): ReviewRow<Key> => {
    if (!cards || row.asked || cards.state(row) !== "read") return row;
    const questions = cards.questions(row);
    const open = questions
      .map(({ key }) => key)
      .filter((key) => row.unsure.includes(key) || !row.values[key]);
    // A choice among a few is always changed by its question's answers: read clearly, it stands answered.
    const asked = questions.filter(({ key, only }) => only || open.includes(key)).map(({ key }) => key);
    return { ...row, asked, doubted: open, unsure: [...new Set([...row.unsure, ...open])] };
  };
  /** What a list's row would change in the entry the group has, where its kind says (`ReviewWords.update`). */
  const rowUpdate = (row: ReviewRow<Key>, all: readonly ReviewRow<Key>[]) =>
    one || cards ? null : (words.update?.(row, all) ?? null);
  /** What a row's tick does to an entry the group has, where it is no update (`ReviewWords.acts`). */
  const actOf = (row: ReviewRow<Key>, all: readonly ReviewRow<Key>[]) =>
    one || cards ? null : (words.acts?.(row, all) ?? null);
  /** What a row's update says it would change, as shown: the tick is given on exactly this. */
  const updateSaid = (row: ReviewRow<Key>, all: readonly ReviewRow<Key>[]) => {
    const update = rowUpdate(row, all);
    if (!update) return actOf(row, all);
    // Nothing new is the empty text: a row that is no update at all says none (`settleUpdates`).
    if (!update.changes.length) return "";
    return JSON.stringify([
      update.id ?? update.name ?? update.note,
      ...update.changes.map((change) => [change.id ?? change.key, change.text]),
    ]);
  };
  // A row ticked as an update that says something else now, or nothing, and one ticked to be added that has
  // become an update (an edit, or what the group has since an earlier look), loses its tick, whatever changed
  // the rows: weighed as they are drawn, never after.
  /** The values a row's update goes by: what says which entry it is, and what it would write. */
  const writesOf = (update: ReviewRowUpdate<Key>) => [
    ...(update.by ?? []),
    ...update.changes.map((change) => change.key),
  ];
  /** What is asked of the value a tick doesn't stand for (`ReviewRules.apart`), where the kind has one. */
  const apart = rules.apart && rowQuestions?.apart;
  /** An update that would change nothing else: its tick is given on that value, so it has none until it is said right. */
  const onlyApart = (update: ReviewRowUpdate<Key>) =>
    !!apart && update.changes.length > 0 && update.changes.every(({ key }) => key === rules.apart);
  const updateHeld = (row: ReviewRow<Key>, all: readonly ReviewRow<Key>[]) => {
    const update = rowUpdate(row, all);
    return (
      !!update &&
      ((onlyApart(update) && !row.said) || updateHeldBy(row, rules, writesOf(update), update.needs) !== null)
    );
  };
  /** Which entry a row would update: "Add as a new one" is a choice beside that one. */
  const updateBeside = (row: ReviewRow<Key>, all: readonly ReviewRow<Key>[]) => {
    const update = rowUpdate(row, all);
    return update ? (update.id ?? update.name ?? update.note) : null;
  };
  const settle = (now: readonly ReviewRow<Key>[]) => {
    const next = settleUpdates(now, updateSaid, updateHeld, updateBeside);
    if (!words.acts || next === now) return next;
    // One that lost its tick so waits for a look again, and is counted.
    // One that is an update of an entry says so itself.
    return next.map((row, i) =>
      now[i]!.ticked && !now[i]!.as && !row.ticked && !rowUpdate(row, next)
        ? { ...row, doubt: row.doubt ?? ("unsure" as const), checked: false }
        : row,
    );
  };
  /** These rows with their ticks given on what they say now; one ticked as an update, or beside one, keeps its own. */
  const seeing = (now: ReviewRow<Key>[], ids: readonly number[]) =>
    words.acts
      ? now.map((row) =>
          ids.includes(row.id) && !row.as
            ? { ...row, seen: (row.ticked && actOf(row, now)) || undefined }
            : row,
        )
      : now;
  /** Whether a row, as it was read, waits for the page's day. */
  const waitsForDay = ({ reading }: ScanRow<Key>) =>
    !!day?.settles &&
    reading.unsure.includes(day.settles) &&
    !reading.values[day.settles] &&
    (day.isFor?.(reading.values) ?? true) &&
    !groups?.ask?.(reading.values);
  /** It opened with the person's work of an earlier look. */
  const earlier = grown ? grown.worked : !!kept;
  /** The rows kept, with those more pages gave or changed as they now read: the day picked for the page is theirs too. */
  const withGrown = (stood: readonly ReviewRow<Key>[]) => {
    const ids = new Set(stood.map(({ id }) => id));
    const weighed = rowsOver(found, stood, rules, grown?.before);
    if (!day?.settles || !day.value) return weighed;
    const waiting = weighed.filter((row) => !ids.has(row.id) && waitsForDay(found[row.id]!));
    return settleAll(
      weighed,
      new Set(waiting.map(({ id }) => id)),
      day.settles,
      day.value,
      rules,
      grown?.before,
    );
  };
  const [opened] = useState(() => {
    // Cards are handed over in the order they stood (`cardOrder`); a row's id is its place here all the same.
    const rows = kept
      ? weighAgain(cards ? [...kept].sort((a, b) => a.id - b.id) : kept, rules)
      : reviewRows(found, rules);
    if (grown) return settle(withGrown(rows));
    if (cards) return settle(rows.map(cardAsked));
    return settle(
      one?.questions
        ? rows.map((row) => ({
            ...row,
            asked: [
              ...new Set([...(row.asked ?? [...row.unsure, ...(row.matched ?? [])]), ...(one.later ?? [])]),
            ],
          }))
        : rows,
    );
  });
  const [rows, setRows] = useState(opened);
  /** Of a card's answered values, those an earlier look left with something typed: questions, or lines. */
  const leftIn = (row: ReviewRow<Key>, question: boolean) =>
    (Object.keys(row.typed ?? {}) as Key[]).filter(
      (key) => row.typed?.[key] && !row.unsure.includes(key) && !!row.asked?.includes(key) === question,
    );
  /**
   * The order the cards stand in, fixed as the check opens: those read with nothing to ask first, then the rest,
   * each in the photos' order; as an earlier look had them, where there was one.
   */
  const [cardOrder] = useState(() => {
    if (!cards) return [];
    if (kept) return kept.map(({ id }) => id);
    const asks = (row: ReviewRow<Key>) =>
      cards.state(row) !== "read" || !!row.asked?.some((key) => row.unsure.includes(key));
    return [...opened.filter((row) => !asks(row)), ...opened.filter(asks)].map(({ id }) => id);
  });
  /** The cards read as the check opened: those of them with nothing to ask stand over the one that asks. */
  const [cardsFirst] = useState(() =>
    opened.filter((row) => cards?.state(row) === "read").map(({ id }) => id),
  );
  /** The cards as they stand: one that came since the check opened is last. */
  const inCardOrder = (now: readonly ReviewRow<Key>[]) =>
    cardOrder
      .flatMap((id) => now.find((row) => row.id === id) ?? [])
      .concat(now.filter(({ id }) => !cardOrder.includes(id)));
  /** The rows were handed over as the check was left. */
  const handed = useRef(false);
  /** The rows as they are handed to the caller, to open with again. */
  const handOver = (now?: readonly ReviewRow<Key>[]) => {
    handed.current = true;
    keep?.(asLeft(now), picked || undefined);
  };
  /** What the "Other" boxes of a row's open questions hold, an answered one opened again too: nobody's answer yet. */
  const inBoxes = (row: ReviewRow<Key>): ReviewRow<Key>["typed"] => {
    const open = askedOf(row, rules);
    const typed = (reopened === null ? open : [...new Set([...open, reopened])]).flatMap((key) => {
      const text = typedNow.current[`${row.id}-${key}`];
      return text ? [[key, text]] : [];
    });
    return typed.length ? (Object.fromEntries(typed) as typeof row.typed) : undefined;
  };
  const asLeft = (now: readonly ReviewRow<Key>[] = latest.current) =>
    cards
      ? inCardOrder(now).map((row) => {
          const hand = cardHands.current.get(row.id);
          return hand ? { ...row, typed: hand.typed().left } : row;
        })
      : now.map((row) => ({ ...row, typed: inBoxes(row), ...(one && { order: inTurn(row) }) }));
  /** One record's way on to its full form, with the row as it stands. */
  const toFullForm = () => {
    flushSync(close);
    takeTable(true);
    const [row] = latest.current;
    if (!row || out.current) return;
    handOver();
    one?.more?.onPress(row);
  };
  const settled = settle(rows);
  if (settled !== rows) setRows(settled);
  /** As the review opened: the rows that stand as updates (`true`), and those with nothing new (`false`). */
  const [stood] = useState(
    () => new Map(opened.flatMap((row) => [[row.id, rowUpdate(row, opened)?.changes.length]] as const)),
  );
  // Cards fill in while the check is open: a row that came since, or was still being read, takes what `found`
  // holds now, unless the person has typed in it. Weighed as it is drawn, never after.
  // Opened again with the rows an earlier look left (back from one more photo), `found` may hold more than they do.
  const [weighed, setWeighed] = useState(cards && kept ? null : found);
  if (cards && found !== weighed) {
    setWeighed(found);
    const fresh = reviewRows(found, rules).map(cardAsked);
    setRows((now) =>
      fresh.map((row) => {
        const held = now.find((one) => one.id === row.id);
        // Another kind of thing now, by the person's own say: what stood in it was the old one's.
        if (held && held.values[rules.name] !== row.values[rules.name]) return row;
        return held && (held.edited || cards.state(held) === "read") ? held : row;
      }),
    );
  }
  /** Cards whose box holds a value its row refuses: Save waits for them. */
  const [blocked, setBlocked] = useState<readonly string[]>(() =>
    // A number an earlier look left refused in a line's box.
    cards ? opened.flatMap((row) => leftIn(row, false).map((key) => `${row.id}:${key}`)) : [],
  );
  /** A removed card's boxes are gone, refused values and all: they hold Save back no longer. */
  const unblock = useCallback(
    (row: number) => setBlocked((now) => now.filter((mark) => !mark.startsWith(`${row}:`))),
    [],
  );
  /** The one row open as boxes: which box took the cursor, and what its boxes hold that the row doesn't yet. */
  const [open, setOpen] = useState<Open<Key> | null>(null);
  const openNow = useRef(open);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const refusedAt = (id: number) => refused?.at.find(({ row }) => row === id);
  const refusedOf = (id: number) => (refusedAt(id) ? refused?.message : undefined);
  /** The page's aside as the person waved it off, for its Undo. */
  const [waved, setWaved] = useState<Waved | null>(() => (kept ? wavedIn(found, kept) : null));
  /** The page's day as picked: the one it opened with, until another is finished. */
  const [picked, setPicked] = useState(day?.value ?? "");
  /** The day in hand when the offer was tapped: taking the offer back gives it back. */
  const [before, setBefore] = useState("");
  /** How often the offer was tapped or taken back: the field is shown anew each time, never while typed in. */
  const [turns, setTurns] = useState(0);
  const pickDay = (next: string) => {
    setPicked(next);
    const key = day?.settles;
    if (next && key) setRows((now) => settleAll(now, dayRows, key, next, rules, grown?.before));
    // Emptied again, it is said for no row: each waits for it as it did.
    else if (key && picked) setRows((now) => takeBackAll(now, dayRows, key, rules));
  };
  /**
   * The rows the page's day is said for: those in doubt by it as the review opened, with none read. A day the
   * page gave stays the row's, in doubt, for the person's own look: one pick never writes over it.
   */
  const [dayRows] = useState(
    () =>
      new Set(
        // By the page as it was read, never by rows kept from an earlier look: those have the day said then,
        // and a day picked again must reach them too. A row's id is its place on the page.
        // A row whose printed date is asked about (`ReviewGroups.ask`) waits for that answer, not this day.
        found.flatMap((row, id) => (waitsForDay(row) ? [id] : [])),
      ),
  );
  const by = one ? undefined : groups?.by;
  /**
   * A page of rows is checked in three sections, each with its count and none where it is empty: what was read
   * clearly, a line each; what is to check, the page's own questions first; and, closed, the other lines seen,
   * which ask nothing.
   */
  const sectioned = !one && !cards;
  /**
   * The headings in doubt, each with its rows, by the page as it was read and in its order: a date that reads
   * two ways (asked), or one that may be another report's. Fixed as the review opens: an answered heading
   * stays where it is. Rows the group has already are folded away as any, but another day said is theirs too.
   */
  const [dated] = useState(() => {
    const all = new Map<string, Doubted & { ids: number[]; here: number[] }>();
    if (!by || !groups) return [] as Doubted[];
    found.forEach(({ reading }, id) => {
      if (!reading.unsure.includes(by)) return;
      const ask = groups.ask?.(reading.values);
      // With no value and no question, the page's one day is asked over all of them (`day`).
      if (!ask && !reading.values[by]) return;
      const key = ask ? `?${ask.key}` : groups.of(reading.values);
      const group = all.get(key) ?? { key, asked: !!ask, together: ask?.together, ids: [], here: [] };
      // A row the group has already is folded away as any, but never one under a question: what it is here
      // by may be the answer, so it stands with its heading and is weighed again with each answer.
      (!ask && !!words.hereMore && !!opened[id]?.here ? group.here : group.ids).push(id);
      all.set(key, group);
    });
    // Past results alone ask nothing: their day stands on them. Nor do lines only offered: they take the answer.
    return [...all.values()].filter(({ asked, ids }) =>
      asked
        ? ids.some((id) => found[id]?.doubt !== "missed")
        : !!groups.confirm && ids.some((id) => !["past", "missed"].includes(found[id]?.doubt ?? "")),
    );
  });
  /** The days asked about once over the page (`ReviewGroups.confirm`), and those over their own rows. */
  const [confirmed, headings] = [dated.filter(({ asked }) => !asked), dated.filter(({ asked }) => asked)];
  /** The days in doubt another day is being picked for. */
  const [otherDays, setOtherDays] = useState<readonly string[]>([]);
  /** The things to check whose day is being typed: each stays until the person says it is that day. */
  const [typing, setTyping] = useState<readonly string[]>([]);
  const isTyping = (key: string, is: boolean) =>
    setTyping((now) => (is ? [...now.filter((one) => one !== key), key] : now.filter((one) => one !== key)));
  /** What was asked of the page or over rows, answered and opened again where it stands: one at a time. */
  const [again, setAgain] = useState<string | null>(null);
  const under = (group: Doubted) => [...group.ids, ...group.here];
  const groupOf = (id: number) => dated.find((group) => under(group).includes(id));
  /** "Another day" was tapped and no whole day is typed: the rows it is for wait for one, and Add with them. */
  const dayBlank = (now: readonly ReviewRow<Key>[]) =>
    !!by && now.some((row) => row.unsure.includes(by) && otherDays.includes(groupOf(row.id)?.key ?? ""));
  /**
   * The questions answered by another's answer, not by hand: only these, and one nobody answered yet, take a
   * later answer's way. One answered by hand, in this look or an earlier one, is never written over.
   */
  const [followed, setFollowed] = useState<ReadonlySet<string>>(new Set());
  /** The row whose tick was tapped before its heading's question was answered: it says to answer first. */
  const [nudged, setNudged] = useState<number | null>(null);
  /** A row under a heading still asked about: it has no day to be saved on yet. */
  const waits = (row: ReviewRow<Key>) => !!by && !!groupOf(row.id)?.asked && row.unsure.includes(by);
  /** A row whose one doubt is asked once over the rows (the page's day, its heading's): nothing in the row itself is to check. */
  const dayOnly = (row: ReviewRow<Key>) =>
    !!row.byField &&
    row.unsure.length === 1 &&
    (row.unsure[0] === day?.settles || (row.unsure[0] === by && !!groupOf(row.id)));
  /** The rows a value is asked over once (`ReviewRowQuestions.over`), by the page as it was read. */
  const over = one || cards ? undefined : rowQuestions?.over;
  const [overs] = useState(() => {
    const all = new Map<string, { key: string; asked: StripAsk; ids: number[] }>();
    // By the rows as found: those kept from an earlier look have the answer given then.
    found.forEach(({ reading, source }, id) => {
      const said =
        over && reading.unsure.includes(over.key) ? over.of({ values: reading.values, source }) : null;
      if (!said) return;
      const group = all.get(said.group) ?? { key: said.group, asked: said.asked, ids: [] };
      group.ids.push(id);
      all.set(said.group, group);
    });
    return [...all.values()];
  });
  /** The group a row is asked with: not once a name was typed in it, nor where only earlier results are left. */
  const inOver = (row: ReviewRow<Key>) =>
    !!over?.of(row) &&
    row.doubt !== "past" &&
    !isMissed(row) &&
    overs.some(({ ids }) => ids.includes(row.id));
  const overOf = (row: ReviewRow<Key>) =>
    over?.of(row)
      ? overs.find(
          ({ ids }) => ids.includes(row.id) && rows.some((one) => ids.includes(one.id) && inOver(one)),
        )
      : undefined;
  /** Those whose rows ask one by one ("Other"), and the one answered that a tap asks again. */
  const [apiece, setApiece] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        // Kept from an earlier look with more than one answer, or one for some alone, they were asked one by one.
        overs
          .filter(({ ids }) => {
            const own = rows.filter((row) => ids.includes(row.id) && !!over?.of(row));
            return new Set(own.map((row) => row.values[over!.key] ?? "")).size > 1;
          })
          .map(({ key }) => key),
      ),
  );
  /** A row that asks nothing by itself (an earlier result) whose tick was tapped: it says first whose it is. */
  const [wanted, setWanted] = useState<number | null>(null);
  /** A row that waits for the answer given over it: it asks nothing itself before. */
  const waitsOver = (row: ReviewRow<Key>) => {
    const group = overOf(row);
    return !!over && !!group && !apiece.has(group.key) && row.unsure.includes(over.key);
  };
  const overAsks = (group: { ids: readonly number[] }) =>
    rows.some((row) => group.ids.includes(row.id) && waitsOver(row) && !row.left);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const out = useRef(false);
  const titleId = useId();
  // One record is chosen by being there: its button adds it, once it has its name.
  /** A card still read that Save leaves behind (`cards.behind`): it is not saved, and holds nothing up. */
  const behind = (row: ReviewRow<Key>) => !!cards?.behind && cards.state(row) === "reading";
  const chosenOf = (now: readonly ReviewRow<Key>[]) =>
    cards ? now.filter(cardStands) : one ? now.filter((row) => canTick(row, rules)) : tickedRows(now);
  /** Cards wait to be saved while one is still read, or a box holds a value its row refuses. */
  const cardsWaitIn = (now: readonly ReviewRow<Key>[]) =>
    !!cards &&
    (blocked.length > 0 ||
      now.some((row) => !cards.gone(row) && !behind(row) && cards.state(row) === "reading"));
  /** What the cards still ask: each open question with its row. */
  const cardAsks = (now: readonly ReviewRow<Key>[]) =>
    cards
      ? now
          .filter((row) => !cards.gone(row) && cards.state(row) === "read")
          .flatMap((row) =>
            cards
              .questions(row)
              .filter(({ key }) => row.asked?.includes(key) && row.unsure.includes(key))
              .map(({ key, needed }) => ({ row: row.id, key, needed: !!needed })),
          )
      : [];
  /** A card with a question nobody answered, or with no kind yet: one to check. */
  const cardOpen = (row: ReviewRow<Key>) =>
    !!cards && !cards.gone(row) && (cards.state(row) === "ask" || cardAsks([row]).length > 0);
  /** A card that is saved as it stands: nothing it needs is open. */
  const cardStands = (row: ReviewRow<Key>) =>
    !!cards &&
    !cards.gone(row) &&
    cards.state(row) === "read" &&
    cards.ready(row.values) &&
    !cardAsks([row]).some(({ needed }) => needed);
  /** Cards save what is sure: a number nobody answered that can go unsaid is left out. */
  const withoutOpen = (chosen: readonly ReviewRow<Key>[]) => {
    const open = cardAsks(chosen);
    return chosen.map((row) => {
      const out = open.filter((one) => one.row === row.id).map(({ key }) => key);
      return out.length
        ? {
            ...row,
            values: Object.fromEntries(
              Object.entries(row.values).filter(([key]) => !out.includes(key as Key)),
            ) as typeof row.values,
          }
        : row;
    });
  };
  const chosen = chosenOf(rows);
  const dayKeys = [by, day?.settles].filter((key) => key !== undefined);
  /** A row whose day is still asked of the page, and once it is said is the row's. */
  const dayOpen = (row: ReviewRow<Key>) =>
    sectioned &&
    dayKeys.some((key) => row.unsure.includes(key)) &&
    ((!picked && dayRows.has(row.id)) || confirmed.some((group) => under(group).includes(row.id)));
  /** One with nothing else against it: it shows its tick, which the day's answer gives it. */
  const ticksWithDay = (row: ReviewRow<Key>) =>
    dayOpen(row) && !row.ticked && !row.unticked && dayKeys.some((key) => clearBut(row, key, rules));
  /** The rows to add that wait for the day: none is saved, nor any beside them, before it is said. */
  const forDay = (now: readonly ReviewRow<Key>[]) =>
    now.filter((row) => ticksWithDay(row) || (row.ticked && dayOpen(row)));
  /** The day is said in its question alone: no look at a row settles it. */
  const rulesOf = (id: number): ReviewRules<Key> =>
    confirmed.some((group) => under(group).includes(id))
      ? { ...rules, holds: (key, values) => key === by || !!rules.holds?.(key, values) }
      : rules;
  /** Add waits for the page's day: a ticked row needs it, or nothing is ticked before it is picked. */
  const dayHolds =
    !!day && !picked && (!chosen.length || chosen.some(({ id }) => !day.settles || dayRows.has(id)));
  // The list's one question (a try): its answer is read off the rows, but for "one by one", which changes none.
  const ask = one ? null : askOf(found);
  const seen = one ? null : seenChange(found);
  const [oneByOne, setOneByOne] = useState(false);
  const askAnswer = !ask ? null : oneByOne ? "one" : askedNo(rows, ask) ? "no" : null;
  /** A row that asks nothing of itself: its heading asks for it, once. */
  const headed = (row: ReviewRow<Key>) =>
    !!by &&
    !!groupOf(row.id) &&
    row.unsure.includes(by) &&
    row.unsure.every((key) => key === by || (key === over?.key && waitsOver(row)));
  /** A row its page holds unticked (a list that speaks of state): a look each, till ticked or unticked by hand. */
  const heldByPage = (row: ReviewRow<Key>) =>
    row.doubt === "page" && !row.ticked && !row.unticked && !row.here && !row.twice;
  // What still needs a look, a thing each: a row with a doubt of its own, a heading in doubt once for all the
  // rows that only wait for it, and the list's one question while nobody answered it; of one record, each
  // value with a "?".
  /** One that would change what the group has: a look, till the person ticked it, or unticked it. */
  const looksUpdate = (row: ReviewRow<Key>) => !!stood.get(row.id) && !row.ticked && !row.unticked;
  /** A row that needs a look of its own; one whose only doubt is its day waits for the day. */
  const looks = (row: ReviewRow<Key>) =>
    (asksLook(row, rules) && !headed(row) && !dayOnly(row) && !waitsOver(row) && !isMissed(row)) ||
    // The person said they'd go one by one: each row its page holds is a look then.
    (askAnswer === "one" && heldByPage(row)) ||
    looksUpdate(row);
  /** A date that reads two ways, or a day asked over the page, while a row still waits for it. */
  const headAsks = (group: Doubted) =>
    dayBlank(rows.filter(({ id }) => under(group).includes(id))) ||
    rows.some(
      (row) =>
        under(group).includes(row.id) &&
        (!isMissed(row) || row.ticked) &&
        !!by &&
        row.unsure.includes(by) &&
        !row.left &&
        (group.asked || row.ticked || asksLook(row, rules)),
    );
  /** The one question asked over the list, before its rows are asked about one by one. */
  const listAsks = !!ask?.ids.length && !askAnswer;
  /** Those the group has that stand in sight all the same (`ReviewRowQuestions.seen`). */
  const [inSight] = useState(
    () =>
      new Set(sectioned ? opened.filter((row) => rowQuestions?.seen?.(row, opened)).map(({ id }) => id) : []),
  );
  /** One the group had under a day since said wrong, and has no more: it stands under that day's question. */
  const cameBack = (row: ReviewRow<Key>) => !row.here && !!groupOf(row.id)?.here.includes(row.id);
  /** Those with nothing to do and something to see (`ReviewRowUpdate.badge`): in sight, asking nothing. */
  const [stays] = useState(
    () => new Set(opened.filter((row) => !!rowUpdate(row, opened)?.badge).map(({ id }) => id)),
  );
  // What the group had as the review opened stays folded: a row doesn't jump as it is typed in.
  // Where the kind says what a row would change, only one with nothing new folds.
  const folds = (row: ReviewRow<Key>) =>
    !!words.hereMore &&
    !!opened[row.id]?.here &&
    !opened[row.id]?.again &&
    (!groupOf(row.id) || (!!groupOf(row.id)?.here.includes(row.id) && !cameBack(row))) &&
    !inSight.has(row.id) &&
    !stays.has(row.id) &&
    (!words.update || stood.get(row.id) === 0);
  /** The rows that opened as updates of what the group has: a part of their own, under those that ask. */
  const updating = one || cards ? [] : rows.filter((row) => !!stood.get(row.id));
  const folded = one || cards ? [] : rows.filter(folds);
  // A line that gave no row, offered as one: among the other lines, never ticked for the person.
  const missed = one || cards ? [] : rows.filter((row) => isMissed(row) && !folds(row));
  const allHere = rows.length > 0 && folded.length === rows.length;
  /** The value a row the page calls stopped wants before it can say what it stops (`ReviewWords.needs`): asked first. */
  const wants = (row: ReviewRow<Key>) =>
    row.doubt === "stopped" && !row.twice ? words.needs?.(row, rows) : null;
  /** What a row still asks, in order: its values in doubt, then the row as a whole. */
  const rowAsks = (
    row: ReviewRow<Key>,
    ever = false,
  ): readonly (StripAsk & { key: string; opens?: true })[] => {
    if (!rowQuestions || one || cards || row.ticked || row.left || isMissed(row)) return [];
    // What is asked over it comes first. `ever`: what it may ask in the end.
    if (waitsOver(row) && !ever) return [];
    // One that stands as an update asks its values in doubt under its lines; its tick is still the person's.
    if (row.here && stood.get(row.id) && row.as !== "new")
      return rowQuestions.of({ ...row, unsure: doubtsOf(row, rules) });
    const wanted = wants(row);
    if (wanted) return rowQuestions.of({ ...row, unsure: [wanted] });
    if (!row.again && (row.here || row.twice || row.doubt === "past" || row.doubt === "stopped")) return [];
    // The page's day is asked once, over the rows that wait for it.
    const unsure = doubtsOf(row, rules).filter((key) => key !== by && key !== day?.settles);
    const doubts = askedOf(row, rules, unsure);
    const asks = rowQuestions.of({ ...row, unsure: doubts });
    const whole =
      (rowQuestions.whole?.(row, rows) ?? true) &&
      (row.again ||
        (row.doubt === "unsure" && !(row.byField && row.unsure.length)) ||
        doubts.some((key) => !asks.some((asked) => asked.key === key)));
    return whole
      ? [
          ...asks,
          {
            key: WHOLE,
            ask: t("review.addThis"),
            label: words.summary(row.values),
            printed: printedFor(row.source, row.values[rules.name]),
            only: true,
            answers: [
              { value: "yes", label: t("review.addYes") },
              { value: "fix", label: t("review.fix") },
            ],
          },
        ]
      : asks;
  };
  /** The rows that ask, as the review opened. */
  const [checks] = useState(() =>
    opened
      // One left out at an earlier look stands there too: its tick asks again.
      .filter(
        (row) =>
          !folds(row) &&
          !stood.get(row.id) &&
          (inOver(row)
            ? !isMissed(row) && row.doubt !== "past"
            : rowAsks({ ...row, left: undefined }).length > 0),
      )
      .map((row) => row.id),
  );
  const strips = useRowStrips(one ? one.table?.pictures : rowQuestions?.pictures, () => [
    ...(one?.table?.printed ?? []).map(({ key, printed, photo, apart: alone }) => ({
      name: `table-${key}`,
      printed,
      photo,
      ...(!alone && { inTable: true as const }),
    })),
    ...overs.flatMap(({ key, asked: { printed }, ids }) =>
      printed ? [{ name: `over-${key}`, printed, photo: opened[ids[0]!]?.photo }] : [],
    ),
    ...opened
      .filter((row) => !folds(row))
      .flatMap((row) =>
        [
          ...(checks.includes(row.id) || stood.get(row.id) ? rowAsks({ ...row, left: undefined }, true) : []),
          ...(apart && apartOpen(row, rules) && !isMissed(row)
            ? [{ key: rules.apart!, printed: apart.printed(row) }]
            : []),
          ...(isMissed(row) ? [] : [{ key: SHOWN, printed: rowQuestions?.shows?.(row, opened)?.printed }]),
        ].flatMap(({ key, printed }) =>
          printed ? [{ name: `${row.id}-${key}`, printed, photo: row.photo }] : [],
        ),
      ),
  ]);
  /** A row whose value its tick doesn't stand for is asked about, now that the row shows as a line. */
  const asksApart = (row: ReviewRow<Key>) => {
    if (!apart || !apartOpen(row, rules) || row.left || folds(row)) return false;
    if ((isMissed(row) && !row.ticked) || (checks.includes(row.id) && rowAsks(row).length > 0)) return false;
    if (apart.asks) return apart.asks(row, rows);
    // One whose tick does something else to an entry writes no value of its own.
    if (actOf(row, rows) !== null) return false;
    // As an update it is asked only where it would change something.
    const update = row.as === "new" ? null : rowUpdate(row, rows);
    return !update || update.changes.some(({ key }) => key === rules.apart);
  };
  /** Asked of this row alone, never with the others: it is marked, or the row or its page is in doubt. */
  const apartMarked = (row: ReviewRow<Key>) =>
    (!!rules.apart && row.unsure.includes(rules.apart)) ||
    row.doubt === "unsure" ||
    row.doubt === "page" ||
    !!row.under;
  /** The page's one day still to pick, where rows wait for it: the first thing to check. */
  const dayAsks = sectioned && !!day && !picked && rows.some(({ id, left }) => dayRows.has(id) && !left);
  // Which section a row opens in is fixed: one to check moves to "Checked" once answered, no other row moves.
  const [order] = useState(() => {
    // One record stands alone, under no heading.
    // Nor do the rows under a heading in doubt: they stand with it.
    // Rows that only wait for a day asked over the page stand as they will once it is said: with those read clearly.
    const said = confirmed.reduce<readonly ReviewRow<Key>[]>(
      (now, { key, ids }) =>
        by
          ? settleAll(
              now,
              new Set(ids.filter((id) => opened[id]?.unsure.includes(by))),
              by,
              key,
              rules,
              grown?.before,
            )
          : now,
      opened,
    );
    // So do those that wait for the page's one day, whatever day it will be.
    const placed = day?.settles
      ? settleAll(said, dayRows, day.settles, picked || "?", rules, grown?.before)
      : said;
    const shown =
      one || cards
        ? []
        : placed.filter(
            (row) =>
              !folds(row) &&
              !stays.has(row.id) &&
              !groupOf(row.id)?.asked &&
              !groupOf(row.id)?.here.includes(row.id) &&
              !isMissed(row) &&
              !stood.get(row.id) &&
              !checks.includes(row.id),
          );
    const looking = lookOrder(shown, rules);
    // Under "read clearly" stands all that was: a row ticked off at an earlier look too, and one that is the person's
    // to take.
    const sureOf = new Set(
      shown.filter((row) => row.ticked || row.doubt === "choice" || clear(row, rules)).map(({ id }) => id),
    );
    const rest = (ids: readonly number[]) => ids.filter((id) => !sureOf.has(id));
    return {
      ticked: shown.filter(({ id }) => sureOf.has(id)).map(({ id }) => id),
      plain: rest(looking.plain),
      doubted: rest(looking.doubted),
    };
  });
  const byId = (ids: readonly number[]) => ids.flatMap((id) => rows.find((row) => row.id === id) ?? []);
  /** What still wants the person's look as the check opened, with no question of its own to ask for it. */
  const [toTick] = useState(() =>
    opened
      .filter(
        (row) =>
          (order.doubted.includes(row.id) && (looks(row) || inSight.has(row.id))) ||
          // What its page holds waits for what is asked of the page.
          (order.plain.includes(row.id) && heldByPage(row)),
      )
      .map(({ id }) => id),
  );
  /** So is one with a card of its own: the one tap is for rows in sight, never for what no card has shown yet. */
  const asksAlone = (row: ReviewRow<Key>) =>
    apartMarked(row) || !!stood.get(row.id) || checks.includes(row.id) || toTick.includes(row.id);
  const sharing = rows.filter((row) => asksApart(row) && !asksAlone(row));
  /** One tap says it of them all, or each row is asked: fixed as the review opens. */
  const [sharesApart] = useState(sharing.length >= SAY_ALL_FROM);
  /** A row to be added whose question is its own to answer: a look. */
  const looksApart = (row: ReviewRow<Key>) =>
    row.ticked && asksApart(row) && (!sharesApart || asksAlone(row));
  /** The rows the one tap for all said it of, each with the value it was said of: one typed since is the person's own. */
  const [saidAll, setSaidAll] = useState<readonly { id: number; value?: string }[]>([]);
  const saidThere = (all: readonly ReviewRow<Key>[]) =>
    all.filter(
      (row) =>
        row.said && saidAll.some(({ id, value }) => id === row.id && value === row.values[rules.apart!]),
    );
  const allSaid = !sharing.length && saidThere(rows).length > 0;
  /** Read clearly but for the value its tick doesn't stand for, asked of it alone: a row to check. */
  const [apartAlone] = useState(() =>
    order.ticked.filter((id) => rows.some((r) => r.id === id && looksApart(r))),
  );
  const [sure, plain, doubted] = [
    byId(order.ticked.filter((id) => !apartAlone.includes(id))),
    byId(order.plain),
    byId(order.doubted),
  ];
  const keys = groups
    ? [...new Set(rows.filter((row) => !folds(row) && !isMissed(row)).map((row) => groups.of(row.values)))]
    : [];
  // Headings stand where the review opened with more than one: rows that take a heading's value later (the
  // page's day, picked) count under it, and nothing jumps.
  const whole = (!one && !cards && groups?.whole) || null;
  const [split] = useState(() => !!whole || keys.length > 1);
  // What opens ticked stands as it will be saved: under its headings, the greatest key first.
  const sections =
    groups && split
      ? keys
          .sort()
          .reverse()
          .map((key) => ({ key, rows: sure.filter((row) => groups.of(row.values) === key) }))
          .filter((section) => section.rows.length > 0)
      : [{ key: "", rows: sure }];
  const checking = byId(checks);
  const loose = byId(toTick);
  /** The third section: what asks nothing and is not the app's to tick, then the lines that gave no result. */
  const others = [...[...plain, ...doubted].filter((row) => !loose.includes(row)), ...missed];
  /** The headings of a section's rows, where a page's headings are kinds of thing: each kind is looked for under its own. */
  const kindsOf = (rows: readonly ReviewRow<Key>[]) =>
    whole && groups
      ? [...new Set(rows.map((row) => groups.of(row.values)))]
          .sort()
          .reverse()
          .map((key) => ({ key, rows: rows.filter((row) => groups.of(row.values) === key) }))
      : [];
  /** The lines over a list, word for word, and what the person said of them. */
  const linesOver = {
    state: seen ? [] : heldLines(found, "state"),
    unread: seen ? [] : heldLines(found, "unread"),
    aside: waved?.lines ?? asideLines(found, rows),
    order: heldForOrder(found),
  };
  const hasLines =
    !!seen ||
    (!!ask?.lines.length && !ask.ids.length) ||
    linesOver.order ||
    linesOver.state.length + linesOver.unread.length + linesOver.aside.length > 0;
  /** A row its page holds, once nothing is asked over the list: a look of its own. */
  const heldAlone = (row: ReviewRow<Key>) => heldByPage(row) && !listAsks;
  /** A row to say yes or no to as a whole: one that would change what the group has, or that only wants its tick. */
  const wantsYes = (row: ReviewRow<Key>) =>
    !row.left &&
    (looks(row) ||
      heldAlone(row) ||
      // An answer of its own can make it a change of what the group has: that is said yes to as well.
      ((inSight.has(row.id) || !!words.acting?.(row, rows)) && !row.ticked && !row.unticked));
  /** What a row asks now or will in the end, but for what is asked over it. */
  const asksInAll = (row: ReviewRow<Key>) =>
    rowAsks(row, true).filter(({ key }) => !(key === over?.key && waitsOver(row)));
  const rowNeeds = (row: ReviewRow<Key>) => asksInAll(row).length > 0 || looksApart(row) || wantsYes(row);
  const ownOf = (group: Doubted) => byId(group.ids).filter((row) => !isMissed(row));
  /** All there is to check, in the order it is asked, fixed as the review opens: the page's own questions first. */
  const [rowThings] = useState((): readonly Thing[] => {
    if (!sectioned) return [];
    const inGroup = (ids: readonly number[]) => checking.filter((row) => ids.includes(row.id) && inOver(row));
    const alone = checking.filter((row) => !inOver(row));
    const kinds = kindsOf([...checking, ...loose]).flatMap((kind) => kind.rows);
    const rowsOf = whole
      ? [...kinds, ...byId(apartAlone), ...updating]
      : [...alone, ...byId(apartAlone), ...updating, ...loose];
    return [
      ...(day ? [{ key: "day", kind: "day" as const }] : []),
      ...confirmed.map((group) => ({ key: `confirm-${group.key}`, kind: "confirm" as const, group })),
      ...headings
        .filter((group) => ownOf(group).length > 0)
        .map((group) => ({ key: `head-${group.key}`, kind: "head" as const, group })),
      ...(ask?.ids.length ? [{ key: "list", kind: "list" as const }] : []),
      ...overs.flatMap((group): Thing[] => {
        const own = inGroup(group.ids);
        return own.length
          ? [
              { key: `over-${group.key}`, kind: "over", group },
              ...(whole ? [] : own.map(({ id }) => rowThing(id))),
            ]
          : [];
      }),
      ...rowsOf.map(({ id }) => rowThing(id)),
    ];
  });
  /** The cards are all things, for each may have a question once it is read. */
  const things: readonly Thing[] = cards
    ? inCardOrder(rows)
        .filter((row) => !cards.gone(row))
        .map(({ id }) => ({ key: `photo-${id}`, kind: "card", id }))
    : rowThings;
  /** The card that is up (`current`). */
  const [cardUp, setCardUp] = useState<string>();
  /** The card with a line's box in use. */
  const [typedIn, setTypedIn] = useState<number | null>(null);
  /** The cards where an answer opened again holds something typed and not taken. */
  const [drafted, setDrafted] = useState<readonly number[]>(() =>
    cards ? opened.filter((row) => leftIn(row, true).length).map(({ id }) => id) : [],
  );
  const onDraft = useCallback(
    (row: number, is: boolean) =>
      setDrafted((now) =>
        now.includes(row) === is ? now : is ? [...now, row] : now.filter((one) => one !== row),
      ),
    [],
  );
  /**
   * A card stays, its last question answered, while anything typed in it is not the row's yet: a number a line
   * refuses, one being typed (on the way from 350 to 75 stands a 35 it would take), another try at an answer.
   */
  const boxHeld = (row: ReviewRow<Key>) =>
    typedIn === row.id || drafted.includes(row.id) || blocked.some((mark) => mark.startsWith(`${row.id}:`));
  const thingAsks = (thing: Thing) => {
    if (typing.includes(thing.key)) return true;
    if (thing.kind === "day") return dayAsks;
    if (thing.kind === "list") return listAsks;
    if (thing.kind === "over") return overAsks(thing.group);
    if (thing.kind === "confirm" || thing.kind === "head") return headAsks(thing.group);
    const row = rows.find(({ id }) => id === thing.id);
    return (
      !!row &&
      (thing.kind === "card" ? cardOpen(row) || (thing.key === cardUp && boxHeld(row)) : rowNeeds(row))
    );
  };
  const asking = things.filter(thingAsks).map(({ key }) => key);
  const [asked, setAsked] = useState(asking);
  /** What the person has answered, the newest first: it stands under the card, and stays there when asked again. */
  const [answered, setAnswered] = useState<readonly string[]>(() =>
    // As an earlier look left them. A row that only waited for what is asked over it stands with that answer.
    things
      .filter((thing) => {
        if (asking.includes(thing.key)) return false;
        if (thing.kind === "day") return !!picked;
        // A card read clearly was never asked about.
        if (thing.kind === "card")
          return rows.some(({ id, edited, asked }) => id === thing.id && edited && !!asked?.length);
        const row = thing.kind === "row" && rows.find(({ id }) => id === thing.id);
        return !row || !(overOf(row) || (listAsks && ask?.ids.includes(row.id)));
      })
      .map(({ key }) => key),
  );
  /** A row that only stopped asking because what is asked over it asks again: no answer of its own, it waits. */
  const paused = (key: string) =>
    rows.some(
      (row) =>
        // A card taken out, or read anew as another kind of thing, is no answer either.
        (key === `photo-${row.id}` && (!!cards?.gone(row) || cards?.state(row) === "reading")) ||
        (key === `row-${row.id}` &&
          !row.ticked &&
          !row.left &&
          !row.unticked &&
          ((listAsks && !!ask?.ids.includes(row.id)) || waitsOver(row))),
    );
  const closed = asked.filter((key) => !asking.includes(key) && !answered.includes(key) && !paused(key));
  // Never on rows still to be weighed (`settled`, above): a tick about to be taken back is no answer.
  if (settled === rows) {
    if (closed.length) setAnswered([...closed.reverse(), ...answered]);
    if (asked.join("\n") !== asking.join("\n")) setAsked(asking);
  }
  /** What stands under "Checked": a card taken out has no line there. */
  const checkedThings = answered.flatMap((key) => things.find((one) => one.key === key) ?? []);
  // A photo read while another's card is up asks after it, whatever its place: no card gives way under a tap.
  const unmet = things.filter(({ key }) => asking.includes(key) && !answered.includes(key));
  /** The one thing to check that shows. */
  const current = unmet.find(({ key }) => key === cardUp) ?? unmet[0];
  if (cards && current?.key !== cardUp) setCardUp(current?.key);
  const isAnswered = (id: number) => answered.includes(`row-${id}`);
  /** What was answered and asks again, the last to do so first. */
  const [anewLast, setAnew] = useState<readonly string[]>([]);
  const askedAnew = cards ? [] : answered.filter((key) => asking.includes(key));
  const anew = [
    ...askedAnew.filter((key) => !anewLast.includes(key)),
    ...anewLast.filter((key) => askedAnew.includes(key)),
  ];
  if (anew.join("\n") !== anewLast.join("\n")) setAnew(anew);
  /** Those of it the foot's count went away from: they wait while the card shows. */
  const [putBy, setPutBy] = useState<readonly string[]>([]);
  if (putBy.some((key) => !anew.includes(key))) setPutBy(putBy.filter((key) => anew.includes(key)));
  const queued = (id: number) => things.some((thing) => thing.kind === "row" && thing.id === id);
  /**
   * A row whose card nobody has answered, though it is ticked: as it was read, or by an answer over the page or the
   * list. Save leaves it out as any other card's. A tick the person gave, an answer to this row or a value typed in it stands,
   * whatever its card asks next.
   */
  const unsaid = (row: ReviewRow<Key>) =>
    row.ticked && !row.own && !row.edited && queued(row.id) && !isAnswered(row.id) && rowNeeds(row);
  /** The rows as Save takes them: what is said of a row by another's tick, and what is saved, go by these. */
  const asSaved = (now: readonly ReviewRow<Key>[]) =>
    now.some(unsaid) ? now.map((row) => (unsaid(row) ? { ...row, ticked: false } : row)) : now;
  const standing = asSaved(rows);
  const takenOf = (now: readonly ReviewRow<Key>[]) => chosenOf(now).filter((row) => !unsaid(row));
  const taken = takenOf(rows);
  const unsettled = (all: readonly ReviewRow<Key>[]) => {
    const saved = new Set(takenOf(all).map(({ id }) => id));
    return all.filter(
      (row) =>
        !saved.has(row.id) &&
        !row.left &&
        !isMissed(row) &&
        !ticksWithDay(row) &&
        (asksLook(row, rules) || heldByPage(row) || waitsOver(row) || (queued(row.id) && rowNeeds(row))),
    ).length;
  };
  /**
   * Rows an answer over them all was taken back for: each waits for its card again, none asks under "Checked". One the
   * person ticked, unticked or left out by hand is answered all the same, and stays there.
   */
  const askAnew = (ids: readonly number[]) => {
    const said = new Set(
      latest.current
        .filter((row) => row.left || row.unticked || (row.ticked && row.own))
        .map(({ id }) => `row-${id}`),
    );
    setAnswered((now) => now.filter((key) => said.has(key) || !ids.some((id) => key === `row-${id}`)));
  };
  /** The page's day where nothing waits for it as the review opens: it stands over what is to check. */
  const dayStands = !!day && !answered.includes("day") && !asking.includes("day");
  const needLook = one
    ? valuesToLook(rows[0], fields)
    : cards
      ? asking.length
      : asking.length + rows.filter((row) => !queued(row.id) && (looks(row) || looksApart(row))).length;
  /** Open from the start where the page has nothing else. */
  const [othersOpen] = useState(() => !sure.length && !things.length && !(hasLines && !whole));
  const othersIn = useRef<HTMLDetailsElement>(null);
  /**
   * An answer to a heading's question: its rows take the value, and so does every other question of the page
   * nobody answered by hand, read the same way (the order one date is written in is the report's).
   */
  const answer = (group: Doubted, pick: ReviewQuestion["picks"][number]) => {
    if (!by || !groups?.ask || out.current) return;
    if (!rowClosed()) return;
    setNudged(null);
    const follows = (other: Doubted) =>
      other !== group &&
      other.asked &&
      group.together !== undefined &&
      other.together === group.together &&
      (followed.has(other.key) ||
        latest.current.some((row) => other.ids.includes(row.id) && row.unsure.includes(by)));
    const led = dated.filter(follows);
    const next = new Set(followed);
    next.delete(group.key);
    for (const other of led) next.add(other.key);
    setFollowed(next);
    setRows((now) =>
      [group, ...led].reduce<ReviewRow<Key>[]>((rows, other) => {
        const first = rows.find((row) => row.id === other.ids[0]);
        const value =
          other === group
            ? pick.value
            : first && groups.ask?.(first.values)?.picks.find(({ way }) => way === pick.way)?.value;
        return value ? settleAll(rows, new Set(other.ids), by, value, rules, grown?.before) : rows;
      }, now),
    );
  };
  /** The day asked about over the page, said right or another for all its rows. */
  const sayDay = (group: Doubted, value: string) => {
    if (!by) return;
    // Never in the way of a day being typed: a row that can't close stays as it is.
    if (!stuckIn()) flushSync(close);
    setRows((now) => settleAll(now, new Set(under(group)), by, value, rules, grown?.before));
  };
  /** The day said for its rows is turned down or erased: they wait for one as they opened, and none is saved before. */
  const unsayDay = (group: Doubted) => {
    if (!by) return;
    // Never in the way of a day being typed: a row that can't close stays as it is.
    if (!stuckIn()) flushSync(close);
    setRows((now) => takeBackAll(now, new Set(under(group)), by, rules, group.key));
  };
  /** What is asked over rows, answered for them all; or each is to ask its own, which takes an answer back. */
  const answerOver = (group: { key: string; ids: readonly number[] }, value: string) => {
    if (!over || out.current) return;
    if (!rowClosed()) return;
    setAgain(null);
    const each = value === OPENS;
    setApiece(
      (now) => new Set([...[...now].filter((key) => key !== group.key), ...(each ? [group.key] : [])]),
    );
    // A row whose own words settled it since is no part of it any more.
    const ids = new Set(
      latest.current.filter((row) => group.ids.includes(row.id) && !!over.of(row)).map(({ id }) => id),
    );
    setRows((now) =>
      each
        ? // None stays ticked under a name taken back, one the person ticked neither.
          takeBackAll(now, ids, over.key, rules).map((row) =>
            ids.has(row.id) ? { ...row, ticked: false } : row,
          )
        : settleAll(now, ids, over.key, value, rules, grown?.before),
    );
  };
  /** Of the rows to add, those that go without the value nobody said is right: one the group has keeps its own. */
  const apartLeft = (chosen: readonly ReviewRow<Key>[]) =>
    chosen.filter(
      (row) => asksApart(row) && (row.as === "new" || !rowUpdate(row, rows)) && actOf(row, rows) === null,
    );
  /** A row away from its heading says which it is under. */
  const tagOf = (row: ReviewRow<Key>) =>
    groups && keys.length > 1 ? groups.title(groups.of(row.values)) : null;
  /** A line only offered says its day where that isn't every row's: a tick saves it on that one. */
  const missedTag = (row: ReviewRow<Key>) => {
    if (!groups || !by || !row.values[by]) return null;
    const key = groups.of(row.values);
    return keys.length > 1 || !keys.includes(key) ? groups.title(key) : null;
  };
  const latest = useRef(rows);
  useLayoutEffect(() => {
    latest.current = rows;
  }, [rows]);
  const tellRows = useEffectEvent((now: readonly ReviewRow<Key>[]) => onRows?.(now));
  useEffect(() => tellRows(rows), [rows]);
  /** The rows with an open row's boxes kept: each value that changed, as an edit. */
  const withBoxes = (now: readonly ReviewRow<Key>[], held: Open<Key>) => {
    const row = now.find((one) => one.id === held.id);
    return fields.reduce<readonly ReviewRow<Key>[]>((next, { key, waits }) => {
      const late = held.late?.[key];
      // Left with them still there, the value it had before stands.
      if (waits?.(held.draft[key] ?? "")) return next;
      const box = held.draft[key] ?? (late && row?.values[key]);
      const typed = (box !== undefined && late?.(box)) || box;
      return typed === undefined || !row || typed.trim() === (row.values[key] ?? "")
        ? next
        : editRow(next, held.id, key, typed, rules, accept);
    }, now) as ReviewRow<Key>[];
  };
  /**
   * One record that would update one the group has: what the foot and the fields' end offer, by the values as
   * they stand, a box still open counted.
   */
  const updateOf = (now: readonly ReviewRow<Key>[]) => (now[0] && one?.update?.(now[0])) || null;
  const update = updateOf(open ? withBoxes(rows, open) : rows);
  /** One record's questions as its values stand, and those nobody answered yet. */
  const asksOf = (row: ReviewRow<Key> | undefined) =>
    row ? (one?.questions?.(row) ?? []).filter(({ key }) => row.asked?.includes(key)) : [];
  const openAsks = (row: ReviewRow<Key> | undefined) =>
    asksOf(row).filter(({ key }) => row?.unsure.includes(key));
  const asNew = (row: ReviewRow<Key> | undefined) => row && { ...row, as: "new" as const };
  const neededAsk = (row: ReviewRow<Key> | undefined) => openAsks(row).find(({ needed }) => needed)?.key;
  const toCheck = cards ? asking.length : openAsks(rows[0]).length;
  // The count is of what the primary button writes: an update's own values in doubt, and none where it only closes.
  // Where its values are asked about, it is of the questions.
  const toLook = one?.questions
    ? toCheck
    : update
      ? new Set(
          [rules.name, ...(update.by ?? []), ...update.changes.map(({ key }) => key)].filter((key) =>
            rows[0]?.unsure.includes(key),
          ),
        ).size
      : needLook;
  const questions = asksOf(rows[0]);
  const askKeys = questions.map(({ key }) => key);
  /** The values to check, as the check opened: one the app found by itself stands answered among the lines instead. */
  const [doubtedValues] = useState(() =>
    asksOf(asNew(opened[0]))
      .map(({ key }) => key)
      .filter((key) => !opened[0]?.matched?.includes(key)),
  );
  /** Those of them that are asked now: an update asks less than a new one does. */
  const valueThings = askKeys.filter((key) => doubtedValues.includes(key) || one?.later?.includes(key));
  /** Those the app found by itself, which stand answered among the lines. */
  const foundValues = questions.filter(({ key }) => !valueThings.includes(key));
  /** Of one record, the one value whose card shows. */
  const valueNow = valueThings.find((key) => rows[0]?.unsure.includes(key));
  /** The values answered, the newest first; one asked again stays where it stands. */
  const [valuesSaid, setValuesSaid] = useState<readonly Key[]>(() => opened[0]?.order ?? []);
  /** The same with what the row has had settled since, by its question or in its boxes. */
  const inTurn = (row: ReviewRow<Key> | undefined) =>
    [
      // One the app had found by itself counts once it was typed over.
      ...new Set([
        ...doubtedValues,
        ...[row, asNew(row)].flatMap((each) => asksOf(each).map(({ key }) => key)),
      ]),
    ]
      .filter(
        (key) => !row?.unsure.includes(key) && !row?.matched?.includes(key) && !valuesSaid.includes(key),
      )
      .concat(valuesSaid);
  const turn = inTurn(rows[0]);
  if (turn.length !== valuesSaid.length) setValuesSaid(turn);
  const checkedValues = turn.filter((key) => valueThings.includes(key) && !rows[0]?.unsure.includes(key));
  /** The boxes of the row open to fix: a value with a question is answered there. */
  const lined = askKeys.length ? fields.filter(({ key }) => !askKeys.includes(key)) : fields;
  /** Its values in doubt that nothing here asks about: they are the form's to check. */
  const elsewhere = (rows[0]?.unsure ?? []).filter(
    (key) => !askKeys.includes(key) && rows[0]?.values[key],
  ).length;
  /** An answered question opened again. */
  const [reopened, setReopened] = useState<Key | null>(
    // As an earlier look left it, with what its box held.
    () => {
      const [row] = opened;
      if (!row) return null;
      const left = (key: Key) => !!row.typed?.[key] && !row.unsure.includes(key);
      return (
        questions.find(({ key }) => left(key))?.key ??
        (Object.keys(row.typed ?? {}) as Key[]).find((key) => left(key) && one?.table?.holds(row, key)) ??
        null
      );
    },
  );
  /** The table of one record's values is unfolded: what was answered of them stands there, not under "Checked". */
  const [tableOpen, setTableOpen] = useState(
    () =>
      reopened !== null &&
      !!opened[0] &&
      !!one?.table?.holds(opened[0], reopened) &&
      !askKeys.includes(reopened),
  );
  const inTable = (key: Key) => tableOpen && !!rows[0] && !!one?.table?.holds(rows[0], key);
  const answerTo = (key: Key, { value, pick }: StripAnswer) => {
    if (!rowClosed()) return;
    setReopened(null);
    holdTyped(`${latest.current[0]!.id}-${key}`, "");
    // What was picked before goes with the edit, the same answer tapped again too.
    setRows((now) =>
      editRow(now, now[0]!.id, key, value, rules, accept).map((row) =>
        pick === undefined ? row : { ...row, picked: { ...row.picked, [key]: pick } },
      ),
    );
  };
  /**
   * "Not on the label": the table's line is gone, and what was asked of it with it. Its Undo stands in the check, for
   * over a modal one no toast shows, and by the row's values, so it is there again when the check is opened again.
   */
  const takeOff = (key: Key) => {
    const by = one?.table?.off?.by(key);
    if (!by || out.current || !rowClosed()) return;
    const [row] = latest.current;
    if (!row) return;
    setReopened(null);
    holdTyped(`${row.id}-${key}`, "");
    const was = row.unsure.includes(key) ? WAS_ASKED : WAS_SURE;
    setRows((now) => settleRow(editRow(now, row.id, by, was, rules, accept), row.id, key, rules));
  };
  const putBack = (key: Key) => {
    const by = one?.table?.off?.by(key);
    const [row] = latest.current;
    if (!by || !row || out.current) return;
    const asked = row.values[by] === WAS_ASKED;
    setRows((now) =>
      editRow(now, row.id, by, "", rules, accept).map((each) =>
        each.id === row.id && asked ? { ...each, unsure: [...each.unsure, key] } : each,
      ),
    );
  };
  const leaveTo: LeaveReview = (to) => {
    if (out.current || rowStays()) return;
    flushSync(close);
    handOver();
    to(asLeft());
  };
  const instead = update && !update.changes.length ? update.instead?.(reopened) : undefined;
  const scroller = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  /** The row last answered: the button tapped is gone, so the focus goes on to what took its place. */
  const answeredRow = useRef<number | null>(null);
  useEffect(() => {
    if (answeredRow.current === null) return;
    const id = answeredRow.current;
    const at = scroller.current?.querySelector(`[data-scan-check="${id}"], [data-scan-line="${id}"]`);
    answeredRow.current = null;
    // Asked something else, its question has the focus (`CheckCard`), never an answer to it.
    if (document.activeElement?.closest("[data-scan-asks-anew]")) return;
    (
      at?.querySelector<HTMLElement>(`[data-scan-ask] ${ANSWERS}`) ?? at?.querySelector<HTMLElement>(ANSWERS)
    )?.focus({ preventScroll: true });
  }, [rows]);
  /** The value of each row last answered: "Change" opens the row there. */
  const [answers, setAnswers] = useState<Readonly<Record<number, Key>>>({});
  /** Of a row answered on the card the next question takes the focus by itself (`CheckCard`). */
  const refocus = (id: number) => {
    if (!queued(id) || isAnswered(id)) answeredRow.current = id;
  };
  const answeredAt = (id: number, key: Key) => setAnswers((now) => ({ ...now, [id]: key }));
  /** What the "Other" boxes of the rows' questions hold: another question may take one's place before it is answered. */
  const [rowTyped, setRowTyped] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(
      opened.flatMap(({ id, typed }) =>
        Object.entries<string | undefined>(typed ?? {}).map(([key, text]) => [`${id}-${key}`, text ?? ""]),
      ),
    ),
  );
  const holdTyped = (name: string, text: string) => setRowTyped((now) => ({ ...now, [name]: text }));
  /** The same at once, for what hands the rows over in the act that just took a box's words. */
  const typedNow = useRef(rowTyped);
  useLayoutEffect(() => {
    typedNow.current = rowTyped;
  }, [rowTyped]);
  /** How often each row was answered: a question still open after its answer is asked afresh, its box closed. */
  const [tries, setTries] = useState<Readonly<Record<number, number>>>({});
  /**
   * An answer to one of a row's questions: as read it is settled, anything else is an edit. It never ticks a row
   * that would change what the group has: what it would change shows on the row only then, for the person's own tick.
   */
  const answerRow = (id: number, key: string, { value, values }: StripAnswer) => {
    if (out.current) return;
    if (value === OPENS) return openRow(id, key as Key);
    if (key === WHOLE && value === "fix") {
      const row = latest.current.find((each) => each.id === id);
      return row && openRow(id, focusOf(row));
    }
    if (!rowClosed()) return;
    refocus(id);
    setTries((now) => ({ ...now, [id]: (now[id] ?? 0) + 1 }));
    holdTyped(`${id}-${key}`, "");
    const asked = latest.current.find((each) => each.id === id);
    if (asked) answeredAt(id, key === WHOLE ? focusOf(asked) : (key as Key));
    setRows((now) => {
      if (key === WHOLE) return seeing(doneRow(now, id, rulesOf(id)), [id]);
      const own = key as Key;
      const row = now.find((each) => each.id === id);
      const sets = values
        ? (Object.entries(values) as [Key, string][])
        : // One that may be two is never settled as it was read: it is asked again.
          value === (row?.values[own] ?? "") && !rules.holds?.(own, row?.values ?? {})
          ? []
          : [[own, value] as [Key, string]];
      const next = sets.reduce((rows, [at, to]) => editRow(rows, id, at, to, rules, accept), now);
      const still = !sets.some(([at]) => at === own);
      const after = still ? settleRow(next, id, own, rules) : next;
      const answered = after.find((each) => each.id === id);
      return answered && !row?.ticked && actOf(answered, after) !== null ? after : seeing(after, [id]);
    });
  };
  /**
   * What the boxes of the rows' "Other" still hold is taken as their answers. The first row it was typed for that
   * is still not ticked, or null.
   */
  const takeOthers = () => {
    if (!rowQuestions || one || cards) return null;
    const boxes = scroller.current?.querySelectorAll<HTMLInputElement>("[data-scan-other-box]") ?? [];
    const typed = [...boxes].flatMap((box) => {
      const [, id, key] =
        /^(\d+)-(.+)$/.exec(box.closest<HTMLElement>("[data-scan-ask]")?.dataset.scanAsk ?? "") ?? [];
      return id && key && box.value.trim() ? [{ id: Number(id), key, value: box.value.trim() }] : [];
    });
    for (const { id, key, value } of typed) flushSync(() => answerRow(id, key, { value }));
    return typed.find(({ id }) => !latest.current.find((row) => row.id === id)?.ticked)?.id ?? null;
  };
  /**
   * What a box of the table's values still holds, typed and not yet confirmed, is taken as its answer, as a row's own
   * open box is. One that Add waits for says so itself: `all` takes it too, and any other question's, for the full
   * form, which waits for none.
   */
  const takeTable = (all = false) => {
    const boxes = scroller.current?.querySelectorAll<HTMLInputElement>("[data-scan-other-box]") ?? [];
    for (const box of boxes) {
      const [row] = latest.current;
      const key = box.closest<HTMLElement>("[data-scan-ask]")?.dataset.scanAsk as Key | undefined;
      const value = box.value.trim();
      if (row && key && value && (all || (one?.table?.holds(row, key) && neededAsk(row) !== key)))
        flushSync(() => answerTo(key, { value }));
    }
  };
  const leaveOut = (id: number) => {
    if (out.current) return;
    if (!rowClosed()) return;
    refocus(id);
    setRows((now) => leaveRow(now, id, true));
  };
  /** A row left out is asked about again: no tick takes a doubt unsaid. False where nothing in it is to ask. */
  const askAgain = (id: number) => {
    const next = leaveRow(latest.current, id, false);
    const again = next.find((each) => each.id === id);
    if (!again || !rowAsks(again).length) return false;
    refocus(id);
    setRows(next);
    return true;
  };
  /**
   * What takes back a row's answer once nothing in it is asked any more: the row opens at the value answered; left
   * out, it asks again. None on a row nobody asked about.
   */
  const changeOf = (row: ReviewRow<Key>) => {
    const own = checks.includes(row.id);
    const group = overOf(row);
    // A row left out can always be asked again; one that updates has "Fix it" for the rest.
    const plainly = isAnswered(row.id) && (row.left || (!stood.get(row.id) && !apartAlone.includes(row.id)));
    const last = answers[row.id] ?? (own || plainly ? focusOf(row) : undefined);
    // What was asked over it has no box of its own: the row opens at its name.
    const key = last === over?.key ? rules.name : last;
    // Answered over the rows, it is changed there.
    if (group && !answers[row.id] && !row.left) return undefined;
    const was = own || isAnswered(row.id) || answers[row.id] !== undefined;
    if (!sectioned || !was || !key || rowAsks(row).length) return undefined;
    const field = fields.find((one) => one.key === key);
    const says = row.left
      ? words.summary(row.values)
      : [
          field && (typeof field.label === "string" ? field.label : field.label(row.values)),
          field && saidIn(field, row.values),
        ]
          .filter(Boolean)
          .join(", ");
    return {
      says,
      onPress: () => {
        if (!goAgain(null)) return;
        flushSync(close);
        if (row.left && askAgain(row.id)) return;
        const back = leaveRow(latest.current, row.id, false);
        // Asked with a yes, it is asked so again.
        if (row.left && wantsYes(back.find(({ id }) => id === row.id)!)) return setRows(back);
        openRow(row.id, key);
      },
    };
  };
  /**
   * The same of a row in its short form under "Checked", which has no other way back: one that would change what the
   * group has is asked again with every answer, any other opens.
   */
  const changeShort = (row: ReviewRow<Key>) => {
    if (!goAgain(null)) return;
    if (
      row.ticked &&
      (rowUpdate({ ...row, as: undefined }, rows)?.changes.length || words.acting?.(row, rows))
    ) {
      flushSync(close);
      return setRows((now) => leaveRow(standUpdate(now, row.id), row.id, false));
    }
    // Said right and asked nothing else, it opens at what was said.
    const said = !!apart && !!row.said && !row.left && answers[row.id] === undefined;
    const asked = said ? undefined : changeOf(row);
    if (asked) return asked.onPress();
    openRow(row.id, said ? rules.apart! : focusOf(row));
  };
  /** The checked card "Change" put back, photo and all. */
  const [cardBack, setCardBack] = useState<number | null>(null);
  /**
   * Put back whole: by "Change", or with something to ask again (another kind has other numbers), and then until
   * what is typed in it is settled.
   */
  const cardIsBack = (row: ReviewRow<Key>) =>
    !!cards &&
    !cards.gone(row) &&
    (cardBack === row.id || cardOpen(row) || boxHeld(row) || cards.state(row) !== "read");
  /** The checked cards put back whole. One shows at a time: the one tapped, else the newest. */
  const cardsBack = checkedThings.flatMap((thing) =>
    thing.kind === "card" ? rows.filter((row) => row.id === thing.id && cardIsBack(row)) : [],
  );
  const cardShown = (cardsBack.find(({ id }) => id === cardBack) ?? cardsBack[0])?.id;
  const isBehind = (thing: Thing) =>
    thing.kind === "card" && thing.id !== cardShown && cardsBack.some(({ id }) => id === thing.id);
  /** Where a row that is no card's now stands under "Checked": on its own, or with the answer given over it. */
  const checkedAt = (id: number) => {
    const own = `row-${id}`;
    if (answered.includes(own)) return own;
    if (current?.key === own) return undefined;
    return checkedThings.find((thing) =>
      thing.kind === "head"
        ? thing.group.ids.includes(id)
        : thing.kind === "confirm"
          ? thing.group.here.includes(id)
          : queued(id) &&
            (thing.kind === "over"
              ? thing.group.ids.includes(id)
              : thing.kind === "list" && !!ask?.ids.includes(id)),
    )?.key;
  };
  /** The answer being changed under "Checked": one thing is asked at a time, so the card waits for it. */
  const changed =
    (reopened !== null && `value-${reopened}`) ||
    (cardShown !== undefined && `photo-${cardShown}`) ||
    (open && sectioned && checkedAt(open.id)) ||
    (again && answered.includes(again) && again) ||
    anew.find((key) => !putBy.includes(key)) ||
    (!current && anew[0]) ||
    null;
  /** What asks again and is not the one that shows: it waits out of sight, as the card does. */
  const waitsAnew = (key: string) => anew.includes(key) && key !== changed;
  const dayRoot = useRef<HTMLDivElement>(null);
  const looked = useRef<Element | null>(null);
  /** Where a thing's day is typed: the page's, or another for a day in doubt. */
  const dayIn = (key: string) =>
    key === "day"
      ? dayRoot.current
      : (scroller.current?.querySelector<HTMLElement>(`[data-scan-another="${CSS.escape(key)}"]`) ?? null);
  /** The day typed is the one: the check goes on. One cleared in part says so, and stays (false). */
  const takeDay = (key: string) => {
    if (unfinishedDay(dayIn(key))) return false;
    isTyping(key, false);
    // A blank one is no day yet: it stays to be typed.
    if (typing.includes(key)) setOtherDays((now) => now.filter((one) => `confirm-${one}` !== key));
    setAgain((now) => (now === key ? null : now));
    return true;
  };
  /** What keeps the open row from closing: a day half typed, or the box whose words a control waits to read. */
  const stuckIn = () => {
    const held = openNow.current;
    const at = held && scroller.current?.querySelector("[data-scan-open]");
    if (!at) return null;
    if (hasUnfinishedPart(at)) return { day: at };
    const values = { ...latest.current.find(({ id }) => id === held.id)?.values, ...held.draft };
    // Emptied, a box has nothing left to wait for.
    const stuck = fields.find(
      ({ key, waits }) =>
        values[key]?.trim() && (held.late?.[key]?.(values[key]) === null || waits?.(held.draft[key] ?? "")),
    );
    const box = stuck && at.querySelector<HTMLElement>(`[data-scan-box="${stuck.key}"]`);
    return box ? { box } : null;
  };
  /** Whether the open row can't close: it says so, or takes the focus where the line under its box does. */
  const rowStays = () => {
    const stuck = stuckIn();
    if (stuck?.day) unfinishedDay(stuck.day);
    stuck?.box?.focus();
    return stuck !== null;
  };
  /** The open row closes, its boxes kept, before something else is answered; false where it can't. */
  const rowClosed = () => {
    if (rowStays()) return false;
    flushSync(close);
    return true;
  };
  /** An answer over the page or rows opens again, or none (null): the one open before folds, but on half a day. */
  const goAgain = (key: string | null) => {
    if (rowStays()) return false;
    if (again !== null && again !== key && unfinishedDay(dayIn(again))) return false;
    if (key) close();
    setAgain(key);
    return true;
  };
  /** Of the days typed, one left in part says so, brought in sight first; false where each is whole or empty. */
  const halfDay = () => {
    const days = [
      dayRoot.current,
      ...(scroller.current?.querySelectorAll<HTMLElement>("[data-scan-another]") ?? []),
    ];
    const half = days.find((one) => one && hasUnfinishedPart(one));
    if (!half) return false;
    if (half.closest("[hidden]"))
      flushSync(() => {
        close();
        setAgain(null);
        const key = half.closest<HTMLElement>("[data-scan-answered-thing]")?.dataset.scanAnsweredThing;
        setPutBy(key ? anew.filter((one) => one !== key) : anew);
      });
    return unfinishedDay(half);
  };
  /** The foot's count: on to the next thing that needs a look, from the last back to the first. */
  const toNextLook = () => {
    if (out.current || rowStays()) return;
    // A number typed in a card and not taken yet is its answer; one the card refuses is mended first.
    const no = takeBoxes();
    if (no) return askCard(no);
    // A day typed is said by going on.
    const shown = changed ?? current?.key;
    if (shown && (typing.includes(shown) || again === shown) && !takeDay(shown)) return;
    flushSync(() => {
      close();
      // An answer being changed gives the place back to what waits.
      setReopened(null);
      setCardBack(null);
      setAgain(null);
      // Between the card and what asks again under "Checked" it goes to and fro: one of them shows.
      if (current && anew.length) {
        setPutBy(changed === null ? [] : anew);
        looked.current = null;
      }
    });
    // The card is one, whatever stands in it.
    const all = [...(scroller.current?.querySelectorAll("[data-scan-look]") ?? [])].filter(
      // Nor one that waits, out of sight, for an answer being changed.
      (one) => !one.parentElement?.closest("[data-scan-look]") && !one.closest("[hidden]"),
    );
    const next = all[(looked.current ? all.indexOf(looked.current) + 1 : 0) % all.length];
    if (!next) return;
    looked.current = next;
    const folded = next.closest("details");
    if (folded) folded.open = true;
    // The first of its section comes with the section's title over it.
    const part = next.closest('[data-scan-part="to-check"]');
    (part?.querySelector("[data-scan-look]") === next ? part : next).scrollIntoView({ block: "start" });
    const asks = next.matches("[data-scan-now], [data-scan-asks-anew]") && questionOf(next);
    if (asks && !next.querySelector("[role=spinbutton]")) {
      asks.tabIndex = -1;
      return asks.focus({ preventScroll: true });
    }
    (
      next.querySelector<HTMLElement>(`[data-scan-ask] ${ANSWERS}`) ??
      next.querySelector<HTMLElement>(`[role=spinbutton], ${ANSWERS}, input:not([type=hidden])`)
    )?.focus({ preventScroll: true });
  };
  /** To the page's day, the first thing to check while a row waits for it. */
  const toDay = () => {
    looked.current = null;
    toNextLook();
  };
  /** A question of a row's own takes the focus; false where the row asks no such one. */
  const toAsk = (id: number, key: Key) => {
    const at = scroller.current?.querySelector<HTMLElement>(`[data-scan-ask="${id}-${key}"]`);
    at?.scrollIntoView({ block: "nearest" });
    at?.querySelector<HTMLElement>(`${ANSWERS}, input`)?.focus({ preventScroll: true });
    return !!at;
  };
  /** The question over a row takes the focus. */
  const toOver = (key: string) => {
    const at = scroller.current?.querySelector<HTMLElement>(`[data-scan-ask="over-${key}"]`);
    at?.scrollIntoView({ block: "nearest" });
    at?.querySelector<HTMLElement>(ANSWERS)?.focus({ preventScroll: true });
  };
  /** A value still in doubt is answered before the row is ticked: its question takes the focus, else its box. */
  const toDoubt = (row: ReviewRow<Key>) => {
    // A day asked of the whole page is no doubt of the row's own.
    const key = rowQuestions && doubtsOf(row, rules).find((one) => one !== by && one !== day?.settles);
    if (!key) return false;
    if (!toAsk(row.id, key)) openRow(row.id, key);
    return true;
  };
  /** The value said right in these rows. An update that changes nothing else is ticked by it: that is what it asks. */
  const agree = (now: readonly ReviewRow<Key>[], ids: readonly number[]) =>
    ids.reduce<ReviewRow<Key>[]>(
      (all, id) => {
        const row = all.find((each) => each.id === id);
        if (row && !row.ticked && apart && apart.only?.(row, all))
          return seeing(tickRow(all, id, rules), [id]);
        const update = row && row.as !== "new" && !row.ticked ? rowUpdate(row, all) : null;
        return update && onlyApart(update)
          ? tickUpdate(all, id, rules, writesOf(update), updateSaid(row!, all) ?? "", update.needs)
          : all;
      },
      sayRight(now, ids, rules),
    );
  /** The value a row's tick doesn't stand for, answered: right as it is read, or on to its box. */
  const answerApart = (id: number, { value }: StripAnswer) => {
    if (out.current || !rules.apart) return;
    if (value === "fix") return openRow(id, rules.apart);
    if (!rowClosed()) return;
    refocus(id);
    setRows((now) => agree(now, [id]));
  };
  /** One tap for the rows with no mark, or the same taken back. */
  const sayAll = () => {
    if (out.current) return;
    if (!rowClosed()) return;
    if (allSaid) {
      setRows((now) =>
        sayRight(
          now,
          saidThere(now).map(({ id }) => id),
          rules,
          false,
        ),
      );
      return setSaidAll([]);
    }
    const drawn = sharing.map(({ id }) => id);
    // Of the rows it named, those still as they were: what an open box held may have marked one.
    const said = latest.current.filter(
      (row) => drawn.includes(row.id) && apartOpen(row, rules) && !asksAlone(row),
    );
    const ids = said.map(({ id }) => id);
    setSaidAll((now) => [
      ...now.filter(({ id }) => !ids.includes(id)),
      ...said.map(({ id, values }) => ({ id, value: values[rules.apart!] })),
    ]);
    setRows((now) => agree(now, ids));
  };
  /** Each card's own hand on what its boxes hold (`CardHandle`). */
  const cardHands = useRef(new Map<number, CardHandle<Key>>());
  const gone = useCallback(
    (row: number) => {
      unblock(row);
      // A box taken away says nothing of its leaving.
      setTypedIn((now) => (now === row ? null : now));
      onDraft(row, false);
    },
    [unblock, onDraft],
  );
  /** What the cards' boxes still hold is taken; the first the row refuses is answered, with its card. */
  const takeBoxes = () => {
    let no: { row: number; key: Key } | null = null;
    flushSync(() => {
      for (const { id: row } of latest.current) {
        const hand = cardHands.current.get(row);
        const key = hand?.settle();
        if (key) no ??= { row, key };
        // Its boxes hold nothing more: what an earlier look left in them is not to come back.
        else if (hand)
          setRows((now) =>
            now.some(({ id, typed }) => id === row && typed)
              ? now.map((each) => (each.id === row ? { ...each, typed: undefined } : each))
              : now,
          );
      }
    });
    return no as { row: number; key: Key } | null;
  };
  /** The rows with what the boxes hold, worked out and not set: whoever asks may render nothing any more. */
  const withAllBoxes = () => {
    const open = openNow.current;
    let now: readonly ReviewRow<Key>[] = open ? withBoxes(latest.current, open) : latest.current;
    for (const [row, hand] of cardHands.current)
      for (const [key, value] of hand.typed().taken) now = editRow(now, row, key, value, rules, accept);
    return now;
  };
  useImperativeHandle(rowsNow, () => () => asLeft(withAllBoxes()));
  useImperativeHandle(standNow, () => () => {
    const now = asLeft(withAllBoxes());
    return { rows: now, day: picked || undefined, worked: workedRows(now, opened) };
  });
  /**
   * Taken away with nobody leaving it (the browser's Back under it): the rows go to the caller as Cancel hands them
   * over.
   */
  const takenAway = useEffectEvent(() => {
    if (!handed.current) handOver(withAllBoxes());
  });
  // Before the cards under it are gone, and what their boxes hold with them.
  useLayoutEffect(() => {
    // Run again at once, as React's strict mode does in development, nobody has left yet.
    handed.current = false;
    return () => takenAway();
  }, []);
  /** A card's question whose box holds what the card refuses takes the focus, its picture in view over it. */
  const askCard = (to: { row: number; key: Key }) => {
    const own = scroller.current?.querySelector(`[data-scan-card-of="${to.row}"]`);
    const at =
      own?.querySelector<HTMLElement>(`[data-scan-ask="${to.row}-${to.key}"]`) ??
      own?.querySelector<HTMLElement>(`[data-scan-row-field="${to.key}"]`);
    at?.closest("[data-scan-card]")?.scrollIntoView({ block: "start" });
    at?.scrollIntoView({ block: "nearest" });
    at?.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
  };
  const hold = (next: Open<Key> | null) => {
    openNow.current = next;
    setOpen(next);
  };
  /** The open row holds this too, whatever it was given since it was drawn. */
  const holdMore = (more: (held: Open<Key>) => Partial<Open<Key>>) => {
    const held = openNow.current;
    if (held) hold({ ...held, ...more(held) });
  };
  /** The open row closes, keeping what its boxes hold. */
  const close = () => {
    const held = openNow.current;
    if (!held) return;
    setRows((now) => withBoxes(now, held));
    hold(null);
  };
  /** Whether a row does something else to what the group has than it did before. */
  const turned = (id: number, before: readonly ReviewRow<Key>[], after: readonly ReviewRow<Key>[]) => {
    const said = (all: readonly ReviewRow<Key>[]) => {
      const row = all.find((each) => each.id === id);
      return row ? actOf(row, all) : null;
    };
    const now = said(after);
    return now !== null && now !== said(before);
  };
  /** A tap on a row's line: that row opens, the cursor in the box tapped; another open one closes, kept. */
  const openRow = (id: number, focus: Key) => {
    if (!goAgain(null)) return;
    const held = openNow.current;
    if (held && held.id !== id) setRows((now) => withBoxes(now, held));
    hold({ id, focus, draft: held?.id === id ? held.draft : {} });
  };
  /** Where a row's cursor goes as it opens by itself: its missing name, else its first value in doubt. */
  const focusOf = (row: ReviewRow<Key>) =>
    !canTick(row, rules)
      ? rules.name
      : (fields.find(({ key }) => row.unsure.includes(key))?.key ?? rules.name);
  /**
   * Done: the row closes with its boxes kept, as checked, unless a day in it isn't whole.
   */
  const done = () => {
    const held = openNow.current;
    if (!held || rowStays()) return;
    const boxed = withBoxes(latest.current, held);
    // Typed into another act on what the group has: the row closes on what it says now, and waits for the
    // person's tick. A choice picked from a list said it at once, in the open row.
    const before = latest.current.find((row) => row.id === held.id);
    const typed = fields.some(
      (field) =>
        held.draft[field.key] !== undefined &&
        held.draft[field.key]!.trim() !== (before?.values[field.key] ?? "") &&
        !optionsOf(field, before?.values ?? {}),
    );
    if (typed && turned(held.id, latest.current, boxed)) {
      setRows(boxed);
      return hold(null);
    }
    // Fixed there, its question is answered: "Change" goes back to it.
    if (held.focus !== rules.apart && before && rowAsks(before).length) answeredAt(held.id, held.focus);
    // Opened at the value its tick doesn't stand for, Done is the person's yes to it as its box holds it.
    const looked = doneRow(boxed, held.id, rulesOf(held.id));
    const after = seeing(apart && held.focus === rules.apart ? agree(looked, [held.id]) : looked, [held.id]);
    setRows(after);
    // "Add as a new one" was said beside an entry this edit took away: its tick falls, and the row says so.
    const weighed = settle(after);
    const fell = latest.current.find(
      (row) => row.as === "new" && row.ticked && !weighed.find((each) => each.id === row.id)?.ticked,
    );
    // Else the person has looked at this row again: what it was told to look for is said no more.
    setRefused((was) =>
      fell ? { message: t("review.updateChanged"), at: [{ row: fell.id }] } : lookedAt(was, held.id),
    );
    hold(null);
  };

  // Never while a save is on its way: Escape and the phone's Back reach this too, and the write would finish.
  const cancel = () => {
    if (out.current) return;
    // Words a box can't keep yet would go as its row closes, kept by the caller or not: the row stays open behind
    // the question.
    const box = openNow.current;
    if (box && fields.some(({ key, waits }) => waits?.(box.draft[key] ?? ""))) return setLeaving(true);
    // What a box still open holds counts as touched: it is kept first, and then asked about.
    flushSync(close);
    takeBoxes();
    takeOthers();
    // Kept by the caller, nothing is lost by leaving: no question.
    if (keep) {
      handOver();
      return onCancel(isTouched(latest.current, opened) || earlier);
    }
    // Rows it opened with from an earlier look, held by nobody now, are the person's work too.
    if (isTouched(latest.current, opened) || earlier || held) setLeaving(true);
    else onCancel();
  };
  /** The person's yes to leaving: what the caller keeps goes to it, without the words no box could keep. */
  const leave = () => {
    if (!keep) return onCancel();
    flushSync(close);
    takeBoxes();
    takeOthers();
    handOver();
    onCancel(isTouched(latest.current, opened) || earlier);
  };
  const skip = () => {
    if (out.current || rowStays()) return;
    flushSync(close);
    takeBoxes();
    takeOthers();
    handOver();
    onSkip?.();
  };
  const submit = async () => {
    // A day left half typed is no day: it says so, and nothing is saved on another.
    if (out.current || halfDay() || rowStays()) return;
    const updating = latest.current.filter((row) => row.ticked).map((row) => row.id);
    const [box, before] = [openNow.current, latest.current];
    // A box still open keeps what it holds first, and at once.
    flushSync(close);
    // Typed for a row that still isn't ticked (another question, the person's own tick): Save waits, so that
    // it isn't left out unsaid.
    takeTable();
    const waiting = takeOthers();
    if (waiting !== null) {
      const at = scroller.current?.querySelector(
        `[data-scan-check="${waiting}"], [data-scan-line="${waiting}"]`,
      );
      return at?.scrollIntoView({ block: "nearest" });
    }
    if (forDay(latest.current).length || dayBlank(latest.current)) return toDay();
    // An update is written only as the person saw it and then ticked it: where what the box held (or anything
    // since the tick) makes it say something else, its tick is off, the row says its lines anew, and nothing
    // is saved until Save is pressed again.
    const weighed = settle(latest.current);
    const unticked = (id: number) => !weighed.find((each) => each.id === id)?.ticked;
    const fell =
      updating.find(unticked) ??
      // Nor is a row left out unsaid that its open box just made one that changes what the group has.
      (box && turned(box.id, before, weighed) && unticked(box.id) ? box.id : undefined);
    if (fell !== undefined) {
      if (weighed !== latest.current) setRows(weighed);
      return setRefused({ message: t("review.updateChanged"), at: [{ row: fell }] });
    }
    const unanswered = neededAsk(latest.current[0]);
    if (unanswered !== undefined) return toNextLook();
    if (cards) {
      if (out.current || blocked.length) return;
      const no = takeBoxes();
      if (no) return askCard(no);
    }
    const chosen = withoutOpen(takenOf(latest.current));
    if (out.current || (!chosen.length && !saveNone) || cardsWaitIn(latest.current)) return;
    out.current = true;
    setSaving(true);
    setRefused(null);
    const wordless = apart ? apartLeft(chosen).length : 0;
    const saved = await save(
      chosen,
      cards
        ? latest.current.filter(
            (row) => !cards.gone(row) && cards.state(row) !== "reading" && !cardStands(row),
          ).length
        : unsettled(latest.current),
      asSaved(latest.current),
      picked || undefined,
      wordless ? apart?.left(wordless) : undefined,
    ).catch((): ReviewSaved => ({
      failed: t("review.refused"),
    }));
    out.current = false;
    setSaving(false);
    if ("ok" in saved) {
      // Held for an Undo, which brings the scan back as it was checked.
      handOver();
      return onSaved(chosen.length);
    }
    const at = [
      ...(saved.row === undefined ? [] : [{ row: saved.row, field: saved.field }]),
      ...(saved.more ?? []),
    ]
      .filter(({ row }) => chosen[row])
      .map(({ row, field }) => ({
        row: chosen[row]!.id,
        field: fields.find(({ key }) => key === field)?.key,
      }));
    // Its row says why: never inside a closed fold.
    if (othersIn.current && others.some(({ id }) => at.some(({ row }) => row === id)))
      othersIn.current.open = true;
    setRefused({ message: saved.failed, at });
    const [first] = at;
    if (first?.field) openRow(first.row, first.field);
  };

  /** "Add as a new one": what only a new one is asked is asked first, and the check is then a plain add's. */
  const addNew = () => {
    if (!rowClosed()) return;
    const now = asNew(latest.current[0]);
    const [first] = openAsks(now);
    if (!now || !first || out.current) return void submit();
    flushSync(() => setRows([now]));
    toNextLook();
  };

  /** Update: the record the group has takes what this one says anew; nothing is added. */
  const saveUpdate = async () => {
    const saidBy = (shown: ReviewUpdate<Key> | null) =>
      shown && JSON.stringify([shown.note, ...shown.changes.map((change) => [change.key, change.text])]);
    const seen = saidBy(updateOf(latest.current));
    if (!rowClosed()) return;
    takeTable();
    const now = updateOf(latest.current);
    if (out.current || !now?.changes.length) return;
    // Written only as it was seen: where what a box still held makes it another update (of another record,
    // or of other values), its lines show anew and nothing is written until Update is pressed again.
    if (saidBy(now) !== seen) return setRefused({ message: t("review.updateChanged"), at: [] });
    const unanswered = neededAsk(latest.current[0]);
    if (unanswered !== undefined) return toNextLook();
    // A value that says which record it is, or one it would write, still in doubt is looked at first: it
    // opens, and Update waits.
    const [row] = latest.current;
    // Where values are asked about, its questions are what holds it: the lines over the button say the rest.
    const doubted =
      row &&
      !one?.questions &&
      [rules.name, ...(now.by ?? []), ...now.changes.map((change) => change.key)].find((key) =>
        row.unsure.includes(key),
      );
    if (doubted) return openRow(row.id, doubted);
    // So is a value the record has and the scan lacks: nothing says it is that record's.
    const unread = row?.checked
      ? undefined
      : now.needs?.find((key) => !row?.values[key]?.trim() && !row?.asked?.includes(key));
    if (row && unread) return openRow(row.id, unread);
    out.current = true;
    setSaving(true);
    setRefused(null);
    const saved = await now.save().catch((): ReviewSaved => ({ failed: t("review.refused") }));
    out.current = false;
    setSaving(false);
    if ("ok" in saved) {
      handOver();
      return onSaved(1);
    }
    setRefused({ message: saved.failed, at: [] });
  };

  /** A row's question as it is drawn, over its piece of the photo. */
  const rowAsked = (asked: StripAsk & { opens?: true }, name: string): StripAsk => ({
    ...asked,
    quoted: true,
    piece: strips[name],
    ...(asked.opens && {
      only: true as const,
      answers: [...asked.answers, { value: OPENS, label: t("review.other") }],
    }),
    // No such value is an answer of its own here: "Leave out" is the whole row's.
    ...(asked.none && {
      none: undefined,
      typed: undefined,
      answers: [...asked.answers, { value: "", label: t("review.none") }],
    }),
  });
  /** `look`: the row stands where it is to be looked at, and its printed line shows without a tap. */
  /** One record's value that is asked about: its question, or once answered its line. Null: it is asked nothing. */
  const question = (key: Key | null) => {
    const [row] = rows;
    if (key === null) return null;
    const asks =
      questions.find((one) => one.key === key) ??
      (row && one?.table?.holds(row, key) ? one.table.ask(row, key) : null);
    if (!row || !asks) return null;
    const piece = strips[`table-${key}`];
    const from = one?.table?.printed?.find((each) => each.key === key);
    const asked: StripAsk =
      piece && from
        ? { ...asks, printed: from.printed, piece, ...(from.apart ? { quoted: true } : { inTable: true }) }
        : asks;
    const field = fields.find((one) => one.key === key);
    const value = field ? saidIn(field, row.values) : (row.values[key] ?? "");
    const under =
      words.under?.(key, row.values, { asUpdate: false, doubt: row.doubt }) ??
      (value && asked.answers.find((one) => one.value === value && one.pick === row.picked?.[key])?.under);
    return (
      <StripQuestion
        key={key}
        name={key}
        asked={asked}
        value={value}
        under={under}
        matched={row.matched?.includes(key)}
        open={row.unsure.includes(key) || reopened === key}
        disabled={saving}
        held={rowTyped[`${row.id}-${key}`]}
        onTyped={(text) => holdTyped(`${row.id}-${key}`, text)}
        onAnswer={(answer) => answerTo(key, answer)}
        onLeaveOut={asked.leaveOut ? () => takeOff(key) : undefined}
        onOpen={() => {
          if (!rowClosed()) return;
          // Its box opens empty: what an earlier try left typed there is gone.
          holdTyped(`${row.id}-${key}`, "");
          setReopened(key);
        }}
      >
        {key === rules.name && (
          <Message tone="warning" data-scan-warning="">
            {words.warn?.(row.values)}
          </Message>
        )}
      </StripQuestion>
    );
  };
  /** `card`: it is what the card asks about, with no tick; `apartNow`: the value asked apart is what it asks. */
  const item = (
    row: ReviewRow<Key>,
    tag: string | null = null,
    look = false,
    {
      card = false,
      apartNow = true,
      yes,
      inChecked = false,
    }: {
      card?: boolean;
      apartNow?: boolean;
      /** Its card's answers stand on it, this one the yes (null: a question of its own is asked in its place). */
      yes?: string | null;
      /** It stands under "Checked". */
      inChecked?: boolean;
    } = {},
  ) => {
    const error = refusedOf(row.id) ?? (nudged === row.id ? t("review.pickDay") : undefined);
    /** What the row's update says as it is drawn: a tap on it means this, or nothing. */
    const drawn = updateSaid(row, rows);
    if (open?.id === row.id) {
      // What it would do to what the group has, by what its boxes hold.
      const boxedRows = words.acts ? withBoxes(standing, open) : [];
      const boxed = boxedRows.find((each) => each.id === row.id);
      return (
        <OpenRow
          key={row.id}
          row={row}
          fields={lined}
          rules={rules}
          words={words}
          one={one}
          held={open}
          asUpdate={!!drawn && row.as !== "new"}
          asked={checks.includes(row.id) || (!!apart && open.focus === rules.apart)}
          piece={
            strips[`${row.id}-${open.focus}`] ?? strips[`${row.id}-${WHOLE}`] ?? strips[`${row.id}-${SHOWN}`]
          }
          tag={tag}
          error={error}
          errorAt={refusedAt(row.id)?.field}
          note={boxed && words.note?.(boxed, boxedRows)}
          onDraft={(key, value) => holdMore((held) => ({ draft: { ...held.draft, [key]: value } }))}
          onLate={(key, late) => holdMore((held) => ({ late: { ...held.late, [key]: late ?? undefined } }))}
          onDone={done}
          onBack={() => hold(null)}
        />
      );
    }
    const firsts =
      over && wanted === row.id ? [over.key, rules.name].filter((key) => row.unsure.includes(key)) : [];
    const asksFirst = firsts.length > 0;
    const [doubt] = asksFirst
      ? rowQuestions!.of({ ...row, unsure: firsts })
      : !one && row.here && !checks.includes(row.id)
        ? rowAsks(row)
        : [];
    const shown = !one && !isMissed(row) ? rowQuestions?.shows?.(row, rows) : null;
    const rowAsk = doubt ? (
      <StripQuestion
        key={`${doubt.key}-${tries[row.id] ?? 0}`}
        name={`${row.id}-${doubt.key}`}
        asked={rowAsked(doubt, `${row.id}-${doubt.key}`)}
        value={row.values[doubt.key as Key] ?? ""}
        open
        held={rowTyped[`${row.id}-${doubt.key}`]}
        onTyped={(text) => holdTyped(`${row.id}-${doubt.key}`, text)}
        disabled={saving}
        onAnswer={(answer) => {
          answerRow(row.id, doubt.key, answer);
          // Its tick was what the person asked for.
          if (!asksFirst || firsts.length > 1) return;
          setWanted(null);
          setRows((now) => (now.find(({ id }) => id === row.id)?.ticked ? now : tickRow(now, row.id, rules)));
        }}
        onOpen={() => undefined}
      />
    ) : apart && asksApart(row) && (card ? !apartNow : sharesApart && !asksAlone(row)) ? (
      <SharedPiece
        name={`${row.id}-${rules.apart!}`}
        printed={apart.printed(row)}
        piece={strips[`${row.id}-${rules.apart!}`]}
        // A row that stands as an update has its own "Fix it", with its other act.
        onFix={!drawn || row.as === "new" ? () => openRow(row.id, rules.apart!) : undefined}
        disabled={saving}
      />
    ) : apart && asksApart(row) && apartNow ? (
      <StripQuestion
        name={`${row.id}-${rules.apart!}`}
        asked={{
          ask: apart.ask,
          label: apart.label,
          printed: apart.printed(row),
          quoted: true,
          piece: strips[`${row.id}-${rules.apart!}`],
          only: true,
          answers: [
            { value: "yes", label: apart.yes },
            { value: "fix", label: t("review.other") },
          ],
        }}
        value={row.values[rules.apart!] ?? ""}
        open
        disabled={saving}
        onAnswer={(answer) => answerApart(row.id, answer)}
        onOpen={() => undefined}
      />
    ) : apart && row.said && row.values[rules.apart!] && !(allSaid && saidThere([row]).length) ? (
      // Said by the one tap for all, it is said once, beside that tap's Undo.
      <p className="text-muted flex items-center gap-1 text-sm" data-scan-said-right="">
        <Check aria-hidden="true" className="size-4 shrink-0" />
        <span className="grow">{apart.right}</span>
        <ChangeTap
          says={apart.label}
          disabled={saving}
          onPress={() => {
            if (!rowClosed()) return;
            openRow(row.id, rules.apart!);
          }}
        />
      </p>
    ) : shown ? (
      <SharedPiece
        name={`${row.id}-${SHOWN}`}
        printed={shown.printed}
        piece={strips[`${row.id}-${SHOWN}`]}
        onFix={shown.fix && (() => openRow(row.id, shown.fix!))}
        disabled={saving}
      />
    ) : null;
    // Something asked on it shows it whole.
    const asksHere = !!doubt || (asksApart(row) && apartNow && !(sharesApart && !asksAlone(row)));
    const acted = inChecked && !asksHere ? words.acted?.(row, rows) : null;
    const short = inChecked && !one && !card && !asksHere && (!compact || !!acted);
    const Item = compact ? CompactItem : short ? CheckedItem : ReviewItem;
    return (
      <Item
        key={row.id}
        card={card}
        yes={yes}
        onYes={() => yesTo(row)}
        onLeaveOut={() => leaveOut(row.id)}
        row={ticksWithDay(row) ? { ...row, ticked: true } : row}
        line={!look && !tag && !rowAsk}
        fields={fields}
        question={one?.questions && question}
        apartFrom={valueThings}
        rules={rules}
        words={words}
        compact={compact!}
        one={one}
        beside={one?.beside && <Leaving value={leaveTo}>{one.beside(row, reopened)}</Leaving>}
        onPick={(near) => setRows((now) => editRow(now, row.id, rules.name, near, rules, accept))}
        update={rowUpdate(row, rows)}
        acted={acted}
        note={acted ? null : words.note?.(row, standing)}
        onAs={() => {
          if (!rowClosed()) return;
          const now = latest.current.find((each) => each.id === row.id);
          if (!now) return;
          // What a box still open held made this row say something else: it is drawn anew, and the tap waits.
          if (updateSaid(now, latest.current) !== drawn) return;
          const beside = updateBeside(now, latest.current);
          if (beside === null) return;
          if (now.as !== "new") return toDoubt(now) || setRows((all) => tickNew(all, row.id, rules, beside));
          // Back to an update, unticked: its old → new lines come into view first, and the person ticks.
          setRows((all) => standUpdate(all, row.id));
        }}
        tag={tag}
        // Where its values are asked about, what is to check is the card under it.
        toLook={!one?.questions && (looks(row) || looksApart(row))}
        rowAsk={acted ? null : rowAsk}
        change={short ? { says: words.summary(row.values), onPress: () => changeShort(row) } : changeOf(row)}
        saving={saving}
        tickSays={card ? null : words.tickSays?.(row, rows)}
        stops={words.acting?.(row, rows) === "stop"}
        asking={!!doubt || (asksApart(row) && (apartNow || card)) || !!shown}
        tagDoubt={!!tag && !!groups?.by && row.unsure.includes(groups.by)}
        look={look}
        aside={dayOnly(row) || waitsOver(row)}
        error={error}
        onOpen={(key) => openRow(row.id, key)}
        onTick={() => tickOf(row)}
      />
    );
  };
  /** A row's tick tapped, or the yes to it on its card: what it means is what the row said as it was drawn. */
  const tickOf = (row: ReviewRow<Key>) => {
    const drawn = updateSaid(row, rows);
    if (!rowClosed()) return;
    // The tap is the look its line asked for.
    setRefused((was) => lookedAt(was, row.id));
    // Under a question nobody answered yet the row has no day: the tick says to answer first.
    if (waits(row)) return setNudged(row.id);
    // Nor is it known what it is saved as before what is asked over it is answered: the tick goes there.
    if (waitsOver(row)) return toOver(overOf(row)!.key);
    // One left out with something still in doubt is asked about again: no tick takes a doubt unsaid.
    if (row.left && askAgain(row.id)) return;
    // An earlier result asks nothing until its tick is tapped.
    if (over && !row.ticked && row.unsure.includes(over.key)) return setWanted(row.id);
    const now = latest.current.find((each) => each.id === row.id) ?? row;
    // The day's answer ticks it, or no longer does.
    if (dayOpen(now) && !now.ticked && (ticksWithDay(now) || ticksWithDay({ ...now, unticked: undefined })))
      return setRows((all) =>
        all.map((each) => (each.id === row.id ? { ...each, unticked: !each.unticked || undefined } : each)),
      );
    // A tick is given on what the row showed: where a box still open, kept just now, made it say
    // something else (an update where it was an addition, or another update), nothing is ticked.
    // So where it took or gave this row's own tick, or made it a second of another row.
    if (
      updateSaid(now, latest.current) !== drawn ||
      now.ticked !== row.ticked ||
      now.twice !== row.twice ||
      now.here !== row.here
    )
      return;
    const update = rowUpdate(now, latest.current);
    if (update?.changes.length && now.as !== "new") {
      // Its tick updates the entry the group has. Its name or a value it would write that is in doubt
      // (or its lines, or its page) is looked at first: the row opens there, Done settles it, and the
      // person ticks.
      const writes = writesOf(update);
      const held = now.ticked ? null : updateHeldBy(now, rules, writes, update.needs);
      if (held && held !== "lines" && held !== "page" && toAsk(row.id, held)) return;
      if (held)
        return openRow(
          row.id,
          held === "lines" || held === "page" ? (update.changes[0]?.key ?? rules.name) : held,
        );
      const seen = updateSaid(now, latest.current) ?? "";
      // Its one change is the value asked apart: the tick is the yes to it, but where it has a mark of its own.
      if (!now.ticked && onlyApart(update) && !now.said) {
        if (apartMarked(now)) return void toAsk(row.id, rules.apart!);
        return setRows((all) =>
          tickUpdate(sayRight(all, [row.id], rules), row.id, rules, writes, seen, update.needs),
        );
      }
      return setRows((all) => tickUpdate(all, row.id, rules, writes, seen, update.needs));
    }
    // With nothing new, its tick is "Add as a new one".
    const beside = updateBeside(now, latest.current);
    // One the group has, or a second of the page's, asked nothing yet: what is in doubt in it comes first.
    if (!now.ticked && (now.here || now.twice) && toDoubt(now)) return;
    if (update && beside !== null && !now.ticked)
      return setRows((all) => tickNew(all, row.id, rules, beside));
    if (!now.ticked && !now.said && apart && apart.only?.(now, latest.current)) {
      if (now.unsure.includes(rules.apart!)) return void toAsk(row.id, rules.apart!);
      return setRows((all) => agree(all, [row.id]));
    }
    const needs = now.ticked ? null : words.needs?.(now, latest.current);
    if (needs) return openRow(row.id, needs);
    // A tick given or taken by hand is the person's: the aside's Undo leaves it.
    setRows((all) => seeing(tickRow(all, row.id, rules), [row.id]));
  };
  /** A row that asks, with the question it is at; answered or left out, a line like any other. */
  const checkItem = (row: ReviewRow<Key>, tag = tagOf(row), inChecked = false) => {
    const [asked] = open?.id === row.id ? [] : rowAsks(row);
    // What it says of itself is what was answered: "Checked" is for a look among rows nobody asked about.
    if (!asked) return item({ ...row, checked: undefined }, tag, false, { inChecked });
    const name = `${row.id}-${asked.key}`;
    const icon = compact?.icon?.(row.values);
    const about = [words.summary(row.values), tag].filter(Boolean).join(" · ");
    // Asked about whole, it says what would be added, as its line does.
    const reads =
      asked.key !== WHOLE
        ? []
        : compact
          ? [
              [row.values[compact.value], compact.beside(row.values), compact.mark?.(row.values)]
                .filter(Boolean)
                .join(" "),
              compact.under(row.values),
            ].filter(Boolean)
          : lined
              .filter(({ key }) => key !== rules.name && row.values[key])
              .map(
                (field) =>
                  `${typeof field.label === "string" ? field.label : field.label(row.values)}: ${saidIn(field, row.values)}`,
              );
    return (
      <li key={row.id} className="py-1.5" data-scan-check={String(row.id)} data-scan-look="">
        <StripQuestion
          key={`${name}-${tries[row.id] ?? 0}`}
          name={name}
          asked={rowAsked(asked, name)}
          title={
            <>
              {icon && <span className="me-1.5 inline-block align-text-bottom">{icon}</span>}
              {about}
              {reads.map((line) => (
                <span key={line} className="text-base-content block text-sm">
                  {line}
                </span>
              ))}
              {asked.key === WHOLE && <span className="block text-sm">{t("review.unsureRow")}</span>}
              {/* What adding it does beyond its values: a yes is given on that too. */}
              {asked.key === WHOLE && words.note && (
                <span className="block text-sm empty:hidden" data-scan-note="">
                  {words.note(row, standing)}
                </span>
              )}
            </>
          }
          value={row.values[asked.key as Key] ?? ""}
          open
          held={rowTyped[name]}
          onTyped={(text) => holdTyped(name, text)}
          disabled={saving}
          onAnswer={(answer) => answerRow(row.id, asked.key, answer)}
          onOpen={() => undefined}
          onLeaveOut={() => leaveOut(row.id)}
        >
          {/* In one block: a message not there takes no room. */}
          <div>
            <Message tone="warning" data-scan-warning="">
              {words.warn?.(row.values)}
            </Message>
            <Message tone="error">{refusedOf(row.id) ?? ""}</Message>
          </div>
        </StripQuestion>
      </li>
    );
  };
  /** Its question stands as a row's to add: one the group has asks so only where its tick was taken off (`again`), or to say what it stops. */
  const asksAsItem = (row: ReviewRow<Key>) =>
    (!row.here || ((!!row.again || !!wants(row)) && checks.includes(row.id))) && rowAsks(row).length > 0;
  /** The yes to a row on its card. */
  const yesTo = (row: ReviewRow<Key>) => (canTick(row, rules) ? tickOf(row) : openRow(row.id, rules.name));
  /**
   * A row that is said yes or no to: what it is or would change, with no tick, then the yes that ticks it. A
   * question of its own stands in place of that yes.
   */
  const actCard = (row: ReviewRow<Key>) => {
    const update = row.as === "new" ? null : rowUpdate(row, rows);
    const only = update ? onlyApart(update) : !!apart?.only?.(row, rows);
    const apartNow = asksApart(row) && (!sharesApart || asksAlone(row)) && (row.ticked || only);
    const inline = (!!row.here && rowAsks(row).length > 0) || apartNow;
    const act = update?.changes.length ? "change" : (words.acting?.(row, rows) ?? "add");
    const link = act === "add" ? words.linking?.(row, rows) : null;
    const stops = !inline && act === "stop" ? words.stops?.(row, rows) : null;
    const printed = rowQuestions?.shows?.(row, rows)?.printed;
    const yes = inline
      ? null
      : (link?.yes ??
        t(act === "stop" ? "review.stopYes" : act === "change" ? "review.updateYes" : "review.addYes"));
    return (
      <div className={inline ? "space-y-2" : "bg-base-200 rounded-box space-y-2 p-3"} data-scan-act={act}>
        {!inline && (
          <h3 className="font-semibold">
            {link?.ask ??
              t(
                act === "stop"
                  ? "review.stopThis"
                  : act === "change"
                    ? "review.updateThis"
                    : "review.addThis",
              )}
          </h3>
        )}
        {stops ? (
          <div className="space-y-2" data-scan-row="unticked" data-scan-line={String(row.id)}>
            <p className="text-sm" data-scan-note="">
              <Named {...stops} />
            </p>
            {printed && (
              <SharedPiece
                name={`${row.id}-${SHOWN}`}
                printed={printed}
                piece={strips[`${row.id}-${SHOWN}`]}
                onFix={() => openRow(row.id, focusOf(row))}
                disabled={saving}
              />
            )}
            <Message tone="error">{refusedOf(row.id) ?? ""}</Message>
          </div>
        ) : (
          <ul>
            {item(row, tagOf(row), true, {
              card: true,
              apartNow,
              yes: compact ? undefined : yes,
            })}
          </ul>
        )}
        {(compact || stops) && (
          <CardAnswers
            yes={yes}
            disabled={saving}
            onYes={() => yesTo(row)}
            onLeaveOut={() => leaveOut(row.id)}
          />
        )}
      </div>
    );
  };
  /** One photo's card. `checked`: put back from its line under "Checked", and folded again from there. */
  const cardItem = (row: ReviewRow<Key>, checked = false) =>
    cards && (
      <CardItem
        key={row.id}
        row={row}
        fields={fields}
        words={words}
        cards={cards}
        error={refusedOf(row.id)}
        disabled={saving}
        {...(checked && {
          reopens: cardBack === row.id && row.asked?.length === 1 ? row.asked[0] : undefined,
          onFold: () => setCardBack(null),
        })}
        ref={(hand) => {
          if (hand) cardHands.current.set(row.id, hand);
          return () => void cardHands.current.delete(row.id);
        }}
        onEdit={(key, value) =>
          setRows((now) =>
            editRow(now, row.id, key, value, rules, accept).map((each) =>
              each.id === row.id ? { ...each, typed: undefined } : each,
            ),
          )
        }
        onGone={gone}
        onTyping={(is) => setTypedIn(is ? row.id : null)}
        onDraft={onDraft}
        onBlocked={(key, is) =>
          setBlocked((now) => {
            const mark = `${row.id}:${key}`;
            return is ? (now.includes(mark) ? now : [...now, mark]) : now.filter((one) => one !== mark);
          })
        }
      />
    );
  /** A checked card: its name, its time and its numbers in a line, or put back whole by "Change". */
  const cardAnswered = (row: ReviewRow<Key>) => {
    if (!cards) return null;
    if (cardIsBack(row))
      return (
        <div className="py-1.5" data-scan-look={cardOpen(row) ? "" : undefined}>
          <ul>{cardItem(row, true)}</ul>
        </div>
      );
    return (
      <div className="flex items-end gap-2 py-1.5" data-scan-card-line={String(row.id)}>
        <div className="min-w-0 grow">
          <p>
            <span className="me-2 font-medium">{words.summary(row.values)}</span>
            <span className="text-muted text-sm">{cards.when(row)}</span>
          </p>
          <p className="text-muted text-sm">{cards.line(row)}</p>
          <Message tone="error">{refusedOf(row.id) ?? ""}</Message>
        </div>
        <ChangeTap
          says={`${words.summary(row.values)}, ${cards.line(row)}`}
          disabled={saving}
          onPress={() => {
            // What the one put back before holds is taken first; a number it refuses keeps it open.
            const no = takeBoxes();
            if (no) return askCard(no);
            setCardBack(row.id);
          }}
        />
      </div>
    );
  };
  const waiting = forDay(rows).length > 0 || dayBlank(rows);
  /** While a row waits for the day, or nothing is to add yet: the primary goes on to what is left to check. */
  const leads =
    toLook > 0 &&
    (one
      ? neededAsk(rows[0]) !== undefined && !(update && !update.changes.length)
      : waiting || (!taken.length && !saveNone));
  /** Nothing to add and nothing to ask: the primary closes the check, unless the page itself is there to save. */
  const ends = sectioned && !toLook && !taken.length && !waiting && !saveNone;
  const countButton = (
    <Button
      variant="outlined"
      className="me-auto shrink-0 max-[22rem]:px-2.5"
      data-scan-need-look={String(toLook)}
      onClick={toNextLook}
    >
      {t("review.toCheck", { count: toLook })}
    </Button>
  );
  /** The page's day, where it names none. */
  const dayPick = day && (
    <div ref={dayRoot} data-scan-day={picked} inert={saving}>
      <InlineCalendars>
        <DayField
          // Shown anew once the offered day is tapped, and where it opens in Checked: it holds the day that stands.
          key={turns}
          label={day.label}
          name="scan-day"
          defaultValue={picked || null}
          required
          onChange={(next) => {
            pickDay(next);
            // Under the card or over it the field stays where it is: only the card would go on under the typing.
            if (current?.key === "day") isTyping("day", !!next);
          }}
        />
      </InlineCalendars>
      {day.offer && (
        <div className="space-y-1 pt-2 pb-1 text-sm" data-scan-ask-day="">
          <p>{day.offer.said}</p>
          <p className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={saving}
              pressed={picked === day.offer.value}
              data-scan-offer-day={day.offer.value}
              onClick={() => {
                // Pressed again, it takes the day back, as a chip does: its rows are as they opened.
                setTurns((now) => now + 1);
                if (picked === day.offer!.value) {
                  const key = day.settles;
                  // The day typed or kept before the offer is the page's again; with none, none is.
                  if (before) pickDay(before);
                  else {
                    setPicked("");
                    if (key) setRows((now) => takeBackAll(now, dayRows, key, rules));
                  }
                  return;
                }
                setBefore(picked);
                isTyping("day", false);
                pickDay(day.offer!.value);
              }}
            >
              {day.offer.label}
            </Button>
          </p>
        </div>
      )}
    </div>
  );
  /** Under a day typed on its card: it is that day, and the card goes on. */
  const takeDayButton = (key: string) => (
    <p className="flex justify-end">
      <Button variant="outlined" disabled={saving} data-scan-use-day="" onClick={() => void takeDay(key)}>
        {t("review.useThis")}
      </Button>
    </p>
  );
  /** The page's day answered, as a line that opens to its field. */
  const dayLine = day && (
    <div className="py-1.5" data-scan-look={dayAsks ? "" : undefined}>
      {picked && (
        <div className="flex items-center gap-2">
          <span className={`${LINE} min-w-0 grow items-start`}>
            <span className="text-muted text-sm">{day.label}</span>
            <span>{groups?.title(picked) ?? picked}</span>
          </span>
          <ChangeTap
            says={day.label}
            open={again === "day"}
            disabled={saving}
            onPress={() => void (again === "day" ? takeDay("day") : goAgain("day"))}
          />
        </div>
      )}
      {(again === "day" || !picked) && dayPick}
      {again === "day" && picked && takeDayButton(PAGE_DAY)}
    </div>
  );
  /** A day the page names and nobody proved, asked once for all its rows. */
  const dayQuestion = (group: Doubted) => {
    if (!groups?.confirm) return null;
    const own = byId(group.ids).filter((row) => row.doubt !== "past" && !isMissed(row));
    const now = own[0]?.values[by!] ?? group.key;
    const back = byId(group.here).filter(cameBack);
    const waiting = headAsks(group);
    const thing = `confirm-${group.key}`;
    const asks = groups.confirm(
      group.key,
      own.map((row) => row.values),
      confirmed.length === 1 && keys.length === 1,
    );
    return (
      <div className="py-1.5" data-scan-look={waiting ? "" : undefined} data-scan-day-of={now}>
        <StripQuestion
          name={`day-${group.key}`}
          asked={{
            ask: asks.ask,
            label: asks.label,
            quoted: true,
            only: true,
            answers: [
              { value: group.key, label: asks.yes },
              { value: OTHER_DAY, label: asks.other },
            ],
          }}
          title={asks.title}
          value={groups.title(now)}
          open={waiting || again === thing || typing.includes(thing)}
          disabled={saving}
          onAnswer={({ value }) => {
            if (value === OTHER_DAY) {
              setOtherDays((now) => [...now.filter((one) => one !== group.key), group.key]);
              return unsayDay(group);
            }
            setOtherDays((now) => now.filter((one) => one !== group.key));
            setAgain(null);
            isTyping(thing, false);
            sayDay(group, value);
          }}
          onOpen={() => void goAgain(thing)}
        />
        {/* Beside the question, not in it: it stays as it is while a day is typed and the question folds. */}
        {otherDays.includes(group.key) && (
          <div className="space-y-2 pt-2" inert={saving} data-scan-another={thing}>
            <InlineCalendars>
              <DayField
                label={asks.label}
                name={`scan-day-${group.key}`}
                defaultValue={null}
                required
                onChange={(day) => {
                  isTyping(thing, !!day);
                  if (!day) return unsayDay(group);
                  setAgain(null);
                  sayDay(group, day);
                }}
              />
            </InlineCalendars>
            {typing.includes(thing) && takeDayButton(thing)}
          </div>
        )}
        {back.length > 0 && (
          <ul className="divide-base-300 divide-y" data-scan-came-back="">
            {back.map((row) => item(row, null, true))}
          </ul>
        )}
      </div>
    );
  };
  /** Whose value is asked, in a line. */
  const namesOf = (own: readonly ReviewRow<Key>[]) =>
    own
      .map((row) => words.summary(row.values))
      .filter(Boolean)
      .join(", ");
  /**
   * What is asked over rows: on its card with their names, then as its answer over all its rows, in the page's order,
   * those answered one by one or named by hand since too, so none stands under another group's answer. Once every row
   * was named by hand there is nothing to ask, and the rows stand alone.
   */
  const overQuestion = (group: (typeof overs)[number], onCard: boolean) => {
    const own = checking.filter((row) => group.ids.includes(row.id) && inOver(row));
    // By the group as it was read: a row renamed since is asked nothing over it, and is still to be saved.
    const under = byId(group.ids).filter(
      (row) => checks.includes(row.id) && (isAnswered(row.id) || !rowNeeds(row)),
    );
    const list = !onCard && under.length > 0 && (
      <ul className="divide-base-300 divide-y">
        {under.map((row) =>
          isAnswered(row.id) ? (
            <li key={row.id} hidden={waitsAnew(`row-${row.id}`)} data-scan-answered-thing={`row-${row.id}`}>
              {thingAnswered(rowThing(row.id))}
            </li>
          ) : (
            checkItem(row, tagOf(row), true)
          ),
        )}
      </ul>
    );
    if (!over || !own.length) return list || null;
    const said = new Set(own.flatMap((row) => row.values[over.key] ?? []));
    const each = apiece.has(group.key);
    const answer = group.asked.answers.find(({ value }) => !each && said.has(value));
    const waiting = overAsks(group);
    const name = `over-${group.key}`;
    return (
      <section className="py-1.5" data-scan-over={group.key}>
        <div hidden={!onCard && waitsAnew(name)} data-scan-look={waiting ? "" : undefined}>
          <StripQuestion
            name={name}
            asked={rowAsked({ ...group.asked, opens: true }, name)}
            title={onCard ? namesOf(own) : undefined}
            value={each ? t("review.other") : (answer?.label ?? "")}
            open={waiting || again === name}
            disabled={saving}
            onAnswer={({ value }) => answerOver(group, value)}
            onOpen={() => void goAgain(name)}
          />
        </div>
        {list}
      </section>
    );
  };
  /** The lines over a list that hold its rows: they stand over the card until the rows are added. */
  const overList = sectioned && hasLines && (
    <div>
      {/* store-build: */}
      {seen && <ReviewSeen lines={seen.lines} changes={seen.changes} />}
      {/* store-build end */}
      <ReviewHeld kind="state" lines={linesOver.state} />
      <ReviewHeld kind="unread" lines={linesOver.unread} />
      {/* store-build: */}
      {ask && !ask.ids.length && (
        <ReviewAsk lines={ask.lines} rows={0} answer={null} disabled={saving} onAnswer={() => undefined} />
      )}
      {/* store-build end */}
      {linesOver.order && <ReviewHeld kind="order" />}
      <ReviewAside
        lines={linesOver.aside}
        waved={!!waved}
        disabled={saving}
        onNone={() => {
          // The open row keeps its boxes first.
          if (!rowClosed()) return;
          const next = waveAside(found, latest.current, rules);
          setRows(next.rows);
          setWaved(next.waved);
        }}
        onUndo={() => {
          if (!rowClosed()) return;
          if (waved) {
            setRows((now) => unwaveAside(now, waved));
            askAnew(waved.ids);
          }
          setWaved(null);
        }}
      />
    </div>
  );
  /** The one question asked over a list. */
  // store-build: const listQuestion = null;
  const listQuestion = ask && (
    <div data-scan-look={listAsks ? "" : undefined}>
      <ReviewAsk
        lines={ask.lines}
        rows={ask.ids.length}
        answer={askAnswer}
        disabled={saving}
        onAnswer={(answer) => {
          // The open row keeps its boxes first.
          if (!rowClosed()) return;
          setOneByOne(answer === "one");
          setRows(answerAsk(latest.current, rules, ask, answer));
        }}
      />
    </div>
  );
  // store-build end
  /** The same answered, in words that say it without the question, which "Change" has for a screen reader. */
  // store-build: const listAnswered = null;
  const listAnswered = ask && (
    <div className="flex items-center gap-2 py-1.5" data-scan-list-said={askAnswer ?? undefined}>
      <span className="min-w-0 grow">{t(askAnswer === "one" ? "review.askedOne" : "review.askedNo")}</span>
      <ChangeTap
        says={t("review.ask", { count: ask.lines.length })}
        disabled={saving}
        onPress={() => {
          if (!goAgain(null)) return;
          flushSync(close);
          setOneByOne(false);
          setRows(answerAsk(latest.current, rules, ask, null));
          askAnew(ask.ids);
        }}
      />
    </div>
  );
  // store-build end
  /** The days a date that reads two ways may be, the picked one pressed. */
  const headPicks = (group: Doubted, { picks }: ReviewQuestion, now?: string) => (
    <div className="flex flex-wrap gap-2" data-scan-ask-group="">
      {picks.map((pick) => (
        <Button
          key={pick.value}
          variant="outlined"
          className="bg-base-100 min-h-12"
          disabled={saving}
          pressed={now === pick.value}
          data-scan-pick-group={pick.value}
          onClick={() => {
            setAgain(null);
            answer(group, pick);
          }}
        >
          {pick.label}
        </Button>
      ))}
    </div>
  );
  /** A date that reads two ways, asked on its card for all its rows. */
  const headCard = (group: Doubted) => {
    const own = ownOf(group);
    const question = own[0] && groups?.ask?.(own[0].values);
    if (!question) return null;
    return (
      <section className="bg-base-200 rounded-box space-y-2 p-3" data-scan-dated="" data-scan-doubted="open">
        <p className="text-muted wrap-anywhere">{namesOf(own)}</p>
        <h3 className="font-semibold">{question.said}</h3>
        {headPicks(group, question)}
        <Button
          variant="ghost"
          className="min-h-12 px-2"
          disabled={saving}
          data-scan-leave-out=""
          onClick={() => {
            if (!rowClosed()) return;
            setRows((now) => own.reduce((all, { id }) => leaveRow(all, id, true), [...now]));
          }}
        >
          {t("review.leaveOut")}
        </Button>
      </section>
    );
  };
  /** The same answered: the date heads its rows, and "Change" offers the days again. */
  const headAnswered = (group: Doubted) => {
    const own = ownOf(group);
    const [first] = own;
    if (!by || !groups || !first) return null;
    const here = own.filter((row) => !queued(row.id));
    const waiting = own.some((row) => row.unsure.includes(by));
    const question = groups.ask?.(first.values);
    const alone = own.filter((row) => !clearBut(row, by, rules) && row.unsure.length > 0);
    // Until it is answered, the date as it was read: never a day nobody proved.
    const title = question && waiting ? question.title : groups.title(groups.of(first.values));
    return (
      <section
        data-scan-dated={waiting ? "" : groups.of(first.values)}
        data-scan-doubted={waiting ? "open" : "settled"}
        data-scan-look={headAsks(group) ? "" : undefined}
      >
        <h4 className="flex items-center gap-2 font-semibold">
          <span className="flex min-w-0 grow items-center gap-1">
            {waiting && <Doubt />}
            {title}
            {waiting && <span className="sr-only">{t("review.inDoubt")}</span>}
          </span>
          <span className="text-muted text-sm font-normal">{groups.count(own.length)}</span>
          {question && (
            <ChangeTap
              says={title}
              open={again === `head-${group.key}`}
              disabled={saving}
              onPress={() => void goAgain(again === `head-${group.key}` ? null : `head-${group.key}`)}
            />
          )}
        </h4>
        {question && (again === `head-${group.key}` || headAsks(group)) && (
          <div className="space-y-2 pb-2">
            <p className="text-sm">{question.said}</p>
            {headPicks(group, question, waiting ? undefined : first.values[by])}
          </div>
        )}
        <ul className="divide-base-300 divide-y">
          {/* A row with a doubt of its own shows its printed line, as any to look at. */}
          {here.map((row) => item(row, null, alone.includes(row), { inChecked: !alone.includes(row) }))}
        </ul>
      </section>
    );
  };
  /** The one thing to check, as its card shows it. */
  const thingCard = (thing: Thing) => {
    if (thing.kind === "day")
      return (
        <div className="bg-base-200 rounded-box space-y-2 p-3">
          <h3 className="font-semibold">{day?.ask ?? day?.label}</h3>
          {dayPick}
          {typing.includes("day") && takeDayButton(PAGE_DAY)}
        </div>
      );
    if (thing.kind === "confirm") return dayQuestion(thing.group);
    if (thing.kind === "head") return headCard(thing.group);
    if (thing.kind === "list") return listQuestion;
    if (thing.kind === "over") return overQuestion(thing.group, true);
    const row = rows.find(({ id }) => id === thing.id);
    if (!row) return null;
    if (thing.kind === "card") return <ul>{cardItem(row)}</ul>;
    if (open?.id === row.id) return <ul className="px-4">{item(row, tagOf(row))}</ul>;
    return asksAsItem(row) ? <ul>{checkItem(row)}</ul> : actCard(row);
  };
  /** The question the card is at: another one is a card anew. */
  const cardKey = (thing: Thing) => {
    if (thing.kind !== "row") return thing.key;
    const row = rows.find(({ id }) => id === thing.id);
    const at =
      open?.id === thing.id ? "open" : ((row && rowAsks(row)[0]?.key) ?? (row?.ticked ? "apart" : "yes"));
    return `${thing.key}-${at}-${tries[thing.id] ?? 0}`;
  };
  const changedLast = useRef(changed);
  const cardReturns = useRef(false);
  useLayoutEffect(() => {
    const was = changedLast.current;
    changedLast.current = changed;
    const at = changed ?? was;
    if (was === changed || !at) return;
    const root = scroller.current;
    const line = root?.querySelector(`[data-scan-answered-thing="${CSS.escape(at)}"]`);
    const part = root?.querySelector<HTMLElement>('[data-scan-part="to-check"]');
    if (root && line && part && was === null) {
      // The card goes from over the line tapped, which stays where it was as far as the page can scroll.
      part.hidden = false;
      const before = line.getBoundingClientRect().top;
      part.hidden = true;
      root.scrollTop += line.getBoundingClientRect().top - before;
    }
    if (part && changed === null) {
      part.scrollIntoView({ block: "nearest" });
      cardReturns.current = true;
    }
    line?.scrollIntoView({ block: "nearest" });
  }, [changed]);
  // The card is back: its question has the focus, but where the person went on to type.
  useEffect(() => {
    if (!cardReturns.current) return;
    cardReturns.current = false;
    const card = scroller.current?.querySelector("[data-scan-now]");
    const asks = card && questionOf(card);
    if (!asks || document.activeElement?.matches("input, textarea, [role=spinbutton]")) return;
    asks.tabIndex = -1;
    asks.focus({ preventScroll: true });
  }, [changed]);
  const cardAt = valueNow ? `value-${valueNow}` : current && cardKey(current);
  const [firstCard] = useState(cardAt);
  // What was tapped is gone and something else stands there: for a moment nothing in the review takes a tap.
  const asksNow = [
    cardAt,
    // A device's card stays as its next question takes the last one's place.
    ...(current?.kind === "card"
      ? cardAsks(rows).flatMap((ask) => (ask.row === current.id ? ask.key : []))
      : []),
    changed,
    ...things.filter(({ key }) => answered.includes(key) && asking.includes(key)).map(cardKey),
  ].join();
  const [guardsFor, setGuardsFor] = useState(asksNow);
  const [guarded, setGuarded] = useState(false);
  if (guardsFor !== asksNow) {
    setGuardsFor(asksNow);
    setGuarded(true);
  }
  useEffect(() => {
    if (!guarded) return;
    const over = setTimeout(() => setGuarded(false), tapGuard.ms);
    return () => clearTimeout(over);
  }, [guarded, asksNow]);
  /** The same thing answered: a line with "Change", which opens it where it stands. */
  const thingAnswered = (thing: Thing) => {
    if (thing.kind === "day") return dayLine;
    if (thing.kind === "confirm") return dayQuestion(thing.group);
    if (thing.kind === "head") return headAnswered(thing.group);
    if (thing.kind === "list") {
      const under = byId(ask?.ids ?? []).filter(
        (row) => queued(row.id) && !isAnswered(row.id) && !rowNeeds(row),
      );
      return (
        <>
          {listAsks ? listQuestion : listAnswered}
          {!listAsks && under.length > 0 && (
            <ul className="divide-base-300 divide-y">
              {under.map((row) => item(row, tagOf(row), false, { inChecked: true }))}
            </ul>
          )}
        </>
      );
    }
    if (thing.kind === "over") return overQuestion(thing.group, false);
    const row = rows.find(({ id }) => id === thing.id);
    if (!row) return null;
    if (thing.kind === "card") return cardAnswered(row);
    // Turned back to a question, it asks here, one at a time as on the card.
    const asks = open?.id !== row.id && (wantsYes(row) || rowAsks(row).length > 0 || looksApart(row));
    if (!asks) return <ul>{item({ ...row, checked: undefined }, tagOf(row), false, { inChecked: true })}</ul>;
    return (
      <CheckCard key={cardKey(thing)} first={false} anew>
        <div className="py-1.5">{asksAsItem(row) ? <ul>{checkItem(row)}</ul> : actCard(row)}</div>
      </CheckCard>
    );
  };
  /** A group with every row named by hand: nothing is asked over it any more, so it has no line. */
  const isBare = (group: (typeof overs)[number]) =>
    !rows.some((row) => group.ids.includes(row.id) && inOver(row));
  /** The group a thing stands with: the answered question's own, or the one its row was asked under. */
  const blockOf = (thing: Thing) =>
    overs.find(
      (group) =>
        (isBare(group) || answered.includes(`over-${group.key}`)) &&
        (thing.kind === "over"
          ? thing.group.key === group.key
          : thing.kind === "row" && checks.includes(thing.id) && group.ids.includes(thing.id)),
    );
  /**
   * What was answered, the newest on top: a question over rows and all of them are one block, where its newest is. A
   * group with no line comes first, in the page's order: under another's block its rows would read as that one's.
   */
  const answeredList = () => {
    const seen = new Set<string>();
    const all = answered.flatMap((key) => {
      const thing = things.find((one) => one.key === key);
      if (!thing) return [];
      const group = blockOf(thing);
      const block: Thing = group ? { key: `over-${group.key}`, kind: "over", group } : thing;
      if (seen.has(block.key)) return [];
      seen.add(block.key);
      return [{ thing: block, isBlock: !!group, bareAt: group && isBare(group) ? overs.indexOf(group) : -1 }];
    });
    const list = [
      ...all.filter(({ bareAt }) => bareAt >= 0).sort((a, b) => a.bareAt - b.bareAt),
      ...all.filter(({ bareAt }) => bareAt < 0),
    ];
    return list.map(({ thing, isBlock }, at) => {
      const [before, after] = [list[at - 1], list[at + 1]];
      return (
        <li
          key={thing.key}
          className={[
            // A block is parted by room, two lone things by a line.
            before && (isBlock || before.isBlock) && "mt-3",
            after && !isBlock && !after.isBlock && "border-base-300 border-b",
          ]
            .filter(Boolean)
            .join(" ")}
          hidden={isBehind(thing) || (!isBlock && waitsAnew(thing.key))}
          data-scan-answered-thing={thing.key}
        >
          {thingAnswered(thing)}
        </li>
      );
    });
  };
  // The last card is gone with the button tapped: the focus goes to what was answered.
  const checkedHead = useRef<HTMLHeadingElement>(null);
  const hadCard = useRef(!!cardAt);
  useEffect(() => {
    if (hadCard.current && !cardAt && document.activeElement === document.body)
      (
        checkedHead.current ?? scroller.current?.querySelector<HTMLElement>("[data-scan-table] button")
      )?.focus({ preventScroll: true });
    hadCard.current = !!cardAt;
  }, [cardAt]);
  /**
   * Where a kind's rows stand first: what stands beside its heading is there, once. Over the card while that has
   * rows of it to come, and under "Checked" once each was answered and one is ticked.
   */
  const firstAt = (key: string) => {
    if (sections.some((section) => section.key === key && section.rows.length > 0)) return "ticked";
    const own = rows.filter((row) => queued(row.id) && groups?.of(row.values) === key);
    if (own.some(({ id }) => !isAnswered(id))) return "to-check";
    return own.some(({ ticked }) => ticked) ? "checked" : "others";
  };
  /** A choice about rows of a kind of which none was read clearly, in a line with the kind's name. */
  const choicesAt = (part: "to-check" | "checked") =>
    whole?.after &&
    keys
      .filter((key) => firstAt(key) === part)
      .flatMap((key) => {
        // Under the rows it is about it says the kind itself, in from their ticks: a heading would open a section.
        if (part === "checked") {
          const choice = whole.after!(key, true);
          return choice
            ? [
                <div key={key} className="ps-9 pt-1" data-scan-choice={key}>
                  {choice}
                </div>,
              ]
            : [];
        }
        const choice = whole.after!(key);
        return choice
          ? [
              <div
                key={key}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-4"
                data-scan-choice={key}
              >
                <span className="font-semibold">{groups!.title(key)}</span>
                {choice}
              </div>,
            ]
          : [];
      });
  const thingsToCheck = (
    <>
      {current && cardAt && (
        <CheckPart
          name={cardAt}
          first={cardAt === firstCard}
          aside={changed !== null}
          done={checkedThings.length}
          left={asking.filter((key) => !answered.includes(key)).length}
        >
          {thingCard(current)}
        </CheckPart>
      )}
      {checkedThings.length > 0 && (
        <CheckedPart
          head={checkedHead}
          foot={choicesAt("checked")}
          hidden={checkedThings.every(({ key }) => waitsAnew(key))}
        >
          {answeredList()}
        </CheckedPart>
      )}
    </>
  );
  /** Cards nothing is asked of: over the card those read as the check opened, under it one that was still read then. */
  const cardsAtRest = (first: boolean) => {
    const own = things.filter(
      (thing) =>
        thing.kind === "card" &&
        !asking.includes(thing.key) &&
        !answered.includes(thing.key) &&
        cardsFirst.includes(thing.id) === first,
    );
    return (
      own.length > 0 && (
        <ul className={`space-y-3 pb-2 ${first ? "" : "pt-2"}`} data-scan-cards={first ? "clear" : "later"}>
          {own
            .flatMap((thing) => (thing.kind === "card" ? rows.filter(({ id }) => id === thing.id) : []))
            .map((row) => cardItem(row))}
        </ul>
      )
    );
  };
  /** Over one record's lines: its name as far as it is sure, and how many of its values are to check. */
  const [record] = rows;
  /** The names of what is asked after the card that shows, as many as a line takes. */
  const nextAsked = () => {
    const after = valueThings.filter((key) => key !== valueNow && record?.unsure.includes(key));
    const names = after.map((key) => questions.find((one) => one.key === key)?.label ?? key);
    const count = names.length - NEXT_NAMES;
    if (!names.length) return null;
    return count > 0
      ? t("review.nextMore", { names: names.slice(0, NEXT_NAMES).join(", "), count })
      : t("review.next", { names: names.join(", ") });
  };
  const checkedShown = checkedValues.filter((key) => !inTable(key));
  /** One record's has a table of values: folded or not, it is there. */
  const hasTable =
    !!record &&
    [...(Object.keys(record.values) as Key[]), ...valueThings].some((key) => one?.table?.holds(record, key));
  /** The value asked about in its line of the table. */
  const askedThere = reopened !== null && inTable(reopened) ? reopened : null;
  const table = hasTable && one?.table && (
    <TablePart
      show={one.table.show}
      row={record}
      open={tableOpen}
      onToggle={() => {
        if (!rowClosed()) return;
        takeTable();
        // A line asked about there goes with it; one that waits is the card's again.
        if (askedThere !== null) setReopened(null);
        setTableOpen(!tableOpen);
      }}
      asked={askedThere}
      onAsk={(key) => {
        if (!rowClosed()) return;
        takeTable();
        if (!record.unsure.includes(key)) holdTyped(`${record.id}-${key}`, "");
        setReopened(key);
      }}
      disabled={saving}
    >
      {question(askedThere)}
    </TablePart>
  );
  const recordLead = record && [
    record.unsure.includes(rules.name) ? "" : words.summary(standingValues(record)),
    toCheck > 0 && (
      <span key="count" className="whitespace-nowrap" data-scan-to-check={String(toCheck)}>
        {t("review.toCheck", { count: toCheck })}
      </span>
    ),
  ];
  /** A kind of one row says what it is by its icon: no heading, but for what stands beside one. */
  const bare = (key: string) =>
    !!whole &&
    !!compact?.icon &&
    !whole.after?.(key) &&
    rows.filter((row) => groups?.of(row.values) === key).length === 1;
  /** With no heading to part it from the kind before it, a line does, as between two rows. */
  const parted = (key: string, at: number) => (at > 0 && bare(key) ? "border-base-300 border-t" : undefined);
  /** The choice about a kind's rows, its last line and in from their ticks: over them it would read as "tick all". */
  const afterRows = (key: string, part: "ticked" | "others") => {
    const choice = firstAt(key) === part && whole?.after?.(key);
    return choice && <div className="ps-9 pb-2">{choice}</div>;
  };
  /** A section's rows under the headings of their kinds. */
  const kindRows = (rows: readonly ReviewRow<Key>[]) =>
    kindsOf(rows).map((kind, at) => (
      <section
        key={kind.key}
        className={parted(kind.key, at)}
        data-scan-group={kind.key}
        aria-label={groups!.title(kind.key)}
      >
        {!bare(kind.key) && (
          <h4 className="bg-base-200 -mx-4 flex items-baseline justify-between gap-2 px-4 py-2 font-semibold">
            <span className="flex min-w-0 flex-wrap items-center gap-2">{groups!.title(kind.key)}</span>
            {/* Its title has the section's count: here only what was ticked since. */}
            {kind.rows.some((row) => row.ticked) && (
              <span className="text-muted shrink-0 text-sm font-normal whitespace-nowrap">
                {groups!.count(kind.rows.filter((row) => row.ticked).length)}
              </span>
            )}
          </h4>
        )}
        <ul className="divide-base-300 divide-y">{kind.rows.map((row) => item(row, null, true))}</ul>
        {afterRows(kind.key, "others")}
      </section>
    ));
  /**
   * The last thing under the rows it takes, as "Tick all" is: under those read clearly, or under their kind's
   * heading (`sayAllUnder`).
   */
  const sayAllRow = apart && ((sharesApart && sharing.length > 0) || allSaid) && (
    <div className="flex items-center gap-3 py-3" data-scan-shared="">
      {allSaid && (
        <span className="text-muted min-w-0 grow text-sm" role="status">
          {apart.allRight(saidThere(rows).length)}
        </span>
      )}
      {/* One button in one place, so the focus stays on what takes the tap back. */}
      <Button
        key="say-all"
        {...(allSaid ? { size: "sm" as const } : { icon: CheckCheck })}
        className={allSaid ? "min-h-11" : "w-full"}
        disabled={saving}
        data-scan-say-all={allSaid ? "off" : "on"}
        onClick={sayAll}
      >
        {allSaid ? kit("kit.undo") : apart.all(sharing.length)}
      </Button>
    </div>
  );
  const sayAllUnder =
    whole && groups
      ? sections.find(({ rows: own }) =>
          own.some((row) => sharing.includes(row) || saidAll.some(({ id }) => id === row.id)),
        )?.key
      : undefined;
  /** With nothing read clearly, the rows it takes stand among what was checked. */
  const sayAllFirst = !!whole || sure.length > 0 || !things.length;
  const sureRows = (
    <>
      {sure.length > 0 && (
        <h3 className="pt-4 pb-1 font-semibold" data-scan-part="ticked">
          {t("review.clearly", { count: sure.length })}
        </h3>
      )}
      {sections.map((section, at) => (
        <section
          key={section.key}
          className={parted(section.key, at)}
          data-scan-group={groups && split ? section.key : undefined}
          aria-label={whole && groups ? groups.title(section.key) : undefined}
        >
          {groups && split && !bare(section.key) && (
            <h4 className="bg-base-200 -mx-4 flex items-baseline justify-between gap-2 px-4 py-2 font-semibold">
              <span className="flex min-w-0 flex-wrap items-center gap-2">{groups.title(section.key)}</span>
              <span className="text-muted shrink-0 text-sm font-normal whitespace-nowrap">
                {groups.count(
                  whole
                    ? section.rows.filter((row) => row.ticked).length
                    : rows.filter((row) => !folds(row) && row.ticked && groups.of(row.values) === section.key)
                        .length || section.rows.length,
                )}
              </span>
            </h4>
          )}
          <ul className="divide-base-300 divide-y">{section.rows.map((row) => item(row))}</ul>
          {sayAllUnder === section.key && sayAllRow}
          {afterRows(section.key, "ticked")}
        </section>
      ))}
    </>
  );

  return (
    // The focus opens on the check itself, which its title names: on "Read as", or on the list of rows where
    // there is none, a ring said something was chosen.
    <ScanDialog titleId={titleId} data-scan-review="" ownFocus onCancel={cancel}>
      <div className="mx-auto flex h-full max-w-2xl flex-col">
        <div className="relative space-y-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2">
          <h2 id={titleId} className={`text-lg font-semibold ${cards ? "flex items-baseline gap-2" : ""}`}>
            <span className={cards ? "min-w-0 grow" : undefined}>
              {words.title}
              {cards && toCheck > 0 && (
                <span
                  className="text-muted text-sm font-normal whitespace-nowrap"
                  data-scan-to-check={String(toCheck)}
                >
                  {` · ${t("review.toCheck", { count: toCheck })}`}
                </span>
              )}
            </span>
            {cards?.aside && <span className="text-muted text-sm font-normal">{cards.aside}</span>}
            {step && (
              <span className="text-muted ms-2 text-sm font-normal" data-scan-step="">
                {t("review.step", step)}
              </span>
            )}
          </h2>
          {!cards && update?.line !== null && (!one?.questions || recordLead?.some(Boolean)) && (
            <p className="text-muted text-sm" data-scan-lead="">
              {one?.questions ? (
                <>
                  {recordLead?.[0]}
                  {recordLead?.[0] && recordLead[1] && " · "}
                  {recordLead?.[1]}
                </>
              ) : (
                (update?.line ??
                one?.line ??
                (typeof words.lead === "function" ? words.lead(rows) : words.lead) ??
                t("review.found", { count: rows.length }))
              )}
              {pages && ` ${pagesSaid(pages, t)}`}
            </p>
          )}
          {/* Off while a Save is on its way: what it shows is what that Save took. */}
          {extra && (
            <fieldset disabled={saving} className="contents">
              {extra}
            </fieldset>
          )}
          {/* What has scrolled up under the head fades there, as it does at the foot. A line pinned there stays clear. */}
          <div
            aria-hidden="true"
            className={`from-base-100 pointer-events-none absolute inset-x-0 top-full z-1 h-5 bg-linear-to-b to-transparent ${scrolled ? "" : "opacity-0"}`}
          />
        </div>
        {/* Its scroll padding is the fade's height: a card brought to the top stands clear of it. */}
        <div
          ref={scroller}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
          className={`min-h-0 grow scroll-pt-5 overflow-y-auto px-4 ${guarded ? "*:pointer-events-none" : ""}`}
          data-scan-scroll=""
        >
          {first && (
            <fieldset disabled={saving} className="min-w-0">
              {first}
            </fieldset>
          )}
          {whole && overList}
          {sectioned && (
            <>
              {sureRows}
              {stays.size > 0 && (
                <ul className="divide-base-300 border-base-300 divide-y border-t" data-scan-part="stays">
                  {rows.filter(({ id }) => stays.has(id)).map((row) => item(row, tagOf(row), true))}
                </ul>
              )}
              {sayAllUnder === undefined && sayAllFirst && sayAllRow}
              {choicesAt("to-check")}
              {!whole && overList}
              {dayStands && <div className="pt-4">{dayPick}</div>}
              {thingsToCheck}
              {!sayAllFirst && sayAllRow}
              {others.length > 0 && (
                <details
                  ref={othersIn}
                  open={othersOpen || undefined}
                  className="border-base-300 mt-4 border-t py-2 [&_[data-doubt-mark]]:text-muted"
                  data-scan-part="others"
                >
                  <summary className="text-muted min-h-11 cursor-pointer py-2.5 text-sm">
                    {t("review.others", { count: others.length })}
                  </summary>
                  {plain.length > 0 && words.reason && (
                    <p className="text-muted pb-1 text-sm" data-scan-reason="">
                      {words.reason}
                    </p>
                  )}
                  {whole ? (
                    kindRows(others)
                  ) : (
                    <ul className="divide-base-300 divide-y">
                      {others.map((row) => item(row, isMissed(row) ? missedTag(row) : tagOf(row), true))}
                    </ul>
                  )}
                </details>
              )}
            </>
          )}
          {one && (
            <div data-scan-asks={questions.length ? "" : undefined}>
              {/* A row open to fix is all boxes: a value found for it stands over it meanwhile. */}
              {open && foundValues.length > 0 && (
                <div className="space-y-3 pt-1">{foundValues.map(({ key }) => question(key))}</div>
              )}
              <ul>{rows.map((row) => item(row))}</ul>
              {valueNow && cardAt && (
                <CheckPart
                  name={cardAt}
                  first={cardAt === firstCard}
                  aside={changed !== null}
                  done={checkedValues.length}
                  left={valueThings.length - checkedValues.length}
                  next={nextAsked()}
                >
                  {/* Asked in the table, it stands there: one card for one value. */}
                  {question(askedThere === valueNow ? null : valueNow)}
                </CheckPart>
              )}
              {checkedShown.length > 0 && (
                <CheckedPart head={checkedHead}>
                  {checkedShown.map((key) => (
                    <li
                      key={key}
                      className="border-base-300 border-b last:border-b-0"
                      data-scan-answered-thing={`value-${key}`}
                    >
                      {question(key)}
                    </li>
                  ))}
                </CheckedPart>
              )}
              {table && (
                <div className="border-base-300 border-t" data-scan-table="">
                  {record &&
                    one?.table?.off
                      ?.gone(record)
                      .map(({ key, said }) => (
                        <ScanRowGone
                          key={key}
                          said={said}
                          onUndo={() => putBack(key)}
                          data-scan-taken-off=""
                        />
                      ))}
                  {table}
                </div>
              )}
            </div>
          )}
          {one?.more?.line && elsewhere > 0 && (
            <p className="text-muted pb-2 text-sm" data-scan-elsewhere={String(elsewhere)}>
              {one.more.line(elsewhere)}
            </p>
          )}
          {one?.more?.also && (
            <p className="text-muted pb-2 text-sm" data-scan-left-out="">
              {one.more.also}
            </p>
          )}
          {/* At the end of the fields, never in the foot: every check's foot is Cancel, Skip and the primary. */}
          {(one?.more || update?.addNew) && (
            <p className="flex flex-wrap gap-2 pb-2">
              {update?.addNew && (
                <Button disabled={saving || !taken.length} data-scan-add-new="" onClick={addNew}>
                  {update.addNew}
                </Button>
              )}
              {one?.more && (
                <Button disabled={saving} data-scan-more="" onClick={() => toFullForm()}>
                  {one.more.label}
                </Button>
              )}
            </p>
          )}
          {cards?.removed && (
            <p role="status" className="flex items-center gap-3 pb-2 text-sm" data-scan-card-removed="">
              <span className="min-w-0 grow">{cards.removed.said}</span>
              <Button size="sm" className="min-h-11" disabled={saving} onClick={cards.removed.onUndo}>
                {cards.removed.undo}
              </Button>
            </p>
          )}
          {cards && (
            <>
              {cardsAtRest(true)}
              {thingsToCheck}
              {cardsAtRest(false)}
            </>
          )}
          {about && (
            // Off while a Save is on its way: what it shows is what that Save took.
            <fieldset disabled={saving} className="min-w-0 pt-4" data-scan-about="">
              {about}
            </fieldset>
          )}
          {folded.length > 0 && words.hereMore && (
            <details className="border-base-300 border-t py-2" open={allHere || undefined} data-scan-here="">
              <summary className="text-muted min-h-11 cursor-pointer py-2.5 text-sm">
                {words.hereMore(folded.length)}
              </summary>
              <ul className="divide-base-300 divide-y">{folded.map((row) => item(row))}</ul>
            </details>
          )}
          {readAs && (
            <ReadAsLine
              as={readAs.as}
              ways={readAs.ways}
              disabled={saving}
              onChange={(as) => {
                if (out.current || as === readAs.as || rowStays()) return;
                flushSync(close);
                handOver();
                // With nobody keeping them, rows the person has worked on go with the choice.
                if (!keep && (earlier || isTouched(latest.current, opened))) readAs.onLeave?.(asLeft());
                readAs.onChange(as);
              }}
            />
          )}
        </div>
        <div className="relative space-y-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* What scrolls under the foot fades there, so a list cut off reads as one that goes on. */}
          <div
            aria-hidden="true"
            className="from-base-100 pointer-events-none absolute inset-x-0 bottom-full mb-0! h-5 bg-linear-to-t to-transparent"
          />
          <Message tone="error">{refused && !refused.at.length ? refused.message : ""}</Message>
          {/* The day comes first: said on a line of its own, where the eye goes for the button. */}
          {dayHolds && (
            <p className="text-muted text-end text-sm" data-scan-pick-day="">
              {t("review.pickDay")}
            </p>
          )}
          {(!one || one.questions) && toLook > 0 && !leads && <div className="flex">{countButton}</div>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {toLook > 0 && one && !one.questions && (
              <Badge tone="warning" className="me-auto" data-scan-need-look={String(toLook)}>
                {t("review.needLook", { count: toLook })}
              </Badge>
            )}
            {/* Said where its values are many and what was asked of them is done: the count's place, once it is at none. */}
            {hasTable && toLook === 0 && checkedValues.length > 0 && (
              <Badge tone="success" className="me-auto" data-scan-all-checked="">
                {t("review.allChecked")}
              </Badge>
            )}
            {/* Too wide for one line with the count, the buttons go under it together: never one alone. */}
            <div className="ms-auto flex flex-wrap justify-end gap-2" data-scan-foot="">
              {/* Every row here already, or a label with nothing new: nothing to add, and the one button says so. */}
              {((!(allHere && !taken.length) && !ends) || !!saveNone || closeOnly) &&
                !(update && !update.changes.length && !instead) && (
                  <Button disabled={saving} className={NARROW} onClick={cancel}>
                    {closeOnly ? kit("kit.close") : t("cancel")}
                  </Button>
                )}
              {onSkip && (
                <Button disabled={saving} className={NARROW} data-scan-skip="" onClick={skip}>
                  {t("review.skip")}
                </Button>
              )}
              {cards?.another && (
                <Button
                  // A refused value lives only in its box: leaving now would lose it, and the old number would stand.
                  disabled={saving || blocked.length > 0}
                  className={NARROW}
                  data-scan-another=""
                  onClick={() => {
                    if (out.current) return;
                    // A number typed and not taken yet goes with the rest; one the row refuses is mended first.
                    const no = takeBoxes();
                    if (no) return askCard(no);
                    handOver();
                    cards.another?.onPress();
                  }}
                >
                  {cards.another.label}
                </Button>
              )}
              {closeOnly ? null : instead && !leads ? (
                <Leaving value={leaveTo}>{instead}</Leaving>
              ) : (
                <Button
                  variant="primary"
                  // A page with no day of its own is added once its day is picked; rows that have theirs don't wait.
                  disabled={
                    !leads &&
                    !ends &&
                    (cardsWaitIn(rows) ||
                      (!taken.length && !allHere && !saveNone && neededAsk(rows[0]) === undefined) ||
                      (!!day && !picked && taken.some(({ id }) => !day.settles || dayRows.has(id))))
                  }
                  data-scan-leads={leads ? "" : undefined}
                  busy={saving}
                  className={NARROW}
                  data-scan-save=""
                  data-scan-update={update?.changes.length ? "" : undefined}
                  onClick={() =>
                    leads
                      ? waiting
                        ? toDay()
                        : toNextLook()
                      : update
                        ? update.changes.length
                          ? void saveUpdate()
                          : cancel()
                        : taken.length || saveNone || neededAsk(rows[0]) !== undefined
                          ? void submit()
                          : cancel()
                  }
                >
                  {leads
                    ? t("review.toCheck", { count: toLook })
                    : update
                      ? update.changes.length
                        ? update.label
                        : t("review.done")
                      : taken.length
                        ? words.add(
                            taken.length,
                            taken.filter((row) => row.as === "update").length,
                            taken,
                            standing,
                          )
                        : (saveNone ?? t(allHere || ends ? "review.done" : "review.save"))}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={leaving}
        // With a caller that keeps the rows it is asked only over words no box can keep: those alone go.
        title={t(keep ? "review.leaveTimeTitle" : "review.leaveTitle")}
        message={t(keep ? "review.leaveTimeMessage" : "review.leaveMessage")}
        confirmLabel={t("review.leave")}
        cancelLabel={t("review.stay")}
        onConfirm={leave}
        onClose={() => setLeaving(false)}
      />
    </ScanDialog>
  );
}

const HERE_BADGE = (here: Here, t: (key: "review.here") => string, other?: string) =>
  here === "other" && other ? other : t("review.here");

/** The one row open as boxes. */
type Open<Key extends string> = {
  id: number;
  /** The box that takes the cursor as it opens. */
  focus: Key;
  /** What each box holds, where it differs from the row. */
  draft: Partial<Record<Key, string>>;
  /** What a control over a box still has to do to its words. */
  late?: Partial<Record<Key, Late>>;
};

/** What either form of a row at rest is given. */
type ItemProps<Key extends string> = {
  row: ReviewRow<Key>;
  fields: readonly ReviewField<Key>[];
  rules: ReviewRules<Key>;
  words: ReviewWords<Key>;
  /** What else can be done with the record the group has (`ReviewOne.beside`). */
  beside?: ReactNode;
  error?: string;
  /** It is on the card that asks about it: no tick of its own. */
  card?: boolean;
  /** Its card's answers in the full form: they stand with "Add as a new one", the yes first, "Leave out" last. */
  yes?: string | null;
  onYes?: () => void;
  onLeaveOut?: () => void;
  /** The heading a row stands away from (its date), said on the row. */
  tag: string | null;
  /** That heading is the row's own value in doubt (its day): the mark stands on it, and says what to check. */
  tagDoubt?: boolean;
  /** It is to be looked at: the printed line shows at rest. A ticked row keeps it for the tap that opens it. */
  look?: boolean;
  /** The short form in one line, where its kind has the words for it (`ReviewCompact.short`). */
  line?: boolean;
  /** It needs a look: the foot's count comes to it. */
  toLook?: boolean;
  /** Its one doubt is asked once for the page (the day): the row carries no badge for it. */
  aside?: boolean;
  /** A tap on a line: the row opens, the cursor in that field's box. */
  onOpen: (key: Key) => void;
  onTick: () => void;
  /** The short form's: what it shows. */
  compact: ReviewCompact<Key>;
  one?: ReviewOne<Key>;
  /** One record's that asks about its values: what stands in a value's place, null for its plain line. */
  question?: (key: Key) => ReactNode;
  /** One record's: the values to check, which stand under it on their card or under "Checked". */
  apartFrom?: readonly Key[];
  /** One record's: a name picked under its own, which is on no list. */
  onPick: (name: string) => void;
  /** A list's row: what it would change in the entry the group has, where its kind says. */
  update?: ReviewRowUpdate<Key> | null;
  /** "Add as a new one", and back ("Update the one you have"). */
  onAs?: () => void;
  /** What saving it will do beyond its fields (`ReviewWords.note`). */
  note?: ReactNode;
  /** What it will do to an entry, said short (`ReviewWords.acted`). */
  acted?: { line: string | null; answer: string } | null;
  /**
   * What the row is asked where it stands (`asking`), or that it was said right: under the value the row's tick
   * doesn't stand for, or under the lines of an update.
   */
  rowAsk?: ReactNode;
  asking?: boolean;
  tickSays?: string | null;
  /** Its tick stops an entry the group has (`ReviewWords.acting`): it is named by that. */
  stops?: boolean;
  /** Its answer can be taken back: what that is, for a screen reader, and the tap. */
  change?: { says: string; onPress: () => void };
  saving?: boolean;
};

/**
 * The mark of a value read but not surely (`DoubtMark`): on the value itself, never a tick's green. Only seen:
 * what it stands in says the doubt in its own words (a line's name, a heading's hidden words).
 */
const Doubt = (data: { [key: `data-${string}`]: string | undefined }) => (
  <DoubtMark compact quiet {...data} />
);

/** In the place of a value the page didn't give: a tap adds it. */
function AddMark({ text }: { text: string }) {
  return (
    <span className="text-primary-ink inline-flex items-center gap-1 font-medium">
      <Plus aria-hidden="true" className="size-4 shrink-0" />
      {text}
    </span>
  );
}

/** What a row says of itself under its values: why it isn't ticked, or that it was checked. */
function badgesOf<Key extends string>(
  row: ReviewRow<Key>,
  tickable: boolean,
  pointed: boolean,
  /** One record: that it is here already is said over its name. */
  alone: boolean,
  /** Its one doubt is asked once for the page (the day): no badge sends the eye to the row. */
  aside: boolean,
  words: ReviewWords<Key>,
  /** What its tick does to what the group has (`ReviewWords.tickSays`). */
  tick: string | null | undefined,
  /** Nothing on it is marked (`Settled`): what its tick does is said without the mark. */
  settled: boolean,
  t: (
    key:
      | "review.here"
      | "review.twice"
      | "review.stopped"
      | "review.noName"
      | "review.checkRow"
      | "review.checked"
      | "review.leftOut",
  ) => string,
) {
  const badges: { id: string; tone: "neutral" | "warning"; text: ReactNode }[] = [];
  if (row.here && !alone)
    badges.push({ id: "here", tone: "neutral", text: HERE_BADGE(row.here, t, words.hereOther) });
  if (row.twice) badges.push({ id: "twice", tone: "neutral", text: t("review.twice") });
  const says = tickable && !row.ticked && !row.left ? tick : null;
  if (row.doubt === "stopped" && !says)
    badges.push({ id: "stopped", tone: "neutral", text: t("review.stopped") });
  // A line offered as a row asks for nothing: its name's own "+ Add" is the way to give it one.
  if (!tickable && !isMissed(row))
    badges.push({ id: "noName", tone: settled ? "neutral" : "warning", text: t("review.noName") });
  // Where a "?" stands on a value, it says what to check: the badge is for a doubt with no value to point at,
  // and it goes once the person ticks the row.
  // Nor on a row the group has already: there is nothing of it to add, and the count at the foot leaves it out.
  // A tick that does more than add the row says what, whatever its doubt.
  if (settled) {
    if (says) badges.push({ id: "does", tone: "neutral", text: says });
  } else if (
    says ||
    (tickable && (row.again || (row.doubt === "unsure" && !row.here)) && !pointed && !row.ticked && !aside)
  )
    badges.push({ id: "check", tone: "warning", text: says ?? t("review.checkRow") });
  if (row.left) badges.push({ id: "left", tone: "neutral", text: t("review.leftOut") });
  if (row.checked) badges.push({ id: "checked", tone: "neutral", text: t("review.checked") });
  return badges;
}

function Badges({ badges }: { badges: ReturnType<typeof badgesOf> }) {
  return badges.length > 0 ? (
    <p className="flex flex-wrap gap-1.5">
      {badges.map(({ id, tone, text }) =>
        // A row to check carries the one mark of doubt, as a value does.
        id === "check" ? (
          <DoubtMark key={id} words={text} data-scan-badge={id} />
        ) : (
          <Badge key={id} tone={tone} data-scan-badge={id}>
            {text}
          </Badge>
        ),
      )}
    </p>
  ) : null;
}

/** A row at rest in the full form: every field on a line of its own, in the fields' order. */
function ReviewItem<Key extends string>({
  row,
  fields,
  rules,
  words,
  one,
  error,
  card,
  yes,
  onYes,
  onLeaveOut,
  tag,
  tagDoubt,
  look,
  toLook,
  aside,
  onOpen,
  onPick,
  onTick,
  question,
  apartFrom = [],
  update: listed,
  beside,
  onAs,
  note,
  rowAsk,
  asking: asked,
  tickSays,
  stops,
  change,
  saving,
}: ItemProps<Key>) {
  const t = useText(scanText);
  const name = words.summary(row.values);
  const tickable = canTick(row, rules);
  /** A list's row that stands as an update of the entry the group has, until it is taken as a new one. */
  const standing = !one && !!listed?.changes.length && row.as !== "new";
  /** One with nothing new: it only says so, until it is taken as a new one. */
  const same = !one && !!listed && !listed.changes.length && row.as !== "new";
  /** What holds its tick as an update with no changed value to carry the "?": its name, its lines, its page. */
  const heldBy =
    standing && !row.ticked
      ? updateHeldBy(
          row,
          rules,
          [...(listed.by ?? []), ...listed.changes.map((change) => change.key)],
          listed.needs,
        )
      : null;
  // So does a value in doubt that it wouldn't write: nothing of it is written, and the person is still told.
  const heldRow =
    (heldBy !== null &&
      (heldBy === rules.name || !listed?.changes.some((change) => change.key === heldBy))) ||
    (standing &&
      !row.ticked &&
      doubtsOf(row, rules).some((key) => !listed?.changes.some((change) => change.key === key)));
  const shown = fields.filter(
    (field) => (field.shows?.(row.values) ?? true) && !apartFrom.includes(field.key),
  );
  const labelOf = (field: ReviewField<Key>) =>
    typeof field.label === "string" ? field.label : field.label(row.values);
  // Where it asks, what it asks about is what is in doubt: the rest is counted once, over the way to the form.
  const doubted = (field: ReviewField<Key>) => !question && row.unsure.includes(field.key);
  // One record's name on no list, or not read: the nearest names stand under it.
  const picks = one ? words.picks?.(row) : null;
  const update = one?.update?.(row) ?? null;
  /** One record's: a value still in doubt, or a name on no list. */
  const asking = (field: ReviewField<Key>) =>
    field.key === rules.name
      ? !tickable || !!picks || doubted(field)
      : !!row.values[field.key] && doubted(field);
  // Its values in two sections, sorted once as it opens: what was read clearly, then what to check. An answered
  // value stays where it is: nothing moves under the thumb.
  // Where its values are asked about in their places (`ReviewOne.questions`), its lines are in one part.
  const [asks] = useState(
    () => new Set<Key>(one && !one.questions ? shown.filter(asking).map((field) => field.key) : []),
  );
  const [unfolded, setUnfolded] = useState(false);
  const check = shown.filter((field) => asks.has(field.key));
  // What an update would change is said once, over the record: its own line goes with the lesser ones.
  // One asked about is never folded away.
  const lesser = (field: ReviewField<Key>) =>
    !question?.(field.key) &&
    (!!field.folded || !!update?.changes.some((change) => change.key === field.key));
  const tucked = shown.filter((field) => lesser(field) && !asks.has(field.key));
  const first = shown.filter((field) => !lesser(field) && !asks.has(field.key));
  const read = tucked.filter((field) => row.values[field.key]);
  const right = first.filter((field) => row.values[field.key]).length + read.length;
  const headed = right > 0 && check.length > 0;
  /** One field's line. */
  const line = (field: ReviewField<Key>) => {
    const asked = question?.(field.key);
    if (asked)
      return (
        <div key={field.key} className="py-1.5" data-scan-row-field={field.key}>
          {asked}
        </div>
      );
    const value = row.values[field.key];
    const under = value
      ? words.under?.(field.key, row.values, { asUpdate: standing, doubt: row.doubt })
      : null;
    const heads = field.key === rules.name && !!value;
    return (
      <div key={field.key} data-scan-row-field={field.key}>
        <button
          type="button"
          className={TAP}
          aria-label={
            value
              ? `${t("review.editValue", { label: labelOf(field), value: saidIn(field, row.values) })}${
                  doubted(field) ? `. ${t("review.inDoubt")}` : ""
                }`
              : t("review.addField", { label: labelOf(field) })
          }
          data-scan-value={value ? field.key : undefined}
          data-scan-add={value ? undefined : field.key}
          onClick={() => onOpen(field.key)}
        >
          {heads ? (
            <span className="flex min-w-0 grow items-center gap-1 font-medium">
              {doubted(field) && <Doubt data-scan-doubt={field.key} />}
              <span className="min-w-0 wrap-anywhere">{saidIn(field, row.values)}</span>
            </span>
          ) : (
            <span className={`${LINE} min-w-0 grow items-start`}>
              <span className="text-muted text-sm wrap-anywhere">{labelOf(field)}</span>
              {value ? (
                <span className="flex min-w-0 items-start gap-1">
                  {doubted(field) && <Doubt data-scan-doubt={field.key} />}
                  <span className="min-w-0 wrap-anywhere whitespace-pre-line">
                    {saidIn(field, row.values)}
                  </span>
                </span>
              ) : (
                // A value the page should have had and didn't give is in doubt too: the mark says so.
                <span className="flex min-w-0 items-center gap-1">
                  {!one && doubted(field) && <Doubt />}
                  <AddMark text={t("review.add")} />
                </span>
              )}
            </span>
          )}
        </button>
        {picks && field.key === rules.name && <NamePicks {...picks} onPick={onPick} />}
        {field.key === rules.name && (
          // Said as it comes, also over a name just typed or picked.
          <Message tone="warning" data-scan-warning="">
            {words.warn?.(row.values)}
          </Message>
        )}
        {under && (
          // Under a name that heads its record it stands right below it, not in the values' column.
          <p className={`${question && heads ? "" : LINE} text-muted pb-1 text-sm`} data-scan-under="">
            <span className="col-start-2">{under}</span>
          </p>
        )}
        {field.key === rules.apart && rowAsk && <div className="pt-1 pb-2">{rowAsk}</div>}
      </div>
    );
  };
  const badges = badgesOf(
    row,
    // With its name on the card, that asks for it.
    tickable || apartFrom.includes(rules.name),
    shown.some(doubted) || !!tagDoubt,
    // That the group has it is said over a row that stands as its update, or says nothing new.
    !!one || standing || (same && !listed.badge),
    !!aside,
    words,
    tickSays,
    false,
    t,
  ).map((badge) =>
    !same || !listed.badge
      ? badge
      : badge.id === "stopped"
        ? { ...badge, text: listed.badge }
        : badge.id === "here"
          ? { ...badge, text: t("review.here") }
          : badge,
  );
  const hasActs =
    !one && !!listed && !listed.badge && !!onAs && (row.as !== "new" || listed.changes.length > 0);
  const hereLine = one && row.here && one.here(row.values, row.here);
  /** What the group already has of it: under the name that heads the record, or over its values. */
  const known = update ? (
    <div className="space-y-1 text-sm" data-scan-refill={String(update.changes.length)}>
      <p>{update.note}</p>
      <ChangeLines changes={update.changes} unsure={row.unsure} />
      {update.stays && (
        <p className="text-muted" data-scan-update-stays="">
          {update.stays}
        </p>
      )}
      {beside}
    </div>
  ) : (
    one &&
    row.here && (
      <div className="space-y-1 text-sm">
        {hereLine && <p data-scan-here-line={row.here}>{hereLine}</p>}
        {beside}
      </div>
    )
  );
  /** Where it asks about its values, its name heads it, with what the group has right under. */
  const heading = question ? first.filter((field) => field.key === rules.name) : [];
  const lines = first.filter((field) => !heading.includes(field));
  return (
    <li
      className={`flex items-start gap-2 ${card ? "" : "py-3"}`}
      data-scan-row={row.ticked ? "ticked" : "unticked"}
      data-scan-line={String(row.id)}
      data-scan-look={toLook ? "" : undefined}
    >
      {/* The tick is its own target, apart from the values: a tap on a name opens the row and ticks nothing. */}
      {/* One with nothing new has no tick: "Add as a new one" is its one way in, and gives it its tick. */}
      {same && !card && <span className="-ms-2.5 size-11 shrink-0" />}
      {!one && !same && !card && (
        <label className="-ms-2.5 -mt-0.5 grid size-11 shrink-0 place-items-center">
          <input
            type="checkbox"
            className="checkbox"
            aria-label={t(standing ? "review.tickUpdate" : stops ? "review.tickStop" : "review.tick", {
              name: name || t("review.unnamed"),
            })}
            checked={row.ticked}
            disabled={!tickable}
            onChange={onTick}
          />
        </label>
      )}
      <div className="min-w-0 grow space-y-2">
        {(standing || same) && listed && (
          <div className="space-y-1 text-sm" data-scan-update={String(listed.changes.length)}>
            <p>
              <Named text={listed.note} name={listed.name} />
            </p>
            {heldRow && <DoubtMark words={t("review.checkRow")} data-scan-badge="check" />}
            <ChangeLines changes={listed.changes} unsure={row.unsure} />
            {standing &&
              listed.after?.map((line) => (
                <p key={line} className="text-muted" data-scan-update-stays="">
                  {line}
                </p>
              ))}
            {standing && rowAsk && <div className="pt-1">{rowAsk}</div>}
          </div>
        )}
        {!question && known}
        {/* The value lines stand one on the other, each as tall as a touch needs and no taller. */}
        <div>
          {one ? (
            <>
              {headed && (
                <h3 className="pb-1 text-sm font-medium" data-scan-section="right">
                  {t("review.looksRight", { n: right })}
                </h3>
              )}
              {heading.map(line)}
              {question && known && <div className="pb-2">{known}</div>}
              {lines.map(line)}
              {read.length > 0 && (
                <details data-scan-also="" onToggle={(e) => setUnfolded(e.currentTarget.open)}>
                  <summary className="text-muted flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 grow">{one.also(read.map(labelOf).join(", "))}</span>
                    <Chevron open={unfolded} closed="down" />
                  </summary>
                  {tucked.map(line)}
                </details>
              )}
              {headed && (
                <h3 className="pt-3 pb-1 text-sm font-medium" data-scan-section="check">
                  {t("review.checkThese", { n: check.filter(asking).length })}
                </h3>
              )}
              {check.map(line)}
              {/* Nothing of the lesser ones was read: there is no fold, and each is offered on its line. */}
              {read.length === 0 && tucked.map(line)}
            </>
          ) : standing || same ? null : (
            // A row that stands as an update, or says nothing new, says it all in its lines above: its values
            // show once it is opened ("Fix it") or taken as a new one.
            // A line offered as a row is its name and what it says until it is ticked: then its values open.
            (isMissed(row) && !row.ticked ? shown.filter((field) => field.key === rules.name) : shown).map(
              line,
            )
          )}
        </div>
        {(badges.length > 0 || change) && (
          <div className="flex flex-wrap items-center gap-2">
            <Badges badges={badges} />
            {change && (
              <span className="ms-auto">
                <ChangeTap {...change} disabled={saving} />
              </span>
            )}
          </div>
        )}
        {tag && (
          <p className="text-muted flex items-center gap-1 text-sm" data-scan-tag="">
            {tagDoubt && <Doubt />}
            {tag}
            {tagDoubt && <span className="sr-only">{t("review.inDoubt")}</span>}
          </p>
        )}
        {note && (
          <div className="text-sm" data-scan-note="">
            {note}
          </div>
        )}
        {/* What was printed shows only where there is something to check: a ticked row keeps it for the tap
            that opens it. One record's printed lines are never shown here: a label prints the patient's name. */}
        {look && !one && !asked && (
          <p className="text-muted text-sm" data-scan-source="">
            <span>{t("review.source")}</span> <span className="whitespace-pre-line">{row.source}</span>
          </p>
        )}
        {standing && (
          <FixTap disabled={saving} onPress={() => onOpen(listed.changes[0]?.key ?? rules.name)} />
        )}
        {/* A different strength may be a second medicine taken as well: the row can be added instead, and
            turned back. One with nothing new, once taken as new, is only unticked again. */}
        {yes !== undefined && onYes && onLeaveOut ? (
          <CardAnswers yes={yes} disabled={saving} onYes={onYes} onLeaveOut={onLeaveOut}>
            {hasActs && (
              <Button
                variant="outlined"
                className={ANSWER}
                disabled={saving}
                data-scan-as={row.as === "new" ? "update" : "new"}
                onClick={onAs}
              >
                {t(row.as === "new" ? "review.updateIt" : "review.addNew")}
              </Button>
            )}
          </CardAnswers>
        ) : (
          hasActs && (
            <Button
              size="sm"
              className="min-h-11"
              data-scan-as={row.as === "new" ? "update" : "new"}
              onClick={onAs}
            >
              {t(row.as === "new" ? "review.updateIt" : "review.addNew")}
            </Button>
          )
        )}
        <Message tone="error">{error ?? ""}</Message>
      </div>
    </li>
  );
}

/**
 * A row of the full form under "Checked": its name, the rest of it in a line (what an update changes, else its
 * values), then the answer given and "Change", which asks it again with all its card has.
 */
function CheckedItem<Key extends string>({
  row,
  fields,
  rules,
  words,
  error,
  tag,
  toLook,
  aside,
  onOpen,
  onTick,
  update,
  note,
  tickSays,
  stops,
  acted,
  change,
  saving,
}: ItemProps<Key>) {
  const t = useText(scanText);
  const tickable = canTick(row, rules);
  const named = fields.find((field) => field.key === rules.name);
  const updates = !!update?.changes.length && row.as !== "new";
  const same = !!update && !update.changes.length && row.as !== "new";
  // Only what is saved: a value nobody said is right (`ReviewRules.apart`) stays as the entry has it.
  const approved = update?.changes.filter(({ key }) => key !== rules.apart || row.said) ?? [];
  const changes = approved.length ? approved : (update?.changes ?? []);
  const rest = fields.filter(
    (field) => field.key !== rules.name && row.values[field.key] && (field.shows?.(row.values) ?? true),
  );
  const all = badgesOf(row, tickable, true, updates || same, !!aside, words, tickSays, true, t);
  // One whose tick stops what the group has says that it is here and what will be done: its line says the rest.
  const badges = stops
    ? all
        .filter(({ id }) => id !== "stopped")
        .map((badge) => (badge.id === "here" ? { ...badge, text: t("review.here") } : badge))
    : all;
  if (row.ticked && update?.changes.length)
    badges.push({ id: "will", tone: "neutral", text: t(updates ? "review.willUpdate" : "review.willAdd") });
  if (acted && row.ticked) badges.push({ id: "will", tone: "neutral", text: acted.answer });
  const says = acted
    ? acted.line
    : same
      ? update.note
      : updates
        ? changesInLine(changes)
        : rest.map((field) => saidIn(field, row.values)).join(" · ");
  return (
    <li
      className="flex items-start gap-1 py-1"
      data-scan-row={row.ticked ? "ticked" : "unticked"}
      data-scan-form="checked"
      data-scan-line={String(row.id)}
      data-scan-look={toLook ? "" : undefined}
    >
      {same ? (
        <span className="-ms-2.5 size-11 shrink-0" />
      ) : (
        <label className="-ms-2.5 grid size-11 shrink-0 place-items-center">
          <input
            type="checkbox"
            className="checkbox"
            aria-label={t(updates ? "review.tickUpdate" : stops ? "review.tickStop" : "review.tick", {
              name: words.summary(row.values) || t("review.unnamed"),
            })}
            checked={row.ticked}
            disabled={!tickable}
            onChange={onTick}
          />
        </label>
      )}
      <div className="min-w-0 grow">
        {named && (
          <button
            type="button"
            className={`${WORD} -ms-1.5 max-w-full`}
            aria-label={
              row.values[named.key]
                ? t("review.editValue", {
                    label: typeof named.label === "string" ? named.label : named.label(row.values),
                    value: saidIn(named, row.values),
                  })
                : undefined
            }
            data-scan-value={row.values[named.key] ? named.key : undefined}
            data-scan-add={row.values[named.key] ? undefined : named.key}
            onClick={() => onOpen(named.key)}
          >
            {row.values[named.key] ? (
              <span className="min-w-0 font-medium wrap-break-word">{saidIn(named, row.values)}</span>
            ) : (
              <AddMark text={typeof named.label === "string" ? named.label : named.label(row.values)} />
            )}
          </button>
        )}
        <div className="-mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          {(tag || says) && (
            <p
              className="text-muted text-sm whitespace-pre-line wrap-anywhere"
              data-scan-rest=""
              data-scan-update={updates ? String(changes.length) : undefined}
            >
              {tag && <span data-scan-tag="">{says ? `${tag} · ` : tag}</span>}
              {says}
            </p>
          )}
          <Badges badges={badges} />
          {change && (
            <span className="ms-auto">
              <ChangeTap {...change} disabled={saving} />
            </span>
          )}
        </div>
        <Message tone="warning" data-scan-warning="">
          {words.warn?.(row.values)}
        </Message>
        {note && (
          <div className="pb-1 text-sm" data-scan-note="">
            {note}
          </div>
        )}
        <Message tone="error">{error ?? ""}</Message>
      </div>
    </li>
  );
}

/** What is said of an entry the group has, its name in a name's weight. */
function Named({ text, name }: { text: string; name?: string }) {
  const at = name ? text.indexOf(name) : -1;
  if (!name || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="font-medium">{name}</span>
      {text.slice(at + name.length)}
    </>
  );
}

/** A card's answers about a whole row, in one group: the yes, what else it can be (`children`), "Leave out". */
function CardAnswers({
  yes,
  disabled,
  onYes,
  onLeaveOut,
  children,
}: {
  yes: string | null;
  disabled?: boolean;
  onYes: () => void;
  onLeaveOut: () => void;
  children?: ReactNode;
}) {
  const t = useText(scanText);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {yes !== null && (
        <Button variant="outlined" className={ANSWER} disabled={disabled} data-scan-yes="" onClick={onYes}>
          {yes}
        </Button>
      )}
      {children}
      <Button
        variant="ghost"
        className="min-h-12 px-2"
        disabled={disabled}
        data-scan-leave-out=""
        onClick={onLeaveOut}
      >
        {t("review.leaveOut")}
      </Button>
    </div>
  );
}

/** "Fix it": what was read is wrong. A word at the right under the printed line, for it answers nothing. */
function FixTap({ disabled, onPress }: { disabled?: boolean; onPress: () => void }) {
  const t = useText(scanText);
  return (
    <p className="flex justify-end">
      <button
        type="button"
        className={`${CHANGE} rounded-field hover:bg-base-200 -my-1 min-h-11 px-1.5`}
        disabled={disabled}
        data-scan-fix=""
        onClick={onPress}
      >
        {t("review.fix")}
      </button>
    </p>
  );
}

/** A row's value that one tap says of many: the piece it was read from, and the way to put this one right. */
function SharedPiece({
  name,
  printed,
  piece,
  onFix,
  disabled,
}: {
  name: string;
  printed: string;
  piece?: RowPiece;
  onFix?: () => void;
  disabled?: boolean;
}) {
  return (
    <div data-scan-shared-piece={name}>
      <PrintedPiece printed={printed} piece={piece} />
      {onFix && <FixTap disabled={disabled} onPress={onFix} />}
    </div>
  );
}

/** A value as a word to tap, in the short row: as tall as a touch needs, no wider than what it says. */
const WORD =
  "rounded-field motion-colors hover:bg-base-200 active:bg-base-300 flex min-h-11 items-center gap-1 px-1.5 text-start";

/** A row at rest in the short form (`ReviewCompact`). */
function CompactItem<Key extends string>({
  row,
  fields,
  rules,
  words,
  compact,
  error,
  card,
  tag,
  tagDoubt: tagUnsure,
  look,
  line,
  aside,
  toLook,
  onOpen,
  onTick,
  note,
  acted,
  rowAsk,
  asking,
  tickSays,
  change,
  saving,
}: ItemProps<Key>) {
  const t = useText(scanText);
  const settled = useContext(Settled) && !card;
  const tickable = canTick(row, rules);
  const shown = fields.filter((field) => field.shows?.(row.values) ?? true);
  const labelOf = (field: ReviewField<Key>) =>
    typeof field.label === "string" ? field.label : field.label(row.values);
  const named = shown.find((field) => field.key === rules.name);
  const valued = shown.find((field) => field.key === compact.value);
  const rest = shown.filter((field) => field.key !== rules.name && field.key !== compact.value);
  const doubted = (field: ReviewField<Key>) => !settled && row.unsure.includes(field.key);
  const beside = compact.beside(row.values);
  const mark = compact.mark?.(row.values) ?? "";
  const icon = compact.icon?.(row.values);
  const under = acted ? acted.line : compact.under(row.values);
  const short = line ? compact.short?.(row.values) : undefined;
  const warning = words.warn?.(row.values);
  const tagDoubt = tagUnsure && !settled;
  const badges = badgesOf(
    row,
    tickable,
    shown.some(doubted) || !!tagDoubt,
    false,
    !!aside,
    words,
    tickSays,
    settled,
    t,
  );
  if (acted && row.ticked) badges.push({ id: "will", tone: "neutral", text: acted.answer });
  // "Change" stands at the right of what the row says last: its badges, else the rest in a line of its own.
  const changeByRest = !!change && !badges.length && !warning;
  const inLine = !!line && !!compact.short && !(changeByRest && short);
  const lesser = line && compact.short ? short : under;
  /** The rest opens on its first value in doubt, else its first. */
  const restKey = (rest.find((field) => row.unsure.includes(field.key)) ?? rest[0] ?? valued ?? named)?.key;
  /** A value's words for a screen reader: what a tap does, and that it is in doubt. */
  const called = (field: ReviewField<Key>) =>
    row.values[field.key]
      ? `${t("review.editValue", { label: labelOf(field), value: saidIn(field, row.values) })}${
          doubted(field) ? `. ${labelOf(field)}: ${t("review.inDoubt")}` : ""
        }`
      : t("review.addField", { label: labelOf(field) });
  return (
    <li
      className={`flex items-start gap-1 ${inLine ? "" : "py-1"}`}
      data-scan-row={row.ticked ? "ticked" : "unticked"}
      data-scan-form="compact"
      data-scan-line={String(row.id)}
      data-scan-look={toLook ? "" : undefined}
    >
      {!card && (
        <label className="-ms-2.5 grid size-11 shrink-0 place-items-center">
          <input
            type="checkbox"
            className="checkbox"
            aria-label={t("review.tick", { name: words.summary(row.values) || t("review.unnamed") })}
            checked={row.ticked}
            disabled={!tickable}
            onChange={onTick}
          />
        </label>
      )}
      <div className="min-w-0 grow">
        <div className="flex items-start gap-x-1">
          {/* In one line the range stands beside the name, or close under it where a narrow phone has no room. */}
          <div className={`min-w-0 grow ${inLine ? "flex flex-wrap items-center gap-x-3" : ""}`}>
            {named && (
              <button
                type="button"
                className={`${WORD} -ms-1.5 max-w-full`}
                aria-label={called(named)}
                data-scan-value={row.values[named.key] ? named.key : undefined}
                data-scan-add={row.values[named.key] ? undefined : named.key}
                onClick={() => onOpen(named.key)}
              >
                {icon}
                {doubted(named) && <Doubt />}
                {row.values[named.key] ? (
                  <span className="min-w-0 font-medium wrap-break-word">{saidIn(named, row.values)}</span>
                ) : (
                  <AddMark text={labelOf(named)} />
                )}
              </button>
            )}
            {inLine && short && restKey && (
              <button
                type="button"
                className={`${WORD} text-muted -my-2.5 -ms-1.5 text-sm`}
                aria-label={under ?? undefined}
                data-scan-rest=""
                onClick={() => onOpen(restKey)}
              >
                {rest.some(doubted) && <Doubt />}
                <span className="min-w-0 wrap-anywhere">{short}</span>
              </button>
            )}
          </div>
          {valued && (
            <button
              type="button"
              className={`${WORD} max-w-[55%] shrink-0`}
              aria-label={called(valued)}
              data-scan-value={row.values[valued.key] ? valued.key : undefined}
              data-scan-add={row.values[valued.key] ? undefined : valued.key}
              onClick={() => onOpen(valued.key)}
            >
              {doubted(valued) && <Doubt />}
              {row.values[valued.key] ? (
                <span className="min-w-0 text-lg font-semibold wrap-anywhere">
                  {saidIn(valued, row.values)}
                </span>
              ) : (
                <AddMark text={labelOf(valued)} />
              )}
            </button>
          )}
          {(beside || mark) && restKey && (
            <button
              type="button"
              className={`${WORD} shrink-0 ${valued ? "-me-1.5 max-w-[40%]" : "max-w-[55%]"}`}
              data-scan-beside=""
              onClick={() => onOpen(restKey)}
            >
              <span className={`min-w-0 wrap-anywhere ${valued ? "" : "text-lg font-semibold"}`}>
                {beside}
                {mark && <span className={`font-semibold ${beside ? "ms-2" : ""}`}>{mark}</span>}
              </span>
            </button>
          )}
        </div>
        {/* The rest in a line, a row's day first where it stands away from its heading: a tap opens the row. With
            nothing to say the line isn't there. */}
        {(tag || lesser) && restKey && !inLine ? (
          <div className={`-mt-3 ${changeByRest ? "flex flex-wrap items-center gap-x-2" : ""}`}>
            <button
              type="button"
              className={`text-muted hover:text-base-content motion-colors text-start text-sm ${
                changeByRest ? "min-h-9 grow" : "min-h-7 w-full"
              }`}
              aria-label={lesser === under ? undefined : (under ?? undefined)}
              data-scan-rest=""
              onClick={() => onOpen(restKey)}
            >
              {/* The "?" stands right before what is in doubt: the row's day when that is, else what follows it. */}
              {tagDoubt && <DoubtMark compact quiet className="me-1 inline" />}
              {tag && (
                <span data-scan-tag="">
                  {tag}
                  {tagDoubt && <span className="sr-only"> {t("review.inDoubt")}</span>}
                </span>
              )}
              {tag && lesser ? " · " : ""}
              {rest.some(doubted) && <DoubtMark compact quiet className="me-1 inline" />}
              {lesser && <span className="whitespace-pre-line wrap-anywhere">{lesser}</span>}
            </button>
            {changeByRest && (
              <span className="ms-auto">
                <ChangeTap {...change} disabled={saving} />
              </span>
            )}
          </div>
        ) : (
          changeByRest && (
            <p className="flex justify-end">
              <ChangeTap {...change} disabled={saving} />
            </p>
          )
        )}
        {warning && (
          <Message tone="warning" data-scan-warning="">
            {warning}
          </Message>
        )}
        <div className="flex items-center justify-between gap-2 empty:hidden pb-2">
          <Badges badges={badges} />
          {change && !changeByRest && (
            <span className="ms-auto">
              <ChangeTap {...change} disabled={saving} />
            </span>
          )}
        </div>
        {note && (
          <div className="pb-1 text-sm" data-scan-note="">
            {note}
          </div>
        )}
        {rowAsk && <div className="pb-2">{rowAsk}</div>}
        {/* A row that reads clearly keeps its printed line for the tap that opens it. */}
        {look && !asking && (
          <p className="text-muted pb-2 text-sm" data-scan-source="">
            <span>{t("review.source")}</span> <span className="whitespace-pre-line">{row.source}</span>
          </p>
        )}
        <Message tone="error">{error ?? ""}</Message>
      </div>
    </li>
  );
}

/**
 * The open row: every field a box where its line stood, the page's line pinned over them so the two are
 * compared without scrolling. The cursor starts in the box tapped (a one-line box with its words selected, a
 * long one at its end). Enter goes on to the next box and in the last is Done; Escape and "Put back" close it
 * as it opened. Nothing is kept until it closes.
 */
function OpenRow<Key extends string>({
  row,
  fields,
  rules,
  words,
  one,
  held,
  asUpdate,
  asked,
  piece,
  tag,
  error,
  errorAt,
  note,
  onDraft,
  onLate,
  onDone,
  onBack,
}: Pick<ItemProps<Key>, "row" | "fields" | "rules" | "words" | "one" | "tag" | "error" | "note"> & {
  /** The value the error is about: it stands under that box. */
  errorAt?: string;
  held: Open<Key>;
  /** It stands as an update of the entry the group has. */
  asUpdate: boolean;
  /** Opened from its question: the way back is to it. */
  asked: boolean;
  /** Its printed line as the photo shows it, where it was found there: once cut it stands for the words. */
  piece?: RowPiece;
  onDraft: (key: Key, value: string) => void;
  onLate: (key: Key, late: Late | null) => void;
  onDone: () => void;
  onBack: () => void;
}) {
  const t = useText(scanText);
  const root = useRef<HTMLLIElement>(null);
  /** The box the person is in, and for a moment after. */
  const [typing, setTyping] = useState<Key | null>(null);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);
  /** The fields whose control has come. */
  const [offered, setOffered] = useState<readonly Key[]>([]);
  const strip = useRef<HTMLDivElement>(null);
  /** The pinned line's height: a box in hand is scrolled clear of it, never left under it. */
  const [pinned, setPinned] = useState(0);
  /** The box in hand: one record shows only the printed row its value was read from, and none for a value with none. */
  const [inHand, setInHand] = useState(held.focus);
  /** What the control over a box last set there. */
  const [put, setPut] = useState<string>();
  const printed = one ? row.from?.[inHand] : row.source;
  const pins = printed !== undefined;
  useLayoutEffect(() => {
    const line = strip.current;
    if (!line) return setPinned(0);
    const measure = () => setPinned(line.offsetHeight);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(line);
    return () => watch.disconnect();
    // The line comes and goes with the box in hand.
  }, [pins]);
  const room = { scrollMarginTop: pinned + 8, scrollMarginBottom: 8 };
  const values: Partial<Record<Key, string>> = { ...row.values, ...held.draft };
  const shown = fields.filter((field) => field.shows?.(values) ?? true);
  const coming = shown.filter(
    ({ key, over, overWhen }) =>
      over && key !== typing && !offered.includes(key) && (overWhen?.(values[key] ?? "") ?? true),
  );
  if (coming.length) setOffered([...offered, ...coming.map(({ key }) => key)]);
  const labelOf = (field: ReviewField<Key>) =>
    typeof field.label === "string" ? field.label : field.label(values);
  const changed = fields.some(
    ({ key }) => held.draft[key] !== undefined && held.draft[key].trim() !== (row.values[key] ?? ""),
  );
  const { id, focus } = held;
  useEffect(() => {
    const box =
      root.current?.querySelector<HTMLElement>(`[data-scan-box="${focus}"]`) ??
      root.current?.querySelector<HTMLElement>("[data-scan-box]");
    if (!box) return;
    box.focus({ preventScroll: true });
    if (box instanceof HTMLInputElement) box.select();
    else if (box instanceof HTMLTextAreaElement) box.setSelectionRange(box.value.length, box.value.length);
    // No further than needed: the whole row where it fits, so its name stays in sight, then the box in hand.
    root.current?.scrollIntoView({ block: "nearest" });
    box.scrollIntoView({ block: "nearest" });
  }, [id, focus]);
  // Once the pinned line is measured the box's margin is known: the box in hand, whichever it is now, is
  // cleared again then, and keeps the focus the person gave it.
  useEffect(() => {
    const box = document.activeElement;
    if (box instanceof HTMLElement && root.current?.contains(box)) box.scrollIntoView({ block: "nearest" });
  }, [pinned]);
  // As the keyboard comes up, the box in hand stays in the room left over it.
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const show = () => {
      const box = document.activeElement;
      if (box instanceof HTMLElement && root.current?.contains(box)) box.scrollIntoView({ block: "nearest" });
    };
    view.addEventListener("resize", show);
    return () => view.removeEventListener("resize", show);
  }, []);
  const keys = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    if (e.key === "Escape") {
      // The key is this row's: the review under it stays open.
      e.preventDefault();
      e.stopPropagation();
      return onBack();
    }
    // Enter goes on, in a long box too (Shift+Enter starts a new line there).
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const boxes = [...(root.current?.querySelectorAll<HTMLElement>("[data-scan-box]") ?? [])];
    const next = boxes[boxes.indexOf(e.currentTarget) + 1];
    if (!next) return onDone();
    next.focus({ preventScroll: true });
    if (next instanceof HTMLInputElement) next.select();
    next.scrollIntoView({ block: "nearest" });
  };
  return (
    <li
      ref={root}
      className="bg-base-200 -mx-4 px-4 pb-3"
      data-scan-row={row.ticked ? "ticked" : "unticked"}
      data-scan-open=""
    >
      {/* Opaque: what scrolls under it is hidden, never read through it. */}
      {pins && (
        <div ref={strip} className="bg-base-100 sticky top-0 z-10 -mx-4" data-scan-source="">
          <div className="bg-warning/20 px-4 py-2 text-sm">
            <p className="text-muted">
              {one?.from ?? t("review.source")}
              {tag ? ` ${tag}` : ""}
            </p>
            {/* One record's line keeps two rows' height: the boxes under it don't jump as the box in hand changes. */}
            {piece?.picture ? (
              <PieceImage piece={piece} printed={printed ?? ""} />
            ) : (
              <p className={`whitespace-pre-line ${one ? "min-h-[2lh]" : ""}`}>{printed}</p>
            )}
          </div>
        </div>
      )}
      <div
        className="space-y-2 pt-3"
        onFocus={(e) => {
          const key = (e.target as HTMLElement).dataset.scanBox as Key | undefined;
          if (!key) return;
          clearTimeout(leaving.current);
          setTyping(key);
          setInHand(key);
        }}
        onBlur={() => {
          clearTimeout(leaving.current);
          leaving.current = setTimeout(() => setTyping(null), LEFT_MS);
        }}
      >
        {shown.map((field, at) => {
          const key = field.key;
          const value = values[key] ?? "";
          const label = labelOf(field);
          const options = optionsOf(field, values);
          const said = row.unsure.includes(key)
            ? (field.doubt?.(row.values) ??
              one?.doubt ??
              t(asked ? "review.unsurePiece" : "review.unsureValue"))
            : null;
          const picks =
            key === rules.name && (one || !canTick(row, rules))
              ? words.picks?.(one ? { ...row, values } : row)
              : null;
          const overIt = !!field.over && offered.includes(key);
          const under =
            value || field.emptyUnder
              ? words.under?.(key, values, { asUpdate, doubt: row.doubt, over: overIt })
              : null;
          const last = at === shown.length - 1;
          const over =
            overIt &&
            field.over?.({
              value,
              typing: typing === key,
              onLate: (late) => onLate(key, late),
              onValue: (next) => {
                setPut(next);
                onDraft(key, next);
              },
              onBack,
            });
          const box = (
            <div key={key} className={`${LINE} items-start`} data-scan-row-field={key}>
              <span aria-hidden="true" className="text-muted pt-2.5 text-sm wrap-anywhere">
                {label}
              </span>
              <div className="min-w-0 space-y-1">
                <Field
                  label={label}
                  labelHidden
                  kind={options ? "select" : field.long ? "textarea" : "input"}
                  className="min-w-0"
                >
                  {(control) =>
                    options ? (
                      <select
                        {...control}
                        data-scan-box={key}
                        data-escape-first=""
                        style={room}
                        value={value}
                        onChange={(e) => onDraft(key, e.target.value)}
                        onKeyDown={keys}
                      >
                        <option value="" />
                        {options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : field.long ? (
                      <textarea
                        {...control}
                        // As tall as its words, so the wrong part of a long value is in sight.
                        className={`${control.className ?? ""} field-sizing-content resize-none`}
                        data-scan-box={key}
                        data-escape-first=""
                        style={room}
                        rows={1}
                        maxLength={field.maxLength}
                        enterKeyHint={last ? "done" : "next"}
                        value={
                          value === row.values[key] || value === put ? (field.typed?.(value) ?? value) : value
                        }
                        onChange={(e) => onDraft(key, e.target.value)}
                        onKeyDown={keys}
                      />
                    ) : (
                      <input
                        {...control}
                        type={
                          field.input === "date" ||
                          (field.input === "dayOrMoment" && !row.values[key]?.includes("T"))
                            ? "date"
                            : field.input === "moment" || field.input === "dayOrMoment"
                              ? "datetime-local"
                              : undefined
                        }
                        inputMode={field.input === "number" ? "numeric" : undefined}
                        data-scan-box={key}
                        data-escape-first=""
                        style={room}
                        maxLength={field.maxLength}
                        enterKeyHint={last ? "done" : "next"}
                        value={value}
                        onChange={(e) => onDraft(key, e.target.value)}
                        onKeyDown={keys}
                      />
                    )
                  }
                </Field>
                {said && (
                  <p className="text-warning-ink flex items-start gap-1 text-sm" data-scan-said={key}>
                    <span className="pt-0.5">
                      <Doubt />
                    </span>
                    {said}
                  </p>
                )}
                {picks && <NamePicks {...picks} onPick={(near) => onDraft(key, near)} />}
                {/* A warning on the row as its name stands in the box (an allergy it matches). */}
                {key === rules.name && (
                  <Message tone="warning" data-scan-warning="">
                    {words.warn?.({ ...row.values, [key]: value })}
                  </Message>
                )}
                {under && (
                  <p className="text-muted text-sm" data-scan-under="">
                    {under}
                  </p>
                )}
                {/* Said until the box holds a value. */}
                {key === errorAt && <Message tone="error">{value ? "" : error}</Message>}
              </div>
            </div>
          );
          if (!over) return box;
          return (
            <Fragment key={key}>
              {over}
              {box}
            </Fragment>
          );
        })}
      </div>
      {note && (
        <div role="status" className="pt-3 text-sm" data-scan-note="">
          {note}
        </div>
      )}
      <div className="flex justify-end gap-2 pt-3">
        {(changed || asked) && (
          <Button variant="ghost" data-scan-back="" onClick={onBack}>
            {t(asked ? "review.back" : "review.putBack")}
          </Button>
        )}
        <Button variant="outlined" data-scan-done="" onClick={onDone}>
          {t(asked ? "review.useThis" : "review.done")}
        </Button>
      </div>
      <Message tone="error">{errorAt ? "" : (error ?? "")}</Message>
    </li>
  );
}
