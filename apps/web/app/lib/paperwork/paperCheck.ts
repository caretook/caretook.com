import type { ContactField, PaperField, PaperRead, ScanRow } from "@caretook/data/domain";
import type { Language } from "@caretook/data/language";
import type { MedicationRow } from "../medications/medications.sync";
import type { LocalProvider, ProviderRow } from "../providers/providers.sync";
import type { PagesRead, ScanPicture } from "../scan/scanFound";
import type { ReviewRow } from "../scan/reviewRows";
import type { SyncDb } from "../sync";
import type { TagRow } from "../tags/tags.sync";
import type { PickedPaper } from "../../components/paperwork/PaperFiles";
import type { GroupDoseRow } from "./groupDoses.sync";
import type { FindClock, PaperGroup } from "./paperFinds";
import type { CheckField, CheckValues } from "./paperKinds";
import type { PaperStill } from "./readPaper";
import type { PaperReaders } from "./sortPaper";
import type { PaperAct, PaperMedication, PaperRow, SameMedicine } from "./paperRows";

import { isWholeMoment, saysStop } from "@caretook/data/domain";
import { MEDICATION_LIMITS } from "@caretook/data/schema";
import { isOtherStrength, isSameName } from "../medications/scannedMedications";
import { medicationsQuery, toMedications } from "../medications/medications.sync";
import { checkListed } from "../medications/listQuestions";
import { providersQuery, toProviders } from "../providers/providers.sync";
import { foldName } from "../providers/providerImport";
import { sameContact } from "../providers/scannedContacts";
import { pagesOf } from "../scan/readStill";
import { findPieces } from "../scan/rowStrip";
import { tagsQuery } from "../tags/tags.sync";
import { readRows } from "../timeline/timeline.sync";
import { groupDosesQuery } from "./groupDoses.sync";
import { findKey, findRows } from "./paperFinds";
import { paperGroup } from "./paperFinds.sync";
import { givenTimes } from "./paperPlan";
import { isFind, isMedicine, partOf } from "./paperKinds";
import { paperActs } from "./paperRows";
import { sortPaper } from "./sortPaper";

// A paper on its way into its check: what was read of it, and what the group has at that moment. The check's
// own field `which` (the medication a row means, where several current ones share its name) is no value of the
// paper: it is the person's pick.

/**
 * The tag of what a hospital gave, in every language it may stand in: a group whose members read different ones
 * has the one tag. Always in the build, never loaded: a paper is saved offline too. `paperCheck.test.ts` holds
 * each to its catalog's `paper.tag`.
 */
export const HOSPITAL_TAGS: Readonly<Record<Language, string>> = { en: "In hospital", es: "En el hospital" };

export type { CheckField, CheckValues } from "./paperKinds";

/**
 * What the paper itself is saved with, as the check stands: its title, day and summary, the hospital's tag, the
 * suggested contact and event taken for it, by id, and whether the paper is kept at all (`keep`).
 */
export type PaperHead = {
  title: string;
  day: string;
  summary: string;
  tagged: boolean;
  about: string | null;
  event: string | null;
  keep: boolean;
};

/** A paper as its check takes it. `read`: null where no file gave words (the paper is kept all the same). */
export type PaperChecked = {
  files: readonly PickedPaper[];
  /** Every file's words as one text; null where no file gave any. */
  still: PaperStill["still"];
  read: PaperRead | null;
  /** The people and places the paper names (`contactRows`), as a page of contacts gives them. */
  named: readonly ScanRow<ContactField>[];
  pages?: PagesRead;
  /** The paper's photos, for the check's questions. In memory only. */
  pictures?: readonly ScanPicture[];
  /** Photos kept without being read (the website reads none), and files that gave no words. */
  unread: number;
  failed: number;
  /** The group's medications, stopped ones too. */
  medications: readonly (PaperMedication & { title: string })[];
  /** When each medication already has a given dose. */
  given: Readonly<Record<string, readonly string[]>>;
  tags: readonly { id: string; name: string }[];
  /** The group's contacts. */
  contacts: readonly LocalProvider[];
  /** Its care periods, and the events, to-dos and conditions such a paper may print again. */
  group: PaperGroup;
};

