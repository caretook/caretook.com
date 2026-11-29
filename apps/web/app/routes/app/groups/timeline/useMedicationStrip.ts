import { useMemo } from "react";
import { medicationStrip } from "~/lib/medications/medicationStrip";
import { useDueDoses } from "~/lib/medications/dueDoses.sync";
import { duePasses } from "@caretook/data/schema";

/**
 * The Today card's medications row: the pass it shows (`medicationStrip`
 * over today's passes and the interval doses due tomorrow), live and re-evaluated on a timer (`now`, the moment
 * the passes were worked out at), and the recipient's zone. `ready` is false
 * until the device's rows are known (remembered from earlier this session or
 * read; the row shows a skeleton), and `fresh` once they're read live (until
 * then the row is dimmed, and Given all is off). `strip` is null before
 * `ready` and for a group without scheduled medications; `slots` are
 * today's (the collapsed card counts what's overdue and due soon).
 */
export function useMedicationStrip(groupId: string) {
  const { due, ready, fresh, timeZone, passes, now } = useDueDoses(groupId);
  const strip = useMemo(
    () =>
      ready ? medicationStrip(duePasses(due, passes), duePasses({ slots: due.tomorrow }, passes)) : null,
    [due, ready, passes],
  );
  return { strip, slots: due.slots, ready, fresh, timeZone, now };
}
