import type { PrintedPlace } from "~/lib/scan/rowStrip";
import type { ScanPicture } from "~/lib/scan/scanFound";

import { useEffect, useState } from "react";
import { bandPlaces, cutPrinted, placeOf } from "~/lib/scan/rowStrip";

/**
 * A question's printed words, and which of the photos they were read from: the only one, where it isn't said.
 * `inTable`: they are a row of a table, shown with its neighbors.
 */
export type WantedStrip = { name: string; printed: string; photo?: number; inTable?: true };
const printedOf = (wanted: readonly WantedStrip[], inTable: boolean) =>
  Object.fromEntries(
    wanted.filter((one) => !!one.inTable === inTable).map(({ name, printed }) => [name, printed]),
  );

/** Printed words found in their photo: their place, and once they are cut the strip and the whole photo. */
export type RowPiece = PrintedPlace & { picture?: Blob; photo?: Blob };
export type RowPieces = Partial<Record<string, RowPiece>>;

/**
 * The printed words of a page's questions as pictures, by question: found and cut once as the check opens, for the
 * questions there are then. A question with none shows its words. In memory only, gone with the check.
 */
export function useRowStrips(
  pictures: readonly ScanPicture[] | undefined,
  wanted: () => readonly WantedStrip[],
): RowPieces {
  const [asked] = useState(() =>
    wanted().map((one) => ({ ...one, photo: one.photo ?? (pictures?.length === 1 ? 0 : -1) })),
  );
  const [pieces, setPieces] = useState<RowPieces>(() => {
    // A box it can't work with costs the picture, never the check: the words show.
    const safely = (places: () => RowPieces): RowPieces => {
      try {
        return places();
      } catch (error) {
        console.warn("A printed line's place wasn't found", error);
        return {};
      }
    };
    return Object.assign(
      {},
      ...asked.flatMap(({ name, printed, photo, inTable }) =>
        inTable
          ? []
          : [
              safely(() => {
                const place = placeOf(pictures?.[photo]?.lines ?? [], printed);
                return place ? { [name]: place } : {};
              }),
            ],
      ),
      ...(pictures ?? []).map(({ lines }, at) =>
        safely(() =>
          bandPlaces(
            lines,
            printedOf(
              asked.filter(({ photo }) => photo === at),
              true,
            ),
          ),
        ),
      ),
    ) as RowPieces;
  });
  useEffect(() => {
    let gone = false;
    const cut = async () => {
      // One photo after the other: each is decoded whole.
      for (const [at, picture] of (pictures ?? []).entries()) {
        const own = asked.filter(({ photo }) => photo === at);
        if (!own.length) continue;
        const { strips, from } = await cutPrinted(picture, printedOf(own, false), printedOf(own, true));
        if (gone) return;
        setPieces((now) => ({
          ...now,
          ...Object.fromEntries(
            Object.entries(strips).flatMap(([name, strip]) =>
              now[name] ? [[name, { ...now[name], picture: strip, photo: from }]] : [],
            ),
          ),
        }));
      }
    };
    void cut();
    return () => {
      gone = true;
    };
  }, [pictures, asked]);
  return pieces;
}
