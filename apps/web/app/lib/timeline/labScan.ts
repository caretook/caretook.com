import type { DateWay, LabKey, ScanRow } from "@caretook/data/domain";
import type { LabFlag, LabResult } from "@caretook/data/schema";
import type { ReviewField } from "~/components/scan";
import type { ManyReader } from "~/lib/scan/scanFound";
import type { NumberMarks, ReadMessages, ResultBlock, ResultDraft } from "./labResultsForm";

import { askedSpecimen, daysOf, labTarget, urineLabName, weighLabs } from "@caretook/data/domain";
import { LAB_FLAGS, LAB_VALUE_LIMITS, labTestKey } from "@caretook/data/schema";
import { sameValue } from "../app-shell/editUndo";
import { numberText, readResults, readTyped, resultBlock } from "./labResultsForm";

// A scanned lab report on its way into an entry's values. Pure. What was scanned is read by the by-hand
// form's own reader, so a scan saves nothing the form would refuse; and what the entry holds already is
// never changed.

/** The reader of a lab report, for a scan's screen. */
export const labReader: ManyReader<"labResults"> = {
  kind: "labResults",
  target: labTarget,
  weigh: (text) => weighLabs(labTarget.readRows(text)),
};

/** A page that may not be a lab report at all: fewer than two of its rows read as a result with nothing in doubt. */
export const isMaybeLabs = (rows: readonly ScanRow[]) =>
  rows.filter(({ doubt }) => !doubt || doubt === "past").length < 2;

type Values = Partial<Record<LabKey, string>>;

/**
 * What makes two names one test to a scan: `labTestKey`, and no accents, which one lab prints and another
 * leaves out ("Ácido úrico", "ACIDO URICO"). For the scan's comparing only: what is stored keeps its own key.
 */
export const labScanKey = (name: string) => labTestKey(name).normalize("NFD").replace(/\p{M}/gu, "");

/** The fields a row opens to in the review, named as the by-hand sheet names them. */
export const labReviewFields = (
  label: (field: "test" | "result" | "unit" | "low" | "high" | "rangeText" | "flag") => string,
  flagWord: (flag: LabFlag) => string,
  dayLabel: string,
): ReviewField<LabKey>[] => [
  { key: "name", label: label("test"), maxLength: LAB_VALUE_LIMITS.name },
  { key: "result", label: label("result"), maxLength: LAB_VALUE_LIMITS.text },
  { key: "unit", label: label("unit"), maxLength: LAB_VALUE_LIMITS.unit },
  { key: "low", label: label("low") },
  { key: "high", label: label("high") },
  { key: "rangeText", label: label("rangeText"), maxLength: LAB_VALUE_LIMITS.rangeText },
  {
    key: "flag",
    label: label("flag"),
    options: LAB_FLAGS.map((value) => ({ value, label: flagWord(value) })),
  },
  // Only where nothing said for the page is this row's day: it is asked in the row itself.
  { key: "day", label: dayLabel, input: "date", shows: ({ dayApart }) => !!dayApart },
];

const isFlag = (flag: string | undefined): flag is LabFlag =>
  (LAB_FLAGS as readonly string[]).includes(flag ?? "");

const NUMBERS = ["result", "low", "high"] as const;
type NumberKey = (typeof NUMBERS)[number];
const isNumberKey = (key: LabKey): key is NumberKey => (NUMBERS as readonly string[]).includes(key);

/**
 * The number the reader understood a printed value to be, by the page's own decimal mark (`resultIs`), while
 * the value still stands as printed: it is that number on every device. Null where the reader gave none, or
 * the person typed over the value, which is then read as typed.
 */
export const understood = (values: Values, key: LabKey): number | null => {
  if (!isNumberKey(key)) return null;
  const [printed, number] = values[`${key}Is`]?.split("\n") ?? [];
  return number && printed === values[key] ? Number(number) : null;
};

/**
 * A row's values as the by-hand sheet's fields would hold them. A number the reader understood by the page's
 * own marks is written as this device writes that number, so the form reads back the same one.
 */
