import type { ShownSet } from "~/lib/booklet/sheetChoice";
import type { SheetPerson } from "~/lib/booklet/sheetPeople";
import type { UnitChoices } from "@caretook/data/schema";
import type { CSSProperties } from "react";

import { useMemo } from "react";
import { timelineShown, timelineSides } from "~/lib/booklet/sheetShown";
import { SheetCheckIn } from "../SheetCheckIn";
import { useSheetNames } from "../useSheetNames";
import { inUnits, SHEET_WIDTH } from "../WriteIn";

// A check-in of the sheet as it prints, small: as wide as what it stands in, white as paper in the dark too.

const PAPER = { "--sheet-unit": `calc(100cqw / ${SHEET_WIDTH})` } as CSSProperties;
const NO_PAIN = { typeId: null, name: "" };

export function SheetPicture({
  set,
  people,
  units,
}: {
  set: ShownSet;
  people: readonly SheetPerson[];
  units: UnitChoices;
}) {
  const { shown, sheet } = useMemo(() => {
    const printed = timelineShown({ locale: "", people, set, pain: NO_PAIN, units });
    return { shown: printed.shown, sheet: timelineSides(printed)[0] };
  }, [people, set, units]);
  const names = useSheetNames(useMemo(() => set.symptoms.map(({ name }) => name), [set]));
  const checkIn = sheet.checkIns[0]!;
  return (
    <div className="@container" aria-hidden="true" data-sheet-picture="">
      <div
        className="bg-base-100 text-base-content relative overflow-hidden"
        data-theme="light"
        style={{ ...PAPER, height: inUnits(checkIn.rect.height) }}
      >
        <SheetCheckIn
          sheet={sheet}
          checkIn={checkIn}
          top={0}
          names={names}
          vitals={shown.vitals}
          people={people}
        />
      </div>
    </div>
  );
}