/** The group's contacts, as this device has them now. */
export const paperContacts = async (db: SyncDb, groupId: string): Promise<LocalProvider[]> =>
  toProviders(await readRows<ProviderRow>(db, providersQuery(groupId)));

/** The group's medications as a paper's rows are judged by them, as this device has them now. */
export const paperMedications = async (db: SyncDb, groupId: string) =>
  toMedications(await readRows<MedicationRow>(db, medicationsQuery(groupId))).map(
    ({ id, name, strength, directions, schedule, dose, status }) => ({
      id,
      name,
      strength,
      directions,
      schedule,
      dose,
      status,
      title: [name, strength].filter(Boolean).join(" "),
    }),
  );

/** When each of the group's medications has a given dose, as this device has them now. */
export const paperGiven = async (db: SyncDb, groupId: string) =>
  givenTimes(await readRows<GroupDoseRow>(db, groupDosesQuery(groupId)));

/** The group's tags, as this device has them now. */
export const paperTags = async (db: SyncDb, groupId: string) =>
  (await readRows<TagRow>(db, tagsQuery(groupId))).map(({ id, name }) => ({ id, name: name ?? "" }));

/** What the group has now, beside what was read of a paper's `files`. */
export async function paperChecked(
  db: SyncDb,
  groupId: string,
  files: readonly PickedPaper[],
  { still, unread, failed, pictures }: PaperStill,
  readers: PaperReaders,
): Promise<PaperChecked> {
  const { read, named } = still ? await sortPaper(still, readers) : { read: null, named: [] };
  const [medications, given, tags, contacts, group] = await Promise.all([
    paperMedications(db, groupId),
    paperGiven(db, groupId),
    paperTags(db, groupId),
    paperContacts(db, groupId),
    paperGroup(db, groupId, read?.finds ?? []),
  ]);
  const pages = still ? pagesOf(still.text) : undefined;
  return {
    files,
    still,
    read,
    named,
    ...(pages && { pages }),
    ...(pictures && { pictures }),
    unread,
    failed,
    medications,
    given,
    tags,
    contacts,
    group,
  };
}

const asPaperRow = ({ values, source, told }: PaperRow & { values: CheckValues }): PaperRow => ({
  values,
  source,
  ...(told && { told }),
});

/** The medication each row's `which` picks, by the row's place. */
const picksOf = (rows: readonly { values: CheckValues }[]) =>
  new Map(rows.flatMap(({ values }, at) => (values.which ? [[at, values.which] as const] : [])));

/** Every row's act as the rows stand (`paperActs`), their picks taken. */
export const actsOf = (
  rows: readonly (PaperRow & { values: CheckValues })[],
  medications: readonly PaperMedication[],
  same?: SameMedicine,
): PaperAct[] => paperActs(rows.map(asPaperRow), medications, picksOf(rows), same);

/**
 * A home row's act by itself, by what the group has, for what an edit of it may turn it into. What a row says
 * and what a save writes go by `actsOf`: another row may be the one the group has.
 */
export const homeAct = (
  values: CheckValues,
  medications: readonly PaperMedication[],
  same?: SameMedicine,
): PaperAct | null =>
  partOf(values) !== "home"
    ? null
    : (paperActs([{ values, source: "" }], medications, picksOf([{ values }]), same)[0] ?? null);

/**
 * The medications a row may mean where its name is several of them, with its own pick aside: the person says
 * which. Null for a row that means one, or none.
 */
export const pickOf = (
  values: CheckValues,
  medications: readonly PaperMedication[],
  same?: SameMedicine,
): readonly string[] | null => {
  const [act] = paperActs([{ values, source: "" }], medications, undefined, same);
  return act?.act === "pick" ? act.ids : null;
};
/** Whether such a row still waits for the person's word. */
export const waitsForPick = (values: CheckValues, ...group: [readonly PaperMedication[], SameMedicine?]) =>
  !!pickOf(values, ...group) && !values.which;