const draftOf = (values: Values, marks: NumberMarks): ResultDraft => {
  const number = (key: NumberKey) => {
    const known = understood(values, key);
    return known === null ? (values[key] ?? "") : numberText(known, marks);
  };
  return {
    name: values.name ?? "",
    result: number("result"),
    unit: values.unit ?? "",
    low: number("low"),
    high: number("high"),
    rangeText: values.rangeText ?? "",
    flag: isFlag(values.flag) ? values.flag : "",
  };
};

/** The numbers of a row that the by-hand form would refuse as typed. */
export const unreadNumbers = (values: Values, marks: NumberMarks): LabKey[] => [
  ...(understood(values, "result") === null && readTyped(values.result ?? "", marks).is === "unclear"
    ? ["result" as const]
    : []),
  ...(["low", "high"] as const).filter(
    (bound) =>
      !!values[bound] &&
      understood(values, bound) === null &&
      readTyped(values[bound], marks).is !== "number",
  ),
];

/** A number a printed one may be: as the by-hand form reads it for sure (`value`), and as a person reads it. */
export type NumberReading = { value: string; label: string };

/**
 * What a printed number with marks in it may be. One mark with exactly three digits after it and at most three
 * before ("250.000", "1,234") is two numbers, the smaller first: the mark is a decimal's or parts thousands, and
 * the app never picks. Marks that can only part thousands ("1,234,567.5", "1.234.567") give the one number,
 * and so does a mark that can only be a decimal's ("0,125", "4,5"). Nothing where it is no such number.
 */
export const numberReadings = (printed: string, marks: NumberMarks): NumberReading[] => {
  const got = /^([-−]?)(\d[\d.,]*\d)$/.exec(printed.trim());
  const found: string[] = got?.[2]!.match(/[.,]/g) ?? [];
  if (!got || !found.length) return [];
  const sign = got[1] ? "-" : "";
  const last = found.at(-1)!;
  const groups = (text: string) => text.split(/[.,]/);
  const parted = (parts: readonly string[]) =>
    /^[1-9]\d{0,2}$/.test(parts[0]!) && parts.slice(1).every((part) => /^\d{3}$/.test(part));
  const decimal = (whole: string, part: string): NumberReading => {
    const value = `${sign}${numberText(Number(`${whole}.${part}`), marks)}`;
    return { value, label: value };
  };
  const whole = (parts: readonly string[]): NumberReading => ({
    value: `${sign}${parts.join("")}`,
    label: `${sign}${parts.join(marks.thousands || "")}`,
  });
  const body = got[2]!;
  if (found.length === 1) {
    const [before, after] = groups(body) as [string, string];
    return after.length === 3 && parted([before])
      ? [decimal(before, after), whole([before, after])]
      : [decimal(before, after)];
  }
  // Several of one mark part thousands; two kinds are thousands, then the one decimal mark.
  if (found.every((mark) => mark === last)) return parted(groups(body)) ? [whole(groups(body))] : [];
  if (found.indexOf(last) !== found.length - 1) return [];
  const [front, part] = [body.slice(0, body.lastIndexOf(last)), body.slice(body.lastIndexOf(last) + 1)];
  return parted(groups(front)) ? [decimal(groups(front).join(""), part)] : [];
};

const markOf = (printed: string | undefined) => /[.,]/.exec(printed ?? "")?.[0];

/**
 * The answers to pick from for a number that may be two: each sets the value asked about, and with it the
 * row's other numbers that are in the same doubt with the same mark (a range follows its result). Nothing for
 * a value that is one number.
 */
export const numberPicks = (
  key: LabKey,
  values: Values,
  marks: NumberMarks,
): { label: string; values: Values }[] => {
  const asked =
    isNumberKey(key) && understood(values, key) === null ? numberReadings(values[key] ?? "", marks) : [];
  if (asked.length < 2) return [];
  const others = NUMBERS.filter(
    (one) => one !== key && understood(values, one) === null && markOf(values[one]) === markOf(values[key]),
  ).flatMap((one) => {
    const readings = numberReadings(values[one] ?? "", marks);
    return readings.length === 2 ? [{ key: one, readings }] : [];
  });
  return asked.map(({ label, value }, which) => ({
    label,
    values: {
      [key]: value,
      ...Object.fromEntries(others.map((other) => [other.key, other.readings[which]!.value])),
    },
  }));
};

