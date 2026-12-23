/** The kinds that say how someone is related to the care recipient, when nothing else does. */
const RELATED_KINDS = ["relative", "friend", "neighbor", "aide"] as const;

/**
 * How a saved person is related to the care recipient: `written`, as someone
 * put it, else the `kind` that says it (its label is the caller's to word);
 * null when neither does.
 */
export const relationshipOf = ({
  type,
  specialty,
}: {
  type: string;
  specialty: string | null;
}): { written: string } | { kind: (typeof RELATED_KINDS)[number] } | null => {
  const written = specialty?.trim();
  if (written) return { written };
  const kind = RELATED_KINDS.find((each) => each === type);
  return kind ? { kind } : null;
};
