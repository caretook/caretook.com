/** What "Urine or blood?" is asked of a lab result by (`LabKey`'s `specimenAsked`): written and read back here alone. */
export type AskedSpecimen = {
  /** The answer offered first. */
  likely: "urine" | "blood";
  /** The results asked about together. */
  group: string;
  /** The row's name as printed. */
  name: string;
  /** The line over the group, as printed; "" with none. */
  head: string;
};

export const specimenAskedOf = ({ likely, group, name, head }: AskedSpecimen) =>
  [likely, group, name, head].join("\n");

/** What a row in doubt carries, read back; null for one that isn't asked. */
export const askedSpecimen = (asked: string | undefined): AskedSpecimen | null => {
  const [likely, group, name = "", head = ""] = asked?.split("\n") ?? [];
  return group && (likely === "urine" || likely === "blood") ? { likely, group, name, head } : null;
};

/**
 * A later scan's rows with their groups told apart from those of the scan they join, which has `before` rows: each scan
 * counts its own, and one answer is never two scans'.
 */
export const specimensApart = <Row extends { reading: { values: Partial<Record<string, string>> } }>(
  rows: readonly Row[],
  before: number,
): Row[] =>
  rows.map((row) => {
    const asked = askedSpecimen(row.reading.values.specimenAsked);
    if (!asked) return row;
    const specimenAsked = specimenAskedOf({ ...asked, group: `${asked.group}+${before}` });
    return { ...row, reading: { ...row.reading, values: { ...row.reading.values, specimenAsked } } };
  });
