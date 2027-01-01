import type { SheetName } from "~/lib/booklet/sheetNames";

import { useEffect, useMemo, useState } from "react";
import { sheetNames } from "~/lib/booklet/sheetNames";
import { typeUnits } from "./WriteIn";

/** A symptom's name in points: printed and measured at it. */
export const NAME_TYPE = 7;

/** A text's width on the sheet, in its map's units: measured at the size it prints in, a pixel a unit. */
function measurer() {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return (text: string) => text.length * typeUnits(NAME_TYPE) * 0.6;
  context.font = `${typeUnits(NAME_TYPE)}px ${getComputedStyle(document.body).fontFamily}`;
  return (text: string) => context.measureText(text).width;
}

/**
 * The symptoms' names as they print, cut while the page is on screen: nothing can be measured once the print is up.
 * Measured again when the page's font has loaded.
 */
export function useSheetNames(names: readonly string[]): readonly SheetName[] {
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    let on = true;
    void document.fonts.ready.then(() => on && setLoaded((n) => n + 1));
    return () => {
      on = false;
    };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `loaded` is what changes the widths
  return useMemo(() => sheetNames(names, measurer()), [names, loaded]);
}
