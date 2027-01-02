import type { ScanText } from "./scanText";
import type { ScanListTarget, ScanTarget } from "./target";

/** What a scan can tell a page to be. */
export type ScanKind =
  "medicationLabel" | "nutritionLabel" | "medicationList" | "contacts" | "labResults" | "paperwork";

/**
 * One way to read a text: what it reads it as, its target, and how much of what tells that kind is proven in the
 * text (0: none of it). Weights are counts of proven things, so each reader settles for itself what leaves it
 * with nothing: two medicines on a page are no label.
 */
export type ScanReader<Kind extends string = ScanKind> = {
  kind: Kind;
  weigh(text: ScanText): number;
  // Each reader has its own fields and draft; whoever picks one knows which by its kind.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  target: ScanTarget<any, any> | ScanListTarget<any, any>;
};

/**
 * The readers that find their kind in the text, the surest first; a tie goes to the order given. None when the
 * text proves nothing: then it is only words.
 */
export function whatIsIt<Reader extends Pick<ScanReader<string>, "weigh">>(
  text: ScanText,
  readers: readonly Reader[],
): Reader[] {
  return readers
    .map((reader, order) => ({ reader, order, weight: reader.weigh(text) }))
    .filter(({ weight }) => weight > 0)
    .sort((a, b) => b.weight - a.weight || a.order - b.order)
    .map(({ reader }) => reader);
}
