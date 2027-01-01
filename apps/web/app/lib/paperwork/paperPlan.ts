import type { ScannedContact, ScannedPaperRow } from "@caretook/data/domain";
import type {
  MedicationContentInput,
  MedicationSchedule,
  MedicationUpdateInput,
  PassLike,
} from "@caretook/data/schema";
import type { Dosing } from "../medications/listedUpdate";
import type { ImportPlan } from "../providers/providerImport";
import type { ContactHere } from "../providers/scannedContacts";
import type { FindClock, FindTicked, PaperFindsPlan, PaperGroup } from "./paperFinds";
import type { PaperAct, PaperDosing, SameMedicine } from "./paperRows";

import { zonedInstant } from "@caretook/data/domain";
import { MEDICATION_LIMITS, tagKey } from "@caretook/data/schema";
import { dosingUpdate } from "../medications/listedUpdate";
import { isSameName, listedMedicationInput, strengthKey } from "../medications/scannedMedications";
import { planScannedContacts } from "../providers/scannedContacts";
import { EMPTY_GROUP, NO_FINDS, planFinds } from "./paperFinds";

// Everything one save of a paper writes, as plain data: no database. A medication the save itself adds is named by
// the paper's row that adds it; a contact has its id from here, as a page of contacts' plan gives it. Pure.

/** A ticked row: its place among the paper's rows, its act (`paperActs`) and what it reads as. */
export type PaperTicked = { key: number; act: PaperAct; draft: ScannedPaperRow };

/** A ticked contact: its place among the paper's rows, what it reads as, and the group's own it is, if it is one. */
export type PaperContactTicked = { key: number; draft: ScannedContact; here: string | null };

export type PaperContext = {
  /** Whether the person may add medications, doses and links. Who may not saves the paper alone. */
  canWrite: boolean;
  /** The entry as the person left it: `day` as "2026-12-21", `time` as "14:30" or null for all day. */
  paper: { title: string | null; day: string; time: string | null; summary: string | null };
  /** The care recipient's time zone: the paper's clock. */
  timeZone: string;
  /** When each of the group's medications already has a given dose (ISO 8601), by the medication's id. */
  given: Readonly<Record<string, readonly string[]>>;
  /** The group's tags. */
  tags: readonly { id: string; name: string }[];
  /**
   * The tag of what a hospital gave: `name` in the person's language, `names` in every language it may stand
   * in. Null: switched off, and nothing is tagged.
   */
  hospitalTag: { name: string; names: readonly string[] } | null;
  /** The note of a medicine's last hospital dose where it is taken at home after, in the person's language. */
  lastDoseNote: string;
  /** The group's med times, which its schedules are read by. */
  passes: readonly Pick<PassLike, "id" | "timing">[];
  /** Whether two names are one medicine's (`paperActs`' own). */
  same?: SameMedicine;
  /** The contacts the person ticked, and the group's own. */
  contacts?: readonly PaperContactTicked[];
  contactsHere?: readonly ContactHere[];
  /** The stay, visits, to-dos and conditions the person ticked, what the group has beside them, and the hour it is. */
  finds?: readonly FindTicked[];
  group?: PaperGroup;
  now?: Date;
  /** The suggested links the person took: a contact it is about and an event it belongs to, by id. */
  taken?: { about: string | null; event: string | null };
  /** False: the paper itself isn't kept, only what is ticked is saved. */
  keep?: boolean;
};

/** A medication of the group, or one this save adds (by the row that adds it: `PaperPlan.medications`). */
export type PaperMedicationRef = { id: string } | { row: number };

/**
 * What one save writes, in the order it is written: `contacts`, `medications`, `changes`, the periods and
 * conditions of `finds`, `entry`, `doses`, `tag`, the visits and to-dos of `finds`, `links`, `about`, `events`,
 * `todoLinks`. A paper that isn't kept has no `entry`, and so none of those last four: they are the paper's own.
 */