/** The numbers of a ticked row still in doubt that may each be two: nothing picks one but the person. */
const undecided = (values: Values, unsure: readonly LabKey[], marks: NumberMarks) =>
  NUMBERS.some((key) => unsure.includes(key) && isTwoWays(key, values, marks));
/** A value that may be two numbers: a doubt on it is settled by a pick, never by a look (`ReviewRules.holds`). */
export const isTwoWays = (key: LabKey, values: Values, marks: NumberMarks) =>
  isNumberKey(key) && understood(values, key) === null && numberReadings(values[key] ?? "", marks).length > 1;

/** Whether a printed number's mark parts thousands, by the number the page's own marks make of it. */
const partsThousands = (printed: string, mark: string, number: number) =>
  Number(printed.replace(mark === "," ? /\./g : /,/g, "").replace(mark, ".")) !== number;

/**
 * A row's values after the person typed one of its numbers (`ReviewRules.edited`), and the numbers in doubt by
 * it. What the reader understood of the number is gone for good: the same words typed again are read as this
 * device reads them, and are in doubt where that is one of two numbers. And where the typed number uses a mark
 * as a decimal's that the page's own numbers part thousands with ("2,4" beside "2,150 - 2,550"), one of the two
 * is not what it looks: what was understood of the row's other numbers with that mark goes too, and each is
 * asked about.
 */
export const labEdited = (
  values: Values,
  key: LabKey,
  marks: NumberMarks,
): { values: Values; unsure: LabKey[]; settles?: LabKey[] } => {
  if (key === "specimen" || key === "name") return specimenEdited(values, key);
  if (!isNumberKey(key)) return { values, unsure: [] };
  const now = { ...values };
  delete now[`${key}Is`];
  const typed = now[key] ?? "";
  // A number the form can't tell ("1,200" in English) it refuses itself.
  if (readTyped(typed, marks).is !== "number") return { values: now, unsure: [] };
  const mark = markOf(typed);
  const other = NUMBERS.filter((one) => {
    const number = understood(now, one);
    return !!mark && number !== null && now[one]!.includes(mark) && partsThousands(now[one]!, mark, number);
  });
  for (const one of other) delete now[`${one}Is`];
  return { values: now, unsure: [...(isTwoWays(key, now, marks) ? [key] : []), ...other] };
};

/** Whether a row's name is urine's and blood's alike, and nobody said yet which it is. */
export const asksSpecimen = (values: Values) => !!values.specimenAsked && !values.specimen;

/**
 * A row's values under the name its test is saved by, whose it is once said (`specimen`): a bare name as printed
 * is the urine test's own for urine's ("Glucose, Urine"), and blood's as printed. A name somebody typed stays.
 */
export const specimenNamed = (values: Values): Values => {
  const printed = values.specimenAsked
    ? (askedSpecimen(values.specimenAsked)?.name ?? "")
    : (values.name ?? "");
  const urines = urineLabName(printed);
  if (!urines || (values.name !== printed && values.name !== urines)) return values;
  return { ...values, name: values.specimen === "urine" ? urines : printed };
};

/** After "Urine or blood?" is answered in a row, by a tap or with a name typed; or its name is typed in its box. */
const specimenEdited = (values: Values, key: "specimen" | "name") => {
  if (key === "specimen" && (values.specimen === "urine" || values.specimen === "blood"))
    return { values: specimenNamed(values), unsure: [] };
  const { specimen, specimenAsked: _, ...rest } = values;
  return {
    values: key === "specimen" && specimen ? { ...rest, name: specimen } : rest,
    unsure: [],
    settles: ["name", "specimen"] satisfies LabKey[],
  };
};

/**
 * The scanned rows as the review takes them: a test that is surely urine's under its own name; one that may be
 * urine's or blood's unsure in that (`specimen`), but a past result, which asks nothing; and one whose number the
 * by-hand form would refuse ("1,200", where the comma may part thousands) unsure in that value, shown as printed for
 * the person to retype.
 */