/** An act that changes what the group has, or can't yet say which of it: never the app's to tick. */
export const actsOnGroup = (act: PaperAct | null) =>
  act?.act === "stop" || act?.act === "change" || act?.act === "pick";

/**
 * A row under the name its paper prints, where no list knows it (a fluid, often): that name is in doubt, for
 * the person's own look, and nobody types what stands there already.
 */
const printedName = (row: ScanRow<PaperField>): ScanRow<PaperField> => {
  const { values, unsure } = row.reading;
  if (values.part !== "given" || values.name || !values.nameRead) return row;
  const { byField: _, ...rest } = row;
  return {
    ...rest,
    reading: {
      ...row.reading,
      values: { ...values, name: values.nameRead.slice(0, MEDICATION_LIMITS.name) },
      unsure: ["name", ...unsure],
    },
    doubt: "unsure",
    byField: true,
  };
};

/** A medicine's name without its salt and form, near enough to ask by: its first word. */
const firstWord = (name: string | undefined) => name?.toLowerCase().match(/\p{L}+/u)?.[0];

/**
 * A paper's rows, each with the photo its lines are in, where the paper is several. One whose lines stand in none of
 * them, or in more than one, says so: its words are shown and no piece, for it may be another page's.
 */
export const inPhotos = <Key extends string>(
  rows: readonly ScanRow<Key>[],
  pictures: readonly ScanPicture[] | undefined,
): ScanRow<Key>[] => {
  if (!pictures || pictures.length < 2) return [...rows];
  return rows.map((row) => {
    const printed = row.source.split("\n").filter((line) => line.trim());
    const own = pictures.flatMap(({ lines }, at) =>
      printed.every((line) => findPieces(lines, line)) ? [at] : [],
    );
    return { ...row, photo: own.length === 1 ? own[0]! : -1 };
  });
};

/** A given medicine's values that say when, in the order they are asked. */
export const MOMENTS = ["first", "last", "times"] as const;
/** The moments a given row prints, whole or not, in their order. */
export const momentsOf = ({ times, first, last }: CheckValues) => [
  ...new Set(times ? times.split(/\s+/) : [first, last].filter((one) => one !== undefined)),
];

/**
 * A given row without the doubt of a moment short of its day or its time: no dose is logged at it, the row says so,
 * and nobody at home can answer for a time the paper doesn't print. One read whole and doubted is still asked about,
 * with the short ones beside it: which of a cell's times is in doubt isn't said.
 */
const unlogged = <Key extends string>(row: ScanRow<Key>): ScanRow<Key> => {
  const values: CheckValues = row.reading.values;
  const short = MOMENTS.filter((key) => !values[key]?.split(/\s+/).some(isWholeMoment)) as readonly string[];
  const unsure = row.reading.unsure.filter((key) => !short.includes(key));
  if (values.part !== "given" || unsure.length === row.reading.unsure.length) return row;
  const { doubt, byField, ...rest } = row;
  const gone = byField && !unsure.length;
  return {
    ...rest,
    reading: { ...row.reading, unsure },
    ...(doubt && !gone && { doubt }),
    ...(byField && !gone && { byField }),
  };
};

/**
 * The printed words that say to stop a medicine: its own lines, or where they don't say it the nearest line over them
 * that does (a heading), with them.
 */
export const stopWords = (source: string, lines: readonly { text: string }[]) => {
  const own = source.split("\n").filter((line) => line.trim());
  if (own.some(saysStop)) return own.join("\n");
  const at = lines.findIndex(({ text }) => plain(text) === plain(own[0] ?? ""));
  const heading = lines
    .slice(0, Math.max(0, at))
    .filter(({ text }) => saysStop(text))
    .at(-1);
  return [...(heading ? [heading.text.trim()] : []), ...own].join("\n");
};

/** What one tick writes of a home row where nobody said its directions are right: the group's own stand. */
export const actAsSaid = (act: PaperAct, { said }: Pick<ReviewRow<CheckField>, "said">): PaperAct =>
  act.act !== "change" || said ? act : { ...act, now: { ...act.now, directions: act.was.directions } };

