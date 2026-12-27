import type { ContactField, ContactKind } from "@caretook/data/domain";
import type { RowAsk } from "../scan/rowAsks";
import type { ReviewRow } from "../scan/reviewRows";

import { isJobTitle } from "@caretook/data/domain";
import { providerEmailZSchema } from "@caretook/data/schema";
import { linesHolding, printedFor } from "../scan/rowAsks";
import { CONTACT_LONGEST, emailsIn, phonesIn } from "./scannedContacts";

/** A contact's values that can be asked about, in the order they are. A number's label has no line of its own. */
export const CONTACT_ASKED = [
  "name",
  "kind",
  "specialty",
  "phone",
  "phone2",
  "email",
  "address",
  "placeName",
] as const;
export type ContactAsked = (typeof CONTACT_ASKED)[number];

export type ContactQuestionWords = {
  ask: (key: ContactAsked) => string;
  /** Asked of a job's title that stands where a name would, and the answer that keeps it as the contact's name. */
  job: { ask: (title: string) => string; yes: string };
  label: (key: ContactAsked) => string;
  kinds: readonly { value: ContactKind; label: string }[];
  /** Under the box of a value a contact may do without. */
  leaveOut: string;
};

/** The most answers offered beside "Other". */
const MOST = 3;

/**
 * What a scanned contact asks: each value in doubt, over the printed line that holds it. The value as read is
 * offered first, then the others of its kind that the entry prints (a second email, another number): those are
 * the lines shown too, so that the two are compared.
 */
export function contactQuestions(
  { values, unsure, source }: Pick<ReviewRow<ContactField>, "values" | "unsure" | "source">,
  words: ContactQuestionWords,
): RowAsk<ContactField>[] {
  return CONTACT_ASKED.filter((key) => unsure.includes(key)).map((key): RowAsk<ContactField> => {
    const value = values[key]?.trim();
    const asked = { key, ask: words.ask(key), label: words.label(key) };
    if (key === "kind") {
      const first = (one: { value: string }) => Number(one.value === value);
      return {
        ...asked,
        only: true,
        printed: printedFor(source, values.name),
        answers: [...words.kinds].sort((a, b) => first(b) - first(a)),
      };
    }
    // The contact's other number has its own line: it is no answer for this one.
    const taken = key === "phone" ? values.phone2 : key === "phone2" ? values.phone : undefined;
    const same = (a: string, b = "") => a.replace(/\D/g, "") === b.replace(/\D/g, "");
    const others =
      key === "email"
        ? emailsIn(source).filter((one) => one.toLowerCase() !== value?.toLowerCase())
        : key === "phone" || key === "phone2"
          ? phonesIn(source).filter((one) => !same(one, value) && !same(one, taken))
          : [];
    const labelled = key === "phone" ? "phoneLabel" : key === "phone2" ? "phone2Label" : null;
    // An email no save would take is shown in its line, and typed right.
    const saves = (one: string) => key !== "email" || providerEmailZSchema.safeParse(one).success;
    const offered = [...(value ? [value] : []), ...others].filter(saves).slice(0, MOST);
    const job = key === "name" && value && isJobTitle(value) ? value : null;
    const lines = linesHolding(source, [...others, ...(value ? value.split("\n") : [])]);
    return {
      ...asked,
      printed: lines.length ? lines.slice(0, MOST).join("\n") : printedFor(source, value),
      answers: offered.map((one) =>
        job
          ? { value: one, label: words.job.yes }
          : // Another number is not the one the label was printed beside.
            labelled && values[labelled] && others.includes(one)
            ? { value: one, values: { [key]: one, [labelled]: "" } }
            : { value: one },
      ),
      ...(job && { ask: words.job.ask(job) }),
      ...(!offered.length && { typed: true as const }),
      ...(CONTACT_LONGEST[key] && { maxLength: CONTACT_LONGEST[key] }),
      ...(key !== "name" && { none: words.leaveOut }),
    };
  });
}
