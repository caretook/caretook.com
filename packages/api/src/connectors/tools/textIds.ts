// How a read tool's text says ids and the next page: an assistant may read
// only the text, so every id another tool takes, and the cursor itself, are
// in it. One form everywhere: "id <uuid>" in parentheses.

/** A record's id on its text line: " (id …)"; with `what`, a related record's: " (medication id …)". */
export const idSuffix = (id: string | null | undefined, what?: string) =>
  id ? ` (${what ? `${what} ` : ""}id ${id})` : "";

/** A related record's name and id: " (pharmacy Corner Pharmacy, id …)" ("" when there's none). */
export const namedIdSuffix = (record: { id: string; name: string | null } | null, what: string) =>
  record ? idSuffix(record.id, record.name ? `${what} ${record.name},` : what) : "";

/**
 * The ids a dose line's items have, for the line's end, in the items' order:
 * each one's medication, then the entry that answered it. An item says its
 * `label` (its words in the line) only where the line has others.
 */
export const doseIds = (
  items: readonly { medicationId: string; label: string; dose?: { entryId: string } | null }[],
) =>
  items
    .map(
      (i) =>
        namedIdSuffix({ id: i.medicationId, name: items.length > 1 ? i.label : null }, "medication") +
        idSuffix(i.dose?.entryId, "dose entry"),
    )
    .join("");

/** The next page's line, with the cursor to pass back (no line on the last page). */
export const moreLines = (nextCursor: string | null, more = "More") =>
  nextCursor ? [`${more}: call again with the same filters and cursor (nextCursor): ${nextCursor}`] : [];

/** Each person's name and id once, after the lines that say only their names (no line for nobody). */
export const peopleLines = (
  label: string,
  people: readonly ({ id: string | null; name: string | null } | null)[],
) => {
  const byId = new Map(people.flatMap((p) => (p?.id ? [[p.id, p.name] as const] : [])));
  return byId.size
    ? [`${label}: ${[...byId].map(([id, name]) => `${name ?? "Someone"}${idSuffix(id)}`).join("; ")}.`]
    : [];
};
