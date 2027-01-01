import type { ScanListTarget, ScanText } from "@caretook/data/domain";

/** A still's text for a reader of rows: a photo's were seen, not typed, and so were a drawn page's, and it may weigh them so. */
export const asSeen = ({
  text,
  photo,
}: {
  text: ScanText & { drawn?: unknown };
  photo: boolean;
}): ScanText => (photo || text.drawn ? { ...text, seen: true } : text);

/** A page's rows; of a text that lists none, what it only names, each a question (asked for by hand: "Read as"). */
export const rowsOf = (target: ScanListTarget<string, unknown>, text: ScanText) => {
  const rows = target.readRows(text);
  // Lines only offered as rows (`missed`) are no rows read: what the text names is still asked for.
  if (rows.some((row) => row.doubt !== "missed")) return rows;
  const mentions = target.readMentions?.(text) ?? [];
  // An offered line whose words a mention came from is that mention; any other is still offered under them.
  const asked = new Set(mentions.map(({ source }) => source.trim()));
  return [...mentions, ...rows.filter(({ source }) => !asked.has(source.trim()))];
};
