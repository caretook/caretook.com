import type { ContactField, PaperField } from "@caretook/data/domain";

// The kinds of row one paper's check holds, told apart by a row's `part` value. Everything that differs by kind
// asks here first: a row that is not "given" is no medicine for home by that alone. Pure.

/** `home`: a medicine to take, change or stop at home. `given`: one given in the hospital. `contact`: a person or place. */
export type PaperPartName = "home" | "given" | "contact";

/** A check row's fields: the paper's, a contact's, and the person's pick of a medication (`which`). */
export type CheckField = PaperField | ContactField | "which";
export type CheckValues = Partial<Record<CheckField, string>>;

/** Which kind a row is. One that says none is a medicine for home, as the paper's reader leaves it. */
export const partOf = ({ part }: { part?: string }): PaperPartName =>
  part === "given" || part === "contact" ? part : "home";

/** Whether a row is a medicine, for home or given: the only kinds the medicine rules judge. */
export const isMedicine = (values: { part?: string }) => partOf(values) !== "contact";

/**
 * Each kind's heading key (the greatest stands first, `ReviewGroups`) and the fields its row shows, in the
 * review's own order of fields. A field shown only sometimes says when beside its words (`PaperReview`).
 */
export const PAPER_KINDS: Readonly<
  Record<PaperPartName, { heading: string; fields: ReadonlySet<CheckField> }>
> = {
  home: {
    heading: "2home",
    fields: new Set<CheckField>(["name", "which", "strength", "form", "directions", "reason"]),
  },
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