export const checkLabRows = (rows: readonly ScanRow[], marks: NumberMarks): ScanRow<LabKey>[] =>
  asksOfPresent(rows as readonly ScanRow<LabKey>[]).map((given) => {
    const values = specimenNamed(given.reading.values);
    const row = { ...given, reading: { ...given.reading, values } };
    const refused: LabKey[] = [
      ...(asksSpecimen(values) ? (["specimen"] as const) : []),
      ...unreadNumbers(values, marks),
    ];
    if (!refused.length) return row;
    const unsure = [...new Set([...row.reading.unsure, ...refused])];
    // A row with no other doubt has this one alone: retyped, it is as read.
    return {
      ...row,
      reading: { ...row.reading, unsure },
      doubt: row.doubt ?? ("unsure" as const),
      ...(!row.doubt && { byField: true as const }),
    };
  });

/** The rows with "Urine or blood?" only in a group with a result of this report's: past ones alone ask nothing. */
const asksOfPresent = (rows: readonly ScanRow<LabKey>[]) => {
  const groupOf = (row: ScanRow<LabKey>) => askedSpecimen(row.reading.values.specimenAsked)?.group;
  const present = new Set(rows.filter(({ doubt }) => doubt !== "past" && doubt !== "missed").map(groupOf));
  return rows.map((row) => {
    if (!groupOf(row) || present.has(groupOf(row))) return row;
    const { specimenAsked: _, ...values } = row.reading.values;
    return { ...row, reading: { ...row.reading, values } };
  });
};

/** A day a printed date may be, and the order of its numbers that gives it. */
type DayWay = { way: DateWay; day: string };
/**
 * The two days a date asked about may be (`dayAsked`: "03/04/2026", then its page after a line break), each with
 * the order that gives it, what was printed and its page. Null where it reads one way, or none.
 */
export const dayReadings = (
  asked: string | undefined,
): { ways: DayWay[]; printed: string; page: string } | null => {
  const [printed, page = ""] = asked?.split("\n") ?? [];
  const ways = printed ? daysOf(printed) : [];
  return printed && ways.length > 1 ? { ways, printed, page } : null;
};

/** The days to pick from for such a date, the earlier first: never one after `latest`, where another is left. */
export const dayPicks = (ways: readonly DayWay[], latest: string): DayWay[] => {
  const past = ways.filter(({ day }) => day <= latest);
  return [...(past.length ? past : ways)].sort((a, b) => a.day.localeCompare(b.day));
};

/** Whether a row's day is still a question: its printed date reads two ways (`dayAsked`), and nobody said which. */
export const asksDay = ({ reading }: Pick<ScanRow<LabKey>, "reading">) =>
  reading.unsure.includes("day") && !!dayReadings(reading.values.dayAsked);

/**
 * The one day to offer the rows with no day, one tap: every dated row's, where each is sure of it (none
 * worked out, none a past result's or an earlier column's) and no date is still asked about (`asking`). Never
 * where an undated row is a test a dated row has too: that is a second result of it, another day's for all
 * the page says. Or the one date the undated rows' own page prints, that nobody proved the day of taking
 * ("Visit date:", `dayOffer`): alone, or the same as the dated rows'. Where such a page prints several dates
 * ("none") nothing is offered, a dated page's day neither: the page has dates of its own. Where the rows'
 * pages differ, nothing.
 */
export function offeredDay(
  found: readonly ScanRow<LabKey>[],
  asking: boolean,
):
  | {
      day: string;
      /** The page's own words for it, as printed, where it is the page's date. */ printed?: string;
    }
  | undefined {
  const days = [...new Set(found.flatMap(({ reading }) => reading.values.day ?? []))];
  const dayless = found.filter(
    ({ reading }) => !reading.values.day && !reading.values.dayApart && reading.unsure.includes("day"),
  );
  const sureDay = ({ reading, doubt }: ScanRow<LabKey>) =>
    !!reading.values.day && !reading.unsure.includes("day") && doubt !== "past";
  const names = new Set(found.filter(sureDay).map(({ reading }) => labScanKey(reading.values.name ?? "")));
  const beside =
    days.length === 1 &&
    !asking &&
    found.every((row) => !row.reading.values.day || sureDay(row)) &&
    dayless.every(({ reading }) => !names.has(labScanKey(reading.values.name ?? "")))
      ? days[0]
      : undefined;
  const own = new Set(dayless.map(({ reading }) => reading.values.dayOffer ?? ""));
  const printed = own.size > 1 ? "none" : ([...own][0] ?? "");
  if (!printed) return beside ? { day: beside } : undefined;
  const [day = "", words = ""] = printed.split("\n");
  return printed !== "none" && !asking && (!days.length || beside === day)
    ? { day, printed: words }
    : undefined;
}

