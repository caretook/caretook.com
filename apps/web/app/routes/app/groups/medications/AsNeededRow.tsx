import { Message } from "~/components/ui";
import { useWords } from "~/lib/i18n/useWords";
import {
  AsNeededLogButton,
  ExtraDoseWarning,
  MedicationCard,
  useAsNeededLog,
} from "~/components/medications";
import type { AsNeededToday, DueDoses } from "@caretook/data/schema";
import { asNeededCountText, nextAllowedText, overMaxText } from "@caretook/data/schema";

/**
 * An as-needed medication's last 24 hours, as its `MedicationCard` (the whole card
 * opens its page): "2 of 4 in the last 24 hours", and, for writers, Log (a dose given now).
 * While its gap since the latest dose runs, or it is at the maximum, it says
 * when the next is allowed ("Next dose from 14:00"). Past the maximum or within the gap it asks first,
 * and still logs on confirm; once past the maximum, it says so with each time.
 */
export function AsNeededRow({
  item,
  due,
  groupId,
  canWrite,
}: {
  item: AsNeededToday;
  due: DueDoses;
  groupId: string;
  canWrite: boolean;
}) {
  const { medication } = item;
  const words = useWords();
  const logging = useAsNeededLog(groupId, due, medication);
  const over = overMaxText(item, due.timeZone, words);
  const next = nextAllowedText(item, due, words);

  return (
    <MedicationCard
      medication={medication}
      groupId={groupId}
      data-as-needed={medication.id}
      actions={canWrite && <AsNeededLogButton medication={medication} logging={logging} />}
      notes={
        (over || logging.error) && (
          <>
            {over && <ExtraDoseWarning text={over} />}
            {logging.error && <Message tone="error">{logging.error}</Message>}
          </>
        )
      }
    >
      <p className="text-muted text-sm" data-as-needed-count>
        {asNeededCountText(item, words)}
      </p>
      {next && (
        <p className="text-muted text-sm" data-as-needed-next>
          {next}
        </p>
      )}
    </MedicationCard>
  );
}