export type PaperPlan = {
  entry: {
    title: string | null;
    day: string;
    time: string | null;
    summary: string | null;
    timeZone: string;
  } | null;
  /** New medications, each with its "started" entry. `tagged`: it takes the plan's `tag`. */
  medications: readonly { row: number; content: MedicationContentInput; tagged: boolean }[];
  /**
   * Stops and changes of the group's medications. `judged`: the fields the row was judged by, as they were; the
   * save refuses where they are no longer so, and an Undo puts them back.
   */
  changes: readonly {
    row: number;
    id: string;
    judged: PaperDosing & { schedule?: MedicationSchedule; status: "current" };
    patch: MedicationUpdateInput;
  }[];
  /** The doses to log, oldest first. Every one takes the plan's `tag`. */
  doses: readonly {
    row: number;
    medication: PaperMedicationRef;
    dose: {
      occurredAt: string;
      timeZone: string;
      status: "given";
      amount: string | null;
      note: string | null;
    };
  }[];
  /** The tag of the plan's doses and `tagged` medications: one the group has, or one to make. Null: none. */
  tag: { id: string } | { create: string } | null;
  /** The medications the paper is linked to. */
  links: readonly PaperMedicationRef[];
  /** The new contacts, and the places made for them (`planScannedContacts`). A row's `sourceId`: the paper's row. */
  contacts: Pick<ImportPlan, "rows" | "links">;
  /** The contacts the paper is linked to, the group's own and new ones, by id: whom it is about. */
  about: readonly string[];
  /** The events the paper is linked to, by id: the visit it came from, and those it prints. */
  events: readonly string[];
  /** The stay, visits, to-dos and conditions to add. */
  finds: PaperFindsPlan;
  /** The to-dos the paper is linked to, the group's own and new ones, by id. */
  todoLinks: readonly string[];
};

const NO_CONTACTS: PaperPlan["contacts"] = { rows: [], links: [] };

/** The new contacts among the ticked ones, and every one of them the paper is linked to. */
function planContacts({
  contacts = [],
  contactsHere = [],
  taken,
  keep = true,
}: PaperContext): Pick<PaperPlan, "contacts" | "about" | "events"> {
  const fresh = contacts.filter(({ here }) => !here);
  const { rows, links } = planScannedContacts(
    fresh.map(({ draft }) => draft),
    contactsHere,
  );
  const idOf = new Map(
    rows.flatMap(({ id, sourceId }) => (sourceId ? [[fresh[Number(sourceId)]!.key, id] as const] : [])),
  );
  return {
    contacts: {
      rows: rows.map((row) => ({
        ...row,
        sourceId: row.sourceId && String(fresh[Number(row.sourceId)]!.key),
      })),
      links,
    },
    about: keep
      ? [
          ...new Set(
            [taken?.about ?? [], contacts.flatMap(({ key, here }) => here ?? idOf.get(key) ?? [])].flat(),
          ),
        ]
      : [],
    events: keep && taken?.event ? [taken.event] : [],
  };
}

const refKey = (ref: PaperMedicationRef) => ("id" in ref ? `id:${ref.id}` : `row:${ref.row}`);
export const minuteOf = (iso: string) => Math.floor(new Date(iso).getTime() / 60_000);

/** When each medication has a given dose (`PaperContext.given`), from the group's given doses. */
export const givenTimes = (
  doses: readonly { occurred_at: string | null; medication_id: string | null }[],
) => {
  const given: Record<string, string[]> = {};
  for (const { occurred_at: at, medication_id: id } of doses)
    if (id && at) (given[id] ??= []).push(new Date(at).toISOString());
  return given;
};

/** Whether any of a paper's doses is one its medication hasn't logged (`given`): what a second save skips. */
export const logsNew = (doses: readonly string[], given: readonly string[], timeZone: string) => {
  const logged = new Set(given.map(minuteOf));
  return doses.some(
    (moment) =>
      !logged.has(minuteOf(zonedInstant(moment.slice(0, 10), moment.slice(11, 16), timeZone).toISOString())),
  );
};