/**
 * No day still to come is a day a sample was taken, however the page names it ("Collected: 06/14/2027", a year
 * misread): a row's day after `latest` is taken off and waits, unticked, for the person's; one offered for it
 * (`dayOffer`) isn't offered.
 */
const notToCome = (row: ScanRow<LabKey>, latest: string): ScanRow<LabKey> => {
  const { day, dayOffer, ...rest } = row.reading.values;
  const late = !!day && day > latest && row.doubt !== "past";
  const offered = !!dayOffer && dayOffer !== "none" && dayOffer.split("\n")[0]! > latest;
  if (!late && !offered) return row;
  const values = { ...rest, ...(day && !late && { day }), ...(dayOffer && !offered && { dayOffer }) };
  const unsure =
    late && !row.reading.unsure.includes("day")
      ? [...row.reading.unsure, "day" as const]
      : row.reading.unsure;
  return {
    ...row,
    reading: { ...row.reading, values, unsure },
    ...(late && !row.doubt && { doubt: "unsure" as const, byField: true as const }),
  };
};

/**
 * The scanned rows as their days are asked about. A row that asks has no day until it is answered: the one
 * the reader kept, read month first, is nobody's to judge "already here" by, or to save. And a question that
 * needs no asking isn't put: a reading that falls after `latest` (the latest day it can be today, anywhere)
 * is no day a sample was taken, so where one order alone leaves every asked date of a page in the past, the
 * page's rows take their days in that order. No question then, but the day stays in doubt, for the person's
 * tick: nothing opens ticked on a day worked out. A page's dates are written in one order: where none fits all
 * of them, or more than one does, each is asked. So is each where an order can't be one of them at all (one may
 * start with its year, another can't): that leaves an order over, and proves none.
 */
export const labDaysAsked = (rows: readonly ScanRow<LabKey>[], latest: string): ScanRow<LabKey>[] => {
  const asking = rows.flatMap((row) => (asksDay(row) ? [dayReadings(row.reading.values.dayAsked)!] : []));
  const order = (page: string) => {
    const own = asking.filter((one) => one.page === page);
    const all = [...new Set(own.flatMap(({ ways }) => ways.map(({ way }) => way)))];
    if (own.some(({ ways }) => ways.length < all.length)) return null;
    const fits = all.filter((way) =>
      own.every(({ ways }) => ways.some((one) => one.way === way && one.day <= latest)),
    );
    return fits.length === 1 ? fits[0]! : null;
  };
  return rows.map((row) => {
    if (!asksDay(row)) return notToCome(row, latest);
    const { ways, page } = dayReadings(row.reading.values.dayAsked)!;
    const way = order(page);
    const said = way && ways.find((one) => one.way === way)!.day;
    const { day: _, dayAsked, ...rest } = row.reading.values;
    const values = said ? { ...rest, day: said } : { ...rest, dayAsked };
    return { ...row, reading: { ...row.reading, values } };
  });
};

/** A test on a day, as "already here" compares them. */
const onDay = (name: string, day: string) => `${labScanKey(name)}\n${day}`;

/** The group's values as "already here" asks for them: each test on each day it has a value. */
export const labsOnDays = (history: readonly { name: string; day: string }[]): ReadonlySet<string> =>
  new Set(history.map(({ name, day }) => onDay(name, day)));

/** The days of a page's rows, ticked or not, and whether it has rows with none (`planLabSave`'s `undated`). */
export type LabPageDays = { days: readonly string[]; undated?: boolean };

/**
 * Whether a row goes into an entry of its own and not the one that takes `mineDay`: a dated row of another day,
 * on a page with several dates. Rows no day was proved for beside dated ones count as a date of their own. The
 * one rule for the save (`planLabSave`) and for what the review calls "already here".
 */
export const isLabApart = ({ day }: Values, page: LabPageDays, mineDay: string | undefined) =>
  !!day && day !== mineDay && hasSeveralDates(page);
const hasSeveralDates = ({ days, undated }: LabPageDays) => {
  const dates = new Set(days).size;
  return dates > 1 || (dates === 1 && !!undated);
};