const plain = (line: string) => line.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * A row's word about its page (`why`) without the lines that are a row themselves: "STOP taking" beside a
 * medicine is that medicine's own row here, and says what it does there. A row that waits on its page alone
 * keeps the word whole.
 */
const saidOnce = (found: readonly ScanRow<PaperField>[]) => {
  const own = new Set(found.map(({ source }) => plain(source)));
  return (row: ScanRow<PaperField>): ScanRow<PaperField> => {
    if (!row.why || row.doubt === "page") return row;
    const { why, ...rest } = row;
    const lines = why.lines.filter((line) => !own.has(plain(line)));
    return lines.length || why.order ? { ...rest, why: { ...why, lines } } : rest;
  };
};

/**
 * Whether adding a home row may make a second copy of one the group has: another form of it, or a medicine the
 * paper changes that matches none of theirs (typed another way, "Metoprolol 25 mg"). The person says.
 */
const mayBeTheirs = (act: PaperAct | undefined, { said }: CheckValues) =>
  act?.act === "add" && (!!act.beside || said === "change");

/**
 * The paper's rows as the check opens with them. A row that would stop or change a medication of the group's
 * is in doubt by the row (unticked, counted as needing a look, passed over by "Tick all"); one whose name
 * several current medications share waits for the person's pick (`which`).
 */
export function checkRows(
  found: readonly ScanRow<PaperField>[],
  medications: readonly PaperMedication[],
  same?: SameMedicine,
): ScanRow<CheckField>[] {
  // Its hospital doses alone would save a medicine as stopped that the paper may well say to take at home.
  const acts = paperActs(
    found.map(({ reading, source }) => ({ values: reading.values, source })),
    medications,
    undefined,
    same,
  );
  const homeOpen = (at: number) => {
    const act = acts[at];
    if (act?.act !== "given") return false;
    // Rows for home that are several medicines, or one that prints its salt another way ("metoprolol succ",
    // "metoprolol succinate"): a record of its own may be a copy of one the person takes.
    if (act.onto === "new") {
      const name = ({ values }: { values: CheckValues }) => values.name ?? values.nameRead;
      const own = name(found[at]!.reading);
      return found.some(
        ({ reading }) =>
          reading.values.part !== "given" &&
          ((same ?? isSameName)(name(reading), own) ||
            (!!firstWord(own) && firstWord(name(reading)) === firstWord(own))),
      );
    }
    if (!("row" in act.onto)) return false;
    // Unticked by the reading, or below, as one the group may have.
    const home = acts[act.onto.row];
    const { doubt, reading } = found[act.onto.row]!;
    return home?.act === "add" && (!!doubt || mayBeTheirs(home, reading.values));
  };
  return (
    found
      // Directions whose own words disagree about how often are asked about by themselves, as a list's are.
      .map((row) => (row.reading.values.part === "given" ? row : checkListed<PaperField>([row])[0]!))
      .map((row, at) => (!row.doubt && homeOpen(at) ? { ...row, doubt: "unsure" as const } : row))
      .map(saidOnce(found))
      .map(unlogged)
      .map(printedName)
      .map((row, at): ScanRow<CheckField> => {
        const act = acts[at]!;
        // Several share its name, and the medicine's row for home says which: that one is its pick too.
        if (
          act.act === "given" &&
          act.onto !== "new" &&
          "id" in act.onto &&
          pickOf(row.reading.values, medications, same)
        )
          return {
            ...row,
            reading: { ...row.reading, values: { ...row.reading.values, which: act.onto.id } },
          };
        if (mayBeTheirs(act, row.reading.values)) return { ...row, doubt: row.doubt ?? "unsure" };
        if (!actsOnGroup(act)) return row;
        if (act?.act === "pick")
          return {
            ...row,
            reading: { ...row.reading, unsure: [...row.reading.unsure, "which"] },
            doubt: row.doubt ?? "unsure",
            ...(!row.doubt && { byField: true as const }),
          };
        // Not by a field: nothing typed answers it, only the person's own tick or their look (Done).
        const { byField: _, ...rest } = row;
        return { ...rest, doubt: "unsure" };
      })
  );
}

