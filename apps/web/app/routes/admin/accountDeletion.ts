// What went with a deleted account. The page it was deleted from is gone, so
// the answer travels in the users list's URL, which says it. Pure, tested.

/** How many records went with a deleted account; null when they stayed. */
export type DeletedRecords = { entries: number; todos: number; emptied: number } | null;

/** The users list's query string after an account was deleted. */
export const deletedSearch = (records: DeletedRecords) =>
  `?deleted=${records ? [records.entries, records.todos, records.emptied].join(".") : "account"}`;

/** What `deletedSearch` wrote, or undefined when no account was just deleted. */
export const parseDeleted = (params: URLSearchParams): DeletedRecords | undefined => {
  const text = params.get("deleted") ?? "";
  if (text === "account") return null;
  const counts = /^(\d{1,9})\.(\d{1,9})\.(\d{1,9})$/.exec(text);
  if (!counts) return undefined;
  return { entries: Number(counts[1]), todos: Number(counts[2]), emptied: Number(counts[3]) };
};

const counted = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** What went with someone's records, and what stayed emptied. */
export const recordsDeletedMessage = ({ entries, todos, emptied }: NonNullable<DeletedRecords>) =>
  [
    `Deleted: ${counted(entries, "entry", "entries")}, ${counted(todos, "todo", "todos")}.`,
    ...(emptied ? [`${counted(emptied, "todo", "todos")} stayed as "Deleted todo".`] : []),
  ].join(" ");

/** What staff read once an account is deleted. */
export const accountDeletedMessage = (records: DeletedRecords) =>
  records
    ? `Account deleted. ${recordsDeletedMessage(records)}`
    : "Account deleted. The records they added in care groups they shared or had left stay.";
