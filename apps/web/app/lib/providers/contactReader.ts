import type { ContactField, Reading } from "@caretook/data/domain";
import type { ManyReader } from "../scan/scanFound";

import { contactsTarget, labTarget, weighContacts, weighLabs } from "@caretook/data/domain";

const target = contactsTarget();

/** The reader of a page of contacts (a care team page, a staff list, a card), for a scan's screen. */
export const contactReader: ManyReader<"contacts"> = {
  kind: "contacts",
  target,
  weigh: (text) => weighContacts(target.readRows(text)),
};
/**
 * The same reader where a scan is sorted among kinds (Jot): a lab's report is headed by the doctor who ordered it
 * and the lab's phone, and is no page of contacts. So one that holds more results than contacts weighs nothing
 * here, whether or not a lab reader stands beside it; "Read as" still offers contacts.
 */
export const contactReaderBesideOthers: ManyReader<"contacts"> = {
  ...contactReader,
  weigh: (text) => {
    const contacts = contactReader.weigh(text);
    return contacts > 0 && weighLabs(labTarget.readRows(text)) > contacts ? 0 : contacts;
  },
};
/** A row's draft, as the review saves it. */
export const contactDraft = (reading: Reading<ContactField>) => target.toDraft(reading);