/**
 * Whether a scanned value is here already: the entry in hand holds the test (an entry holds a test once,
 * whatever day the page prints) and the row would go into it (not `apart`, `isLabApart`), or the group has a
 * value for that test on that day in any Lab results entry.
 */
export const isLabHere = (
  values: Values,
  results: readonly LabResult[],
  onDays: ReadonlySet<string> = new Set(),
  apart = false,
) =>
  !!values.name?.trim() &&
  ((!apart && results.some((result) => labScanKey(result.name) === labScanKey(values.name!))) ||
    (!!values.day && onDays.has(onDay(values.name, values.day))));

/** What a save is to write, or the row that stops it. */
export type LabSavePlan =
  | {
      /** The entry in hand's values after the save: its own, then the scanned ones that are its. */
      mine: LabResult[];
      /** How many of the scanned values go into the entry in hand. */ mineAdded: number;
      /** How many values it adds in all. */ added: number;
      /** The day a new entry takes. */ day?: string;
      /** A report for each other date on the page, oldest first: a new entry each. */
      others: { day: string; results: LabResult[] }[];
    }
  | { failed: string; row?: number };

/**
 * A save of the ticked rows, planned: each read through the by-hand form's reader and held to the values' own
 * rules; or the first row the form would refuse, with its message.
 *
 * A page with one date, or none, goes whole into the entry in hand, after the values it has; a new entry with
 * no values yet takes the report's day, a stored one keeps its own. A page with several dates is a report a
 * date: a new entry takes the newest, a stored one the date that is its own day (`entry.day`), and every other
 * date becomes an entry of its own (`others`). A row with no day stays with the entry in hand.
 *
 * Whether the page has several dates is the page's (`days`: every row's, ticked or not), not the ticked rows':
 * with one date left ticked it is still a report a date, and a stored entry of another day takes none of it.
 * Rows no day was proved for beside dated ones (`undated`) count as a date of their own.
 *
 * A page no day was proved for has its day said in the review: its rows carry it by then (`settleAll`).
 *
 * A ticked row with a number still in doubt that may be two numbers stops the save: the person picks. So does
 * one whose test came into the entry while the review was open (in `entry.results`, not in `entry.opened`): the
 * review never said it is here.
 */
