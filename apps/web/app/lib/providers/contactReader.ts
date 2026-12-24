import type { ContactField, Reading } from "@caretook/data/domain";
import type { ManyReader } from "../scan/scanFound";

import { contactsTarget, weighContacts } from "@caretook/data/domain";

const target = contactsTarget();

/** The reader of a page of contacts (a care team page, a staff list, a card), for a scan's screen. */
export const contactReader: ManyReader<"contacts"> = {
  kind: "contacts",
  target,
  weigh: (text) => weighContacts(target.readRows(text)),
};
/** A row's draft, as the review saves it. */
export const contactDraft = (reading: Reading<ContactField>) => target.toDraft(reading);
