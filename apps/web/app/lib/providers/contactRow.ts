/**
 * The row an entry shows its linked contacts in, all of them: Seeing on an
 * event (a pharmacy that isn't where it takes place too), About on a note or
 * lab results. Its value is the row's name in the `entryMembers` catalog's
 * `sections`. Pure; unit-tested in web:unit.
 */
export const contactRow = (kind: string): "seeing" | "about" => (kind === "event" ? "seeing" : "about");
