import type { ScanLine } from "./scanText";

/** One read of a band of a picture: where the band's top stands in the whole picture, its height, its lines. */
export type ScanStrip = { top: number; height: number; lines: readonly ScanLine[] };

type Placed = { line: ScanLine; strip: number; cut: boolean };

const sure = (lines: readonly Placed[]) => {
  const letters = lines.reduce((sum, { line }) => sum + line.text.length, 0);
  return letters
    ? lines.reduce((sum, { line }) => sum + (line.confidence ?? 1) * line.text.length, 0) / letters
    : 0;
};

/**
 * A picture read in overlapping bands, as one page's lines. A reader sees small print better in a band than in
 * the whole picture, and the bands overlap so that no row is lost at a cut. Each line is put back where it
 * stands in the whole picture. In the overlap both bands give a line: of the two, the one its band's edge cut
 * goes, else the less sure one. Where one band gives a row as one line and the other as two, the whole of
 * one band's reading of it is kept, never a mix.
 */
export function joinStrips(strips: readonly ScanStrip[]): ScanLine[] {
  const ordered = [...strips].sort((a, b) => a.top - b.top);
  const placed: Placed[] = ordered.flatMap((strip, at) =>
    strip.lines.flatMap((line): Placed[] => {
      if (!line.box) return [];
      const near = line.box.height * 0.25;
      // Cut by an edge another band reads past: the picture's own top and foot cut nothing a band could mend.
      const cut =
        (at > 0 && line.box.y <= near) ||
        (at < ordered.length - 1 && line.box.y + line.box.height >= strip.height - near);
      return [{ line: { ...line, box: { ...line.box, y: line.box.y + strip.top } }, strip: at, cut }];
    }),
  );
  const same = (a: Placed, b: Placed) => {
    if (a.strip === b.strip) return false;
    const [p, q] = [a.line.box!, b.line.box!];
    const high = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y);
    const wide = Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x);
    return high > Math.min(p.height, q.height) * 0.5 && wide > 0;
  };
  // Lines that are one printed line, or pieces of one, across bands: a group, read whole by each band in it.
  const group = placed.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i]!)));
  for (let i = 0; i < placed.length; i++)
    for (let k = i + 1; k < placed.length; k++) if (same(placed[i]!, placed[k]!)) group[find(i)] = find(k);
  const groups = new Map<number, Placed[]>();
  placed.forEach((one, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), one]));
  const kept: ScanLine[] = [];
  for (const all of groups.values()) {
    const by = new Map<number, Placed[]>();
    for (const one of all) by.set(one.strip, [...(by.get(one.strip) ?? []), one]);
    const best = [...by.values()].sort(
      (a, b) =>
        Number(a.some(({ cut }) => cut)) - Number(b.some(({ cut }) => cut)) ||
        sure(b) - sure(a) ||
        a[0]!.strip - b[0]!.strip,
    )[0]!;
    kept.push(...best.map(({ line }) => line));
  }
  const middle = (line: ScanLine) => line.box!.y + line.box!.height / 2;
  return kept.sort((a, b) => middle(a) - middle(b));
}
