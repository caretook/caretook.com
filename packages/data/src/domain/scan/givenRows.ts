import type { PaperPart } from "./paperParts";
import type { ScanText } from "./scanText";
import type { ScanRow } from "./target";

import { foldHead } from "./pageColumns";
import { paperMoments } from "./paperMoment";
import { paperParts } from "./paperParts";

// Which rows of a page read as a medication list are doses a hospital gave, held or was refused. A list knows no
// such part: its rows stay, for the person to add, but one never changes a medication the group takes.

/** Cheap words first: a page with none of them has no such row. */
const MAY_BE =
  /given|administ|received|refused|declined|withheld|\bheld\b|dad[oa]s?\b|recibid|rechaz|omit|no se dio/i;
const NOT_GIVEN =
  /\b(?:not given|not administered|(?<!(?:generic|brand|name) )(?:refused|declined)|(?<!hand )held(?! (?:if|when|for|unless))|withheld|omitted|no administrad[oa]|rechazad[oa]|omitid[oa]|no se dio)\b/;
/** A heading that names the stay, or a dose by needle or drip: a hospital's record. */
const STAY =
  /\b(?:stay|visit|hospital\w*|admission|emergency|today|during|estancia|estadia|visita|ingreso|urgencias?|hoy|durante)\b/;
const BY_LINE = /\b(?:iv|ivpb|im|infusion|infusion iv)\b/;
/**
 * Whether a part of doses given is a hospital's. A home aide's sheet has the same headings ("Medication
 * Administration Record", "Meds given at bedtime") over what is taken every day: it names no stay and no day.
 */
const isRecord = ({ heading, text }: PaperPart) =>
  STAY.test(foldHead(heading)) ||
  text.lines.some(
    (line) => BY_LINE.test(foldHead(line.text)) || paperMoments(line.text).some(({ day }) => day),
  );

export function markGiven<Key extends string>(rows: ScanRow<Key>[], text: ScanText): ScanRow<Key>[] {
  if (!rows.length || !text.lines.some((line) => MAY_BE.test(line.text))) return rows;
  const given = paperParts(text)
    .filter((part) => part.kind === "given" && isRecord(part))
    .flatMap((part) => part.text.lines.map((line) => foldHead(line.text)));
  return rows.map((row) => {
    const { name, nameRead } = row.reading.values as { name?: string; nameRead?: string };
    const words = [name, nameRead].flatMap((one) => foldHead(one ?? "").split(" ")[0] || []);
    const source = foldHead(row.source);
    const there = given.some((line) => words.some((word) => line.includes(word)) && source.includes(line));
    return there || NOT_GIVEN.test(source) ? { ...row, given: true as const } : row;
  });
}