/**
 * The contacts a paper names, as rows of its check. Each opens ticked or not as a page of contacts opens it; one the
 * group has is "Already here", and its tick links it to the paper.
 */
export const contactRowsOf = ({ named, read }: Pick<PaperChecked, "named" | "read">): ScanRow<CheckField>[] =>
  named.map((row) => {
    const { placeName, ...values } = row.reading.values;
    // The paper's own title stands where a letterhead would: nobody works there.
    const titled = !!placeName && !!read?.title && foldName(placeName) === foldName(read.title);
    if (!titled)
      return { ...row, reading: { ...row.reading, values: { ...row.reading.values, part: "contact" } } };
    const unsure = row.reading.unsure.filter((key) => key !== "placeName");
    const { doubt, byField, ...rest } = row;
    const asks = !byField || unsure.length > 0;
    return {
      ...rest,
      reading: { values: { ...values, part: "contact" }, unsure },
      ...(doubt && asks && { doubt }),
      ...(byField && asks && { byField }),
    };
  });

/** Its stay, visits, things to book and conditions, as rows of its check (`findRows`). */
export const findRowsOf = ({ read, group }: Pick<PaperChecked, "read" | "group">, clock: FindClock) =>
  findRows(read?.finds ?? [], group, clock);

/** A row as a reading gives it, for telling whether it stood before. */
type ReadRow = Pick<ReviewRow<CheckField>, "values" | "source">;

/** Whether these printed lines hold this value, a name's without its brands. */
const prints = (source: string, value: string | undefined) => {
  const words = (text: string) =>
    ` ${text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}.]+/gu, " ")
      .trim()} `;
  const own = words((value ?? "").replace(/\(.*\)/, ""));
  return !!own.trim() && words(source).includes(own);
};

/** Each row of a paper read again as it stood before; none for one that is new. */
function stoodAs(
  before: readonly ReviewRow<CheckField>[],
  now: readonly ReadRow[],
): (ReviewRow<CheckField> | undefined)[] {
  const left = [...before];
  /** What a row that is no medicine is told by, wherever it is printed. */
  const keyOf = (values: CheckValues) =>
    isMedicine(values) ? "" : isFind(values) ? findKey(values) : sameContact(values);
  const sameName = (one: ReadRow, other: ReadRow) =>
    isMedicine(other.values)
      ? isSameName(one.values.name, other.values.name)
      : keyOf(one.values) === keyOf(other.values);
  const linesOf = ({ source }: ReadRow) =>
    source
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  const found = now.map((row) => {
    // A contact is one wherever a page prints it: another page may name it first.
    const who = keyOf(row.values);
    const alike = (one: ReadRow) =>
      one.values.part === row.values.part &&
      (one.source === row.source || (!!who && keyOf(one.values) === who));
    // One line may name several medicines ("STOP: ibuprofen, naproxen"): then its name says which.
    const several = before.filter(alike).length > 1 || now.filter(alike).length > 1;
    const at = left.findIndex((one) => alike(one) && (!several || sameName(one, row)));
    return at < 0 ? undefined : left.splice(at, 1)[0];
  });
  // A medicine another page prints too has that page's lines with its own, or that page's alone, and a line may go
  // on for longer with more pages to tell it by: it is the same row still. The surest sign is asked of every row first.
  const signs: ((one: ReviewRow<CheckField>, row: ReadRow) => boolean)[] = [
    (one, row) => {
      const printed = linesOf(row);
      return (
        isSameName(one.values.name, row.values.name) &&
        linesOf(one).every((line) => printed.some((now) => now.startsWith(line) || line.startsWith(now)))
      );
    },
    (one, row) => isSameName(one.values.name, row.values.name) && sameStrength(one, row),
    // One the person renamed is told by the name its lines print.
    (one, row) => one.edited && prints(one.source, row.values.name) && sameStrength(one, row),
  ];
  for (const same of signs)
    now.forEach((row, i) => {
      if (found[i] || !isMedicine(row.values)) return;
      const at = left.findIndex((one) => one.values.part === row.values.part && same(one, row));
      if (at >= 0) found[i] = left.splice(at, 1)[0];
    });
  return found;
}

