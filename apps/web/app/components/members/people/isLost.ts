import type { EntryPerson } from "@caretook/data/domain";

import { isHolding } from "@caretook/data/domain";

/** Stored, but the server wouldn't take them again: taking them off asks first. */
export const isLost = (person: EntryPerson) => person.linkIds.length > 0 && !isHolding(person);