export function planLabSave({
  ticked,
  days: found,
  undated,
  entry,
  marks,
  words,
}: {
  /** `unsure`: the row's values still in doubt, as the review holds them. */
  ticked: readonly { values: Values; unsure?: readonly LabKey[] }[];
  /** The day of every row the page gave that has one, ticked or not. */
  days: readonly string[];
  /** The page gave a row with no day, in doubt by it as read (looked at since or not): beside a dated row it is another date's. */
  undated?: boolean;
  entry: {
    isNew: boolean;
    /** Its values as they are now: the scanned ones go after them. */ results: readonly LabResult[];
    /** Its values as the review opened, where they may differ. */ opened?: readonly LabResult[];
    /** A stored entry's own day. */ day?: string;
  };
  marks: NumberMarks;
  words: ReadMessages & {
    /** More values than one report holds. */ tooMany: string;
    /** A number still in doubt that may be two. */ twoWays: string;
    /** A row with no day proved or said. */ noDay: string;
    /** A row whose test the entry got meanwhile. */ here: string;
  };
}): LabSavePlan {
  // A number that may be two ("250.000") is never saved as either on a tick alone: it is picked first.
  const open = ticked.findIndex(({ values, unsure }) => undecided(values, unsure ?? [], marks));
  if (open >= 0) return { failed: words.twoWays, row: open };
  // As the review opened, which said where the rows go: a value that came in since doesn't change that.
  const fresh = entry.isNew && !(entry.opened ?? entry.results).length;
  // Nor is a row whose day nobody proved or said saved on a guess at it, where the day is the scan's to give:
  // a stored entry has its own, and a row ticked there goes on it.
  // Nor one whose printed date is still asked about, on any entry: its day is the answer's. Nor one whose own
  // date can't be read, a past result's too (`dayApart`): it is another day's than the entry's.
  const noDay = ticked.findIndex(
    ({ values, unsure }) =>
      (!values.day && !!values.dayApart) ||
      (!!unsure?.includes("day") && ((fresh && !values.day) || !!dayReadings(values.dayAsked))),
  );

  if (noDay >= 0) return { failed: words.noDay, row: noDay };
  const days = [...new Set(ticked.flatMap(({ values }) => (values.day ? [values.day] : [])))].sort();
  // Rows nobody could date beside dated ones are no part of that date's report: a stored entry of another
  // day takes no dated row then, as with two dates (an older date's column beside an undated Result column).
  const page = { days: [...found, ...days], undated };
  const several = hasSeveralDates(page);
  const mineDay = !several ? days[0] : fresh ? days.at(-1) : entry.day;
  const isMine = (values: Values) => !isLabApart(values, page, mineDay);
  /** The rows at `rows` (places among the ticked) read after `held`, or the row that stops them. */
  const read = (rows: readonly number[], held: readonly LabResult[]) => {
    const stored = held.map((result, key) => resultBlock(key, result, marks));
    const scanned = rows.map((row, i): ResultBlock => ({
      ...resultBlock(stored.length + i, null, marks),
      draft: draftOf(ticked[row]!.values, marks),
    }));
    if (stored.length + scanned.length > LAB_VALUE_LIMITS.results)
      return { failed: words.tooMany, ...(several && { row: rows[0]! }) };
    const got = readResults([...stored, ...scanned], held, marks, words);
    if (got.ok) return { results: got.results };
    const [key, fields] = [...got.errors.entries()].sort(([a], [b]) => a - b)[0] ?? [];
    const message = Object.values(fields ?? {})[0];
    if (key === undefined || !message || key < stored.length)
      return { failed: got.listError ?? words.generic };
    return { failed: message, row: rows[key - stored.length]! };
  };
  const places = ticked.map((_, row) => row);
  const mineRows = places.filter((row) => isMine(ticked[row]!.values));
  if (entry.opened) {
    const keys = (results: readonly LabResult[]) => new Set(results.map(({ name }) => labScanKey(name)));
    const [now, opened] = [keys(entry.results), keys(entry.opened)];
    const row = mineRows.find((one) => {
      const key = labScanKey(ticked[one]!.values.name ?? "");
      return now.has(key) && !opened.has(key);
    });
    if (row !== undefined) return { failed: words.here, row };
  }
  const mine = read(mineRows, entry.results);
  if ("failed" in mine) return mine;
  const others: { day: string; results: LabResult[] }[] = [];
  for (const day of several ? days.filter((one) => one !== mineDay) : []) {
    const report = read(
      places.filter((row) => ticked[row]!.values.day === day),
      [],
    );
    if ("failed" in report) return report;
    others.push({ day, results: report.results });
  }
  const day = fresh ? (mineDay ?? undefined) : undefined;
  return {
    mine: mine.results,
    mineAdded: mineRows.length,
    added: ticked.length,
    ...(day && { day }),
    others,
  };
}

/**
 * An entry's values with a scan's taken out again, for its Undo: only those still as the scan `added` them. One
 * changed since is somebody's own, and what else the entry holds by now stays.
 */
export const withoutScanned = (now: readonly LabResult[], added: readonly LabResult[]) =>
  now.filter((result) => !added.some((one) => sameValue(one, result)));

/** One scan's readings, as far as joining pages looks at them. */
type LabPages = { readings: readonly { kind: string; rows: string }[] };
const labRowsOf = ({ readings }: LabPages) =>
  readings.flatMap((reading) =>
    reading.kind === "labResults" && reading.rows === "many" && "found" in reading
      ? (reading.found as readonly Pick<ScanRow<LabKey>, "reading">[])
      : [],
  );
/**
 * Whether a page scanned after a report is more of that report ("Done, scan another"): no day on the page
 * that the report so far doesn't have (a second page has none). Never where either asks which day a printed
 * date is: the two may be two reports, and their questions couldn't be told apart.
 */
export const labReportGrows = (report: LabPages, page: LabPages) => {
  const [before, after] = [labRowsOf(report), labRowsOf(page)];
  const has = new Set(before.flatMap((row) => row.reading.values.day ?? []));
  return (
    ![...before, ...after].some(asksDay) &&
    after.every(({ reading: { values } }) => !values.day || has.has(values.day))
  );
};