/** An amount that says a strength: a number and its unit, nothing more ("1 g", "5,000 units"). */
const STRENGTH =
  /^\d[\d.,/]*\s?(?:mg|mcg|µg|ug|g|gm|ml|units?|unidad(?:es)?|iu|ui|meq|%)(?:\/\d*(?:ml|l))?$/iu;
const strengthOf = (amount: string | null) =>
  amount && amount.length <= MEDICATION_LIMITS.strength && STRENGTH.test(amount.trim())
    ? amount.trim()
    : null;

/** What a change or a stop was judged by: the dose times too, where it writes them. */
const judgedBy = ({ strength, directions, schedule }: Dosing, times = false) => ({
  strength,
  directions,
  ...(times && { schedule }),
  status: "current" as const,
});

type Hospital = { row: number; name: string; from: PaperTicked[] };

/**
 * The plan of one save, from the rows the person ticked. A row not ticked gives nothing: no medication is
 * changed or stopped unseen. A dose is never logged at a minute its medication already has a given one, so a
 * paper saved twice doubles nothing.
 */
export function planPaper(ticked: readonly PaperTicked[], context: PaperContext): PaperPlan {
  const { timeZone, same = isSameName, keep = true } = context;
  const entry = keep ? { ...context.paper, timeZone } : null;
  if (!context.canWrite)
    return {
      entry,
      medications: [],
      changes: [],
      doses: [],
      tag: null,
      links: [],
      contacts: NO_CONTACTS,
      about: [],
      events: [],
      finds: NO_FINDS,
      todoLinks: [],
    };

  const medications: { row: number; content: MedicationContentInput; tagged: boolean }[] = [];
  const changes: PaperPlan["changes"][number][] = [];
  const links = new Map<string, PaperMedicationRef>();
  const link = (ref: PaperMedicationRef) => links.set(refKey(ref), ref);
  const added = new Set<number>();

  for (const { key, act, draft } of ticked) {
    if (act.act === "add" || act.act === "addStopped") {
      const content = listedMedicationInput(draft.medication, act.act === "addStopped");
      medications.push({ row: key, content, tagged: false });
      added.add(key);
      link({ row: key });
    } else if (act.act === "here") link({ id: act.id });
    else if (act.act === "stop") {
      changes.push({
        row: key,
        id: act.id,
        judged: judgedBy(act.was),
        patch: { status: "discontinued", stopReason: "prescriberStopped", stoppedOn: context.paper.day },
      });
      link({ id: act.id });
    } else if (act.act === "change") {
      const { patch } = dosingUpdate(act.now, act.was, context.passes, draft.medication.schedule);
      if (Object.keys(patch).length)
        changes.push({ row: key, id: act.id, judged: judgedBy(act.was, "schedule" in patch), patch });
      link({ id: act.id });
    }
  }

  // Given medicines: each on the medication its doses go to. One no ticked row adds and the group doesn't
  // have is a new one, and two rows of one such medicine are one medication.
  const hospital: Hospital[] = [];
  const targets = new Map<string, { ref: PaperMedicationRef; rows: PaperTicked[]; goesOn: boolean }>();
  for (const row of ticked) {
    const { act, draft } = row;
    if (act.act !== "given") continue;
    const name = draft.medication.name || draft.medication.nameRead?.text || "";
    if (!name.trim()) continue;
    let ref: PaperMedicationRef;
    let goesOn = act.goesOn;
    if (act.onto !== "new" && "id" in act.onto) ref = act.onto;
    else if (act.onto !== "new" && added.has(act.onto.row)) ref = { row: act.onto.row };
    else {
      let made = hospital.find((one) => same(one.name, name));
      if (!made) hospital.push((made = { row: row.key, name, from: [] }));
      made.from.push(row);
      ref = { row: made.row };
      // It goes on at home only as a medication of the group's, and this one is saved as stopped.
      goesOn = false;
    }
    link(ref);
    const target = targets.get(refKey(ref)) ?? { ref, rows: [], goesOn: false };
    target.rows.push(row);
    target.goesOn ||= goesOn;
    targets.set(refKey(ref), target);
  }

  for (const { row, name, from } of hospital) {
    const days = from.flatMap(({ draft }) => draft.doses.map((dose) => dose.slice(0, 10))).sort();
    const strengths = from.map(({ draft }) => strengthOf(draft.amount));
    const [first] = from;
    medications.push({
      row,
      tagged: !!context.hospitalTag,
      content: {
        name,
        // Rows that give it in different amounts say no one strength.
        strength: strengths.every((one) => strengthKey(one) === strengthKey(strengths[0]))
          ? strengths[0]
          : null,
        directions: first!.draft.medication.directions,
        type: null,
        schedule: { type: "unknown" },
        status: "discontinued",
        stopReason: "other",
        ...(days.length && { startedOn: days[0], stoppedOn: days.at(-1) }),
      },
    });
  }

  const doses: PaperPlan["doses"][number][] = [];
  for (const { ref, rows, goesOn } of targets.values()) {
    const logged = new Set("id" in ref ? (context.given[ref.id] ?? []).map(minuteOf) : []);
    const taken = new Set<string>();
    const printed = rows.flatMap((row) =>
      row.draft.doses.map((moment) => ({
        row,
        occurredAt: zonedInstant(moment.slice(0, 10), moment.slice(11, 16), timeZone).toISOString(),
      })),
    );
    const last = Math.max(...printed.map(({ occurredAt }) => minuteOf(occurredAt)));
    for (const { row, occurredAt } of printed) {
      const minute = minuteOf(occurredAt);
      const amount = row.draft.amount?.trim() || null;
      // Two amounts at one minute are two doses (insulin for the meal, and to correct), each its own row's.
      const dose = `${minute} ${strengthKey(amount)}`;
      if (logged.has(minute) || taken.has(dose)) continue;
      taken.add(dose);
      doses.push({
        row: row.key,
        medication: ref,
        dose: {
          occurredAt,
          timeZone,
          status: "given",
          amount: amount && amount.length <= MEDICATION_LIMITS.doseAmount ? amount : null,
          note: goesOn && minute === last ? context.lastDoseNote : null,
        },
      });
    }
  }
  doses.sort((a, b) => a.dose.occurredAt.localeCompare(b.dose.occurredAt));

  // A tag of that name in either language is the group's own; else one is made, in the person's language.
  const { hospitalTag } = context;
  const tagged = !!hospitalTag && (doses.length > 0 || medications.some((one) => one.tagged));
  const keys = new Set(hospitalTag ? [hospitalTag.name, ...hospitalTag.names].map(tagKey) : []);
  const known = context.tags.find((one) => keys.has(tagKey(one.name)));
  const tag = !tagged ? null : known ? { id: known.id } : { create: hospitalTag.name };

  const people = planContacts(context);
  const clock: FindClock = { timeZone, now: context.now ?? new Date() };
  const { finds, events, todoLinks } = planFinds(context.finds ?? [], {
    group: context.group ?? EMPTY_GROUP,
    contacts: [
      ...(context.contactsHere ?? []),
      ...people.contacts.rows.map(({ id, content: { type, name } }) => ({ id, type, name, deletedAt: null })),
    ],
    clock,
  });
  return {
    entry,
    medications,
    changes,
    doses,
    tag,
    links: keep ? [...links.values()] : [],
    ...people,
    finds,
    events: keep ? [...new Set([...people.events, ...events])] : [],
    todoLinks: keep ? todoLinks : [],
  };
}
