import type { ListedField } from "./medicationListRules";
import type { PaperField } from "./paperMedicines";
import type { PaperPart } from "./paperParts";
import type { ScanRow } from "./target";

import { isAbout } from "./paperParts";

/** A way of giving that nobody uses at home by themselves. */
const THERE = /\b(?:IV|intravenous(?:ly)?|intravenos[oa])\b/i;
/** A printed amount of a medicine. */
const DOSE = /\d\s?(?:mg|mcg|µg|g|grams?|gramos?|ml|units?|unidades|iu|ui|meq|%)(?![\p{L}])/iu;
/** Words that say how to take it: other words beside a name are advice about it. */
const HOW = /\d|\b(?:daily|every|twice|bedtime|as needed|nightly|cada|veces|al d[ií]a|diari\p{L}*)\b/iu;

const flat = (text: string) => text.replace(/\s+/g, " ").trim();

const firstLine = (source: string) => flat(source.split("\n")[0] ?? "");
/** Whether two rows open on one printed line, or one's is part of the other's. */
const sameLine = (one: string, other: string) => {
  const [a, b] = [firstLine(one), firstLine(other)];
  return !!a && !!b && (a.includes(b) || b.includes(a));
};

/**
 * A paper's rows with the medicines only the medication list's reader finds in it (`listRows`, from the whole
 * paper), each for a look and never sure: that reader knows no headings, so it can't tell whose or when. One is
 * left out where a row of the paper is of the same medicine (`same`) in the same form, or stands on the same
 * printed line, and where it is a name with no dose and no way to take it. So is one from a part of doses given
 * or ordered in the hospital, or whose line gives it there and then, and one from a leaflet: it is none to take
 * at home. A paper's row in doubt that has no directions takes what the list's row on its line has beside.
 */
export function joinListRows(
  paperRows: readonly ScanRow<PaperField>[],
  listRows: readonly ScanRow<ListedField>[],
  parts: readonly PaperPart[],
  same: (one: string, other: string) => boolean,
): ScanRow<PaperField>[] {
  const all = [...paperRows];
  const notHome = parts
    .filter(({ kind, orders, heading }) => kind === "given" || orders || isAbout(heading))
    .flatMap(({ text }) => text.lines.map((line) => flat(line.text)))
    .filter(Boolean);
  for (const { byField: _, ...row } of listRows) {
    const { name, form, strength, directions = "" } = row.reading.values;
    const line = firstLine(row.source);
    if (!name || row.doubt === "missed" || THERE.test(row.source)) continue;
    if (!strength && !HOW.test(directions) && !DOSE.test(line)) continue;
    if (notHome.some((one) => line === one || line.startsWith(`${one} `))) continue;
    const isSame = (one: ScanRow<PaperField>) => {
      const { values } = one.reading;
      const named = values.name ?? values.nameRead;
      return one.doubt !== "missed" && values.part !== "given" && !!named && same(named, name);
    };
    const thin = all.findIndex(
      (one) => isSame(one) && !!one.doubt && !one.reading.values.directions && firstLine(one.source) === line,
    );
    if (thin >= 0) {
      const { reading, ...rest } = all[thin]!;
      const values = { ...row.reading.values, ...reading.values };
      const unsure = [...new Set([...reading.unsure, ...row.reading.unsure])];
      all[thin] = { ...rest, reading: { ...reading, values, unsure } };
      continue;
    }
    const told = all.some((one) => {
      // A cream and a powder of one name are two medicines.
      const other = one.reading.values.form;
      return (isSame(one) && !(form && other && form !== other)) || sameLine(one.source, row.source);
    });
    if (told) continue;
    all.push({
      ...row,
      reading: { ...row.reading, values: { ...row.reading.values, part: "home" } },
      doubt: row.doubt === "stopped" ? "stopped" : "unsure",
    });
  }
  return all;
}
