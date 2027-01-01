import type { DoseStatus, DoseSlot, SlotState } from "@caretook/data/schema";
import type { BadgeTone } from "~/components/ui";

import { Ban, Check, Ellipsis, SkipForward } from "lucide-react";
import { clockText } from "@caretook/data/domain";
import { medications } from "@caretook/data/i18n";
import { Badge, Button, Menu, Message, STATUS_TONE } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { ExtraDoseWarning } from "./ExtraDoseWarning";
import { MedicationCard } from "./MedicationCard";
import { usePassLog } from "./usePassLog";
import { isOpen, extraDoseText, chosenMedicationName, slotStateText } from "@caretook/data/schema";

const TONE: Record<SlotState, BadgeTone> = {
  upcoming: "neutral",
  due: STATUS_TONE.dueSoon,
  overdue: STATUS_TONE.overdue,
  given: STATUS_TONE.done,
  skipped: STATUS_TONE.past,
  refused: STATUS_TONE.past,
  missed: STATUS_TONE.overdue,
};

/** A slot's state as a badge: "Due", "Overdue", "Given 8:05"… */
export function SlotBadge({ slot, timeZone }: { slot: DoseSlot; timeZone: string }) {
  const words = useWords();
  return (
    <Badge tone={TONE[slot.state]} className="shrink-0" data-slot-state={slot.state}>
      {slotStateText(slot, timeZone, words)}
    </Badge>
  );
}

export type MarkStatus = Exclude<DoseStatus, "given">;

/**
 * One medication at one of today's times (alone, or inside a pass), as its
 * `MedicationCard` (the whole card opens its page): its amount, its state
 * and who logged it. While it's
 * still open, writers get a one-tap Given (logged now, for this slot, with
 * its amount, in `passLogId`'s round when it's in a pass) and a menu for
 * Skipped and Refused (`onMark`, which asks for a note). Given more than
 * once, it says so (`ExtraDoseWarning`), to viewers too. Its Given is solid
 * only as the screen's `next` dose, else outlined.
 */
export function DoseSlotRow({
  slot,
  groupId,
  timeZone,
  canWrite,
  passLogId = null,
  loggedBy = null,
  next = false,
  onMark,
}: {
  slot: DoseSlot;
  groupId: string;
  timeZone: string;
  canWrite: boolean;
  /** The round a dose here joins (a pass's), or null. */
  passLogId?: string | null;
  /** Who logged it ("Ann"), once it's answered. */
  loggedBy?: string | null;
  /** The next dose to give on its screen, by itself: its Given is the solid button. */
  next?: boolean;
  onMark: (slot: DoseSlot, status: MarkStatus) => void;
}) {
  const t = useText(medications);
  const words = useWords();
  const { logSlot, busy, error } = usePassLog(groupId);
  const { medication } = slot;
  const title = chosenMedicationName(medication);
  const open = canWrite && isOpen(slot);
  const twice = extraDoseText(slot, timeZone, words);

  return (
    <MedicationCard
      medication={medication}
      groupId={groupId}
      data-slot={`${medication.id}@${slot.time}`}
      status={<SlotBadge slot={slot} timeZone={timeZone} />}
      actions={
        open && (
          <>
            <Button
              variant={next ? "primary" : "outlined"}
              size="sm"
              icon={Check}
              busy={busy}
              aria-label={t("dose.giveOne", { medication: title, time: clockText(slot.time, words) })}
              data-give=""
              data-next-dose={next ? "" : undefined}
              onClick={() => void logSlot(slot, "given", { passLogId })}
            >
              {t("dose.give")}
            </Button>
            <Menu
              label={t("dose.more", { medication: title, time: clockText(slot.time, words) })}
              variant="ghost"
              size="sm"
              shape="square"
              items={[
                {
                  id: "skipped",
                  icon: SkipForward,
                  label: t("dose.skipped"),
                  onAction: () => onMark(slot, "skipped"),
                },
                {
                  id: "refused",
                  icon: Ban,
                  label: t("dose.refused"),
                  onAction: () => onMark(slot, "refused"),
                },
              ]}
            >
              <Ellipsis className="size-5" aria-hidden="true" />
            </Menu>
          </>
        )
      }
      notes={
        (twice || error) && (
          <>
            {twice && <ExtraDoseWarning text={twice} />}
            {error && <Message tone="error">{error}</Message>}
          </>
        )
      }
    >
      {slot.amount && <p className="text-muted text-sm">{keepUnits(slot.amount)}</p>}
      {loggedBy && slot.dose && (
        <p className="text-muted text-sm" data-logged-by>
          {t("dose.by", { name: loggedBy })}
        </p>
      )}
    </MedicationCard>
  );
}