/** Another strength is another row, unless the person typed theirs over the one its lines print. */
const sameStrength = (one: ReviewRow<CheckField>, row: ReadRow) =>
  !isOtherStrength(row.values.strength, { strength: one.values.strength ?? null }) ||
  (one.edited && prints(one.source, row.values.strength));

/**
 * How many lines of a paper's text one printed line of a row may always be spread over: a table's cells, a wrapped
 * line. A longer one may take a line for each of its words, as a wide table's row does.
 */
const SPREAD = 8;

/**
 * Those of these rows whose printed lines the paper's files still have, each line's words close together: with a
 * file taken out, the rows that were its own are left out.
 */
export const printedIn = <Row extends Pick<ReviewRow, "source">>(
  rows: readonly Row[],
  still: PaperStill["still"],
): Row[] => {
  const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const lines = still?.text.lines.map(({ text }) => words(text)).filter((line) => line.length) ?? [];
  const near = new Map<number, Set<string>[]>();
  /** The words of each `spread` lines that stand together. */
  const nearBy = (spread: number) => {
    const all = near.get(spread) ?? lines.map((_, at) => new Set(lines.slice(at, at + spread).flat()));
    near.set(spread, all);
    return all;
  };
  return rows.filter(({ source }) =>
    source.split("\n").every((line) => {
      const own = words(line);
      return nearBy(Math.max(SPREAD, own.length)).some((said) => own.every((word) => said.has(word)));
    }),
  );
};

/** What the person ticked, changed or looked at. */
const isWorked = (row: ReviewRow<CheckField>) => !!(row.edited || row.own || row.unticked);

/**
 * The rows of `before` the person worked on that no row of `now` is: a page or a file more never takes them away, so
 * they stand in the check as rows of their own.
 */
export const strayRows = (
  before: readonly ReviewRow<CheckField>[],
  now: readonly ScanRow<CheckField>[],
): ScanRow<CheckField>[] => {
  const stood = new Set(
    stoodAs(
      before,
      now.map(({ reading: { values }, source }) => ({ values, source })),
    ),
  );
  return before
    .filter((row) => !stood.has(row) && (isWorked(row) || !!row.typed))
    .map(({ values, unsure, source, photo, from, told, doubt }) => ({
      reading: { values, unsure },
      source,
      ...(photo !== undefined && { photo }),
      ...(from && { from }),
      ...(told && { told }),
      ...(doubt && { doubt }),
    }));
};

/**
 * The rows of `before` that went with a file taken out: no row of the new reading is one (`now`, or `kept` with what
 * the person had done carried over).
 */
export const goneRows = (
  before: readonly ReviewRow<CheckField>[],
  now: readonly ReviewRow<CheckField>[],
  kept: readonly ReviewRow<CheckField>[],
) => {
  const stood = new Set(stoodAs(before, now));
  return before.filter(
    (one) =>
      !stood.has(one) &&
      !kept.some((row) => row.source === one.source && row.values.part === one.values.part),
  );
};

const isMoment = (key: string) => (MOMENTS as readonly string[]).includes(key);

/**
 * What a given row the person worked on takes of another reading that prints it on other lines: all of it where the
 * row was only ticked; its moments alone where something else of it was edited; nothing where the moments are the
 * person's own, or are the same.
 */
