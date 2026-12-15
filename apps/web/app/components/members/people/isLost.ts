import type { EntryPerson } from "@caretook/data/domain";

/** Stored, but the server wouldn't take them again: taking them off asks first. */
export const isLost = ({ type, linkIds }: EntryPerson) =>
  linkIds.length > 0 && (type === "former" || type === "someone");
