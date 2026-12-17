import { scheduleZoneNote } from "@caretook/data/schema";
import { useGroup } from "~/lib/app-shell/group";
import { localTimeZone } from "~/lib/core/format";
import { useWords } from "~/lib/i18n/useWords";

/**
 * "Times are in Springfield, OR time" (the recipient's City, State when set),
 * for a screen showing times in `zone`; null when this device is in the same zone.
 */
export function useZoneNote(zone: string | null): string | null {
  const words = useWords();
  const { recipient } = useGroup();
  return scheduleZoneNote(zone, localTimeZone(), words, recipient);
}