const dosesTaken = (
  was: ReviewRow<CheckField>,
  row: ReviewRow<CheckField>,
): Pick<ReviewRow<CheckField>, "values" | "unsure"> | null => {
  if (row.values.part !== "given" || row.source === was.source) return null;
  if (!was.edited) return row;
  if (was.byHand?.some(isMoment) || momentsOf(row.values).join() === momentsOf(was.values).join())
    return null;
  const { first: _first, last: _last, times: _times, ...own } = was.values;
  const moments = Object.fromEntries(Object.entries(row.values).filter(([key]) => isMoment(key)));
  return {
    values: { ...own, ...moments },
    unsure: [...was.unsure.filter((key) => !isMoment(key)), ...row.unsure.filter(isMoment)],
  };
};

/** Whether these say anything the others don't, or leave out what they say. The same moments may be kept either way. */
const isOther = (one: CheckValues, other: CheckValues) =>
  momentsOf(one).join() !== momentsOf(other).join() ||
  [...new Set([...Object.keys(one), ...Object.keys(other)])].some(
    (key) => !isMoment(key) && (one[key as CheckField] ?? "") !== (other[key as CheckField] ?? ""),
  );

/**
 * The rows of a paper read again with a page more (or less), with what the person had done to the ones that
 * still stand: a row printed as it was before keeps its values, its tick and their look at it.
 */
export function carriedOver(
  before: readonly ReviewRow<CheckField>[],
  now: readonly ReviewRow<CheckField>[],
): ReviewRow<CheckField>[] {
  const stood = stoodAs(before, now);
  return now.map((row, i) => {
    const was = stood[i];
    const worked = was && isWorked(was);
    // What stands half-typed in a box is nobody's answer yet: the row is the new reading's, with the box as it was.
    if (!worked) return was?.typed ? { ...row, typed: was.typed } : row;
    // Another page may print more doses of a medicine given: the row has them too.
    const more = dosesTaken(was, row);
    /**
     * The new reading brings what the person hasn't looked at: another value, or a doubt in one that stood. An
     * edited row takes new moments alone, so it asks only where those are in doubt, by themselves or by their
     * lines: a value they answered isn't asked about again.
     * One whose own moments were still in doubt keeps that doubt, as one of its lines, though the new moments are
     * clear: nobody has looked at any of them, so it waits for a look on purpose.
     */
    const asks =
      more &&
      (was.edited
        ? !row.byField || more.unsure.some(isMoment)
        : isOther(more.values, was.values) || more.unsure.some((key) => !was.unsure.includes(key)));
    // What the new page puts in doubt waits for a look, unless the person has had theirs at the whole row. One in
    // doubt already, ticked all the same, waits again for what is newly in doubt.
    const turned =
      row.doubt && (was.doubt || (was.edited && more) ? asks : more || (!was.checked && !was.own));
    return {
      ...was,
      id: row.id,
      photo: row.photo,
      ...(more && { values: more.values, unsure: more.unsure, source: row.source, from: row.from }),
      ...(turned && {
        doubt: row.doubt,
        byField: row.byField,
        ticked: false,
        // The look and the tick they had were not at this.
        checked: undefined,
        own: undefined,
      }),
    };
  });
}

/**
 * The order the rows of a paper read on stand in, by their places in `now`: those that stood `before` first, as they
 * are, then the new ones (`added`, how many), so each is the last of its part of the check.
 */
export function newLast(before: readonly ReviewRow<CheckField>[], now: readonly ReadRow[]) {
  const stood = stoodAs(before, now);
  const added = now.flatMap((_, at) => (stood[at] ? [] : [at]));
  const kept = before.flatMap((row) => {
    const at = stood.indexOf(row);
    return at < 0 ? [] : [at];
  });
  return { turn: [...kept, ...added], added: added.length };
}

/** What a ticked row is saved by: its place among the rows, its act and its values. */
export const tickedOf = <Row extends Pick<ReviewRow<CheckField>, "id" | "values" | "unsure" | "source">>(
  ticked: readonly Row[],
  all: readonly Row[],
  medications: readonly PaperMedication[],
  same?: SameMedicine,
) => {
  const acts = actsOf(all, medications, same);
  return ticked.flatMap((row) => {
    const at = all.findIndex((one) => one.id === row.id);
    const act = acts[at];
    return act ? [{ key: at, act, row }] : [];
  });
};
