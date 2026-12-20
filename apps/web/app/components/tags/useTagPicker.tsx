import type { TagPickerTarget } from "./RecordTagPickerSheet";

import { useState } from "react";
import { RecordTagPickerSheet } from "./RecordTagPickerSheet";

/**
 * "Tags" from a screen's ⋯ menus: `ask` opens the picker sheet for a
 * record (or several together), and `sheet` is where it renders (nothing while closed).
 */
export function useTagPicker() {
  const [asking, setAsking] = useState<TagPickerTarget | null>(null);
  return {
    ask: (record: TagPickerTarget) => setAsking(record),
    sheet: asking && (
      <RecordTagPickerSheet
        key={`${asking.target}:${asking.recordIds.join(",")}`}
        {...asking}
        onClose={() => setAsking(null)}
      />
    ),
  };
}
