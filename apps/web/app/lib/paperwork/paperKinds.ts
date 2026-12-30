import type { ContactField, PaperField, PaperFindField, PaperFindPart } from "@caretook/data/domain";

// The kinds of row one paper's check holds, told apart by a row's `part` value. Everything that differs by kind
// asks here first: a row that is not "given" is no medicine for home by that alone. Pure.

/**
 * `home`: a medicine to take, change or stop at home. `given`: one given in the hospital. `contact`: a person or place.
 * The rest are what a paper says beside them (`PaperFindPart`): the stay, a visit, a thing to book, a condition.
 */
export type PaperPartName = "home" | "given" | "contact" | PaperFindPart;

/** A check row's fields: the paper's, a contact's, a find's, and the person's pick of a medication (`which`). */
export type CheckField = PaperField | ContactField | PaperFindField | "which";
export type CheckValues = Partial<Record<CheckField, string>>;

const FINDS: ReadonlySet<string> = new Set<PaperFindPart>(["stay", "visit", "todo", "condition"]);
const isFindPart = (part: string | undefined): part is PaperFindPart => !!part && FINDS.has(part);

/** Which kind a row is. One that says none is a medicine for home, as the paper's reader leaves it. */
export const partOf = ({ part }: { part?: string }): PaperPartName =>
  part === "given" || part === "contact" || isFindPart(part) ? part : "home";

/** Whether a row is a medicine, for home or given: the only kinds the medicine rules judge. */
export const isMedicine = (values: { part?: string }) => ["home", "given"].includes(partOf(values));
/** Whether a row is a stay, a visit, a to-do or a condition (`paperFinds`). */
export const isFind = (values: { part?: string }) => isFindPart(values.part);

/**
 * Each kind's heading key (the greatest stands first, `ReviewGroups`) and the fields its row shows, in the
 * review's own order of fields. A field shown only sometimes says when beside its words (`PaperReview`). A visit and
 * a thing to book stand under one heading: both are what comes next.
 */
export const PAPER_KINDS: Readonly<
  Record<PaperPartName, { heading: string; fields: ReadonlySet<CheckField> }>
> = {
  stay: { heading: "4stay", fields: new Set<CheckField>(["name", "from", "to", "where"]) },
  condition: { heading: "3condition", fields: new Set<CheckField>(["name"]) },
  home: {
    heading: "2home",
    fields: new Set<CheckField>(["name", "which", "strength", "form", "directions", "reason"]),
  },
  visit: { heading: "1next", fields: new Set<CheckField>(["name", "when", "who", "where"]) },
  todo: { heading: "1next", fields: new Set<CheckField>(["name"]) },
  given: {
    heading: "1given",
    fields: new Set<CheckField>(["name", "which", "amount", "route", "every", "first", "last", "times"]),
  },
  contact: {
    heading: "0contact",
    fields: new Set<CheckField>([
      "name",
      "kind",
      "specialty",
      "phone",
      "phone2",
      "email",
      "address",
      "placeName",
    ]),
  },
};

export const headingOf = (values: { part?: string }) => PAPER_KINDS[partOf(values)].heading;
export const hasField = (values: { part?: string }, key: CheckField) =>
  PAPER_KINDS[partOf(values)].fields.has(key);
