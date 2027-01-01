import type { MemberRow } from "~/lib/timeline/timeline.sync";
import type { Marking } from "~/components/medications";
import type { PassLike, DoseSlot, DueDoses, DuePass } from "@caretook/data/schema";

import { clockText } from "@caretook/data/domain";
import { common, medications } from "@caretook/data/i18n";
import { useMemo, useState } from "react";
import { EmptyState, List, TITLE_DAY, TITLE_SUB } from "~/components/ui";
import { DoseSlotRow, MarkDoseDialog, PassCard, UndoToastProvider } from "~/components/medications";
import { useZoneNote } from "~/lib/profiles/useZoneNote";
import { useMemberNames } from "~/lib/care-groups/memberNames.sync";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { AsNeededPassGroup } from "./AsNeededPassGroup";
import { AsNeededRow } from "./AsNeededRow";
import {
  asNeededRounds,
  duePasses,
  firstDosesTomorrow,
  isNamedPass,
  isOpen,
  missedText,
  sortPasses,
} from "@caretook/data/schema";

/**
 * Today in order, one time display (B-2494): each time once, as a header,
 * then what is due then: its named passes (cards) and the medications at a
 * time of their own (rows).
 */
type Block = { at: string; time: string; passes: DuePass[]; slots: DoseSlot[] };
const blocksOf = (passes: readonly DuePass[]): Block[] => {
  const blocks: Block[] = [];
  for (const pass of passes) {
    let block = blocks.at(-1);
    if (block?.time !== pass.time)
      blocks.push((block = { at: pass.at, time: pass.time, passes: [], slots: [] }));
    if (isNamedPass(pass)) block.passes.push(pass);
    else block.slots.push(...pass.slots);
  }
  return blocks;
};

/** The first of today's still open, in the order shown: a named pass's key, or a medication's at a time of its own. */
const slotKey = (slot: DoseSlot) => `${slot.medication.id}@${slot.time}`;
const nextOpen = (blocks: readonly Block[]) => {
  for (const { passes, slots } of blocks) {
    const pass = passes.find((p) => p.open.length > 0);
    if (pass) return pass.key;
    const slot = slots.find(isOpen);
    if (slot) return slotKey(slot);
  }
  return null;
};

/**
 * Today, at the top of the medication list, by pass (in the recipient's
 * zone), one time header for each time, then what is due then: each named
 * pass as a card (its name, state, who logged what, Given all for writers
 * and an expand with each medication) and each medication at a time of its
 * own as a row with its state; then a line for each Med time or medication
 * added today after its time, saying it starts tomorrow
 * (`firstDosesTomorrow`); under As needed, each as-needed
 * Med time as one group (`AsNeededPassGroup`, in the passes' order), then the
 * as-needed medications in none, each with its count over the last 24 hours; and yesterday's missed doses on one line. Viewers see it
 * all without logging controls. With none of these it says nothing is
 * scheduled today, once the device has answered (`fresh`), never that all was
 * given: given doses stay listed. Only the next round or dose not yet given
 * has a solid button (`nextOpen`). Every dose logged here offers Undo as a toast ("Tylenol logged ·
 * Undo", `UndoToastProvider`), not an inline line.
 */
export function TodaySection({
  due,
  passes,
  fresh,
  groupId,
  userId,
  memberRows,
  canWrite,
}: {
  due: DueDoses;
  /** The group's passes (deleted ones too), for their names and as-needed Med times. */
  passes: readonly PassLike[];
  /** The device has answered: until then, nothing shows in place of nothing scheduled. */
  fresh: boolean;
  groupId: string;
  userId: string;
  /** The group's members, as the loader read them. */
  memberRows: MemberRow[];
  canWrite: boolean;
}) {
  const t = useText(medications);
  const shared = useText(common);
  const words = useWords();
  const [marking, setMarking] = useState<Marking | null>(null);
  const nameOf = useMemberNames(groupId, userId, memberRows);
  const zoneNote = useZoneNote(due.timeZone);
  const blocks = useMemo(() => blocksOf(duePasses(due, passes)), [due, passes]);
  const next = useMemo(() => nextOpen(blocks), [blocks]);
  const starting = useMemo(() => firstDosesTomorrow(due, passes), [due, passes]);
  const rounds = useMemo(() => asNeededRounds(due, sortPasses(passes)), [due, passes]);
  const inRounds = new Set(rounds.flatMap((r) => r.medications.map((a) => a.medication.id)));
  const ownAsNeeded = due.asNeeded.filter((a) => !inRounds.has(a.medication.id));
  const missed = missedText(due.missed, words);
  const empty = !due.slots.length && !due.asNeeded.length && !starting.length && !missed;
  if (empty && !fresh) return null;

  return (
    <UndoToastProvider value={true}>
      <section aria-labelledby="today-heading" className="space-y-3" data-today>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id="today-heading" className={TITLE_DAY}>
            {shared("time.today")}
          </h2>
          {zoneNote && <p className="text-muted text-sm">{zoneNote}</p>}
        </div>

        {empty && <EmptyState>{t("schedule.nothingToday")}</EmptyState>}

        {blocks.map((block) => (
          <section
            key={block.at}
            aria-labelledby={`today-${block.time}`}
            className="space-y-1"
            data-slot-time={block.time}
          >
            <h3 id={`today-${block.time}`} className={`${TITLE_SUB} text-muted`}>
              {clockText(block.time, words)}
            </h3>
            {block.passes.map((pass) => (
              <PassCard
                key={pass.key}
                pass={pass}
                groupId={groupId}
                timeZone={due.timeZone}
                canWrite={canWrite}
                nameOf={nameOf}
                underTime
                next={pass.key === next}
                onMark={(slot, status, passLogId) => setMarking({ slot, status, passLogId })}
              />
            ))}
            {block.slots.length > 0 && (
              <List>
                {block.slots.map((slot) => (
                  <DoseSlotRow
                    key={slot.medication.id}
                    slot={slot}
                    groupId={groupId}
                    timeZone={due.timeZone}
                    canWrite={canWrite}
                    next={slotKey(slot) === next}
                    loggedBy={slot.dose?.createdBy ? nameOf(slot.dose.createdBy) : null}
                    onMark={(s, status) => setMarking({ slot: s, status })}
                  />
                ))}
              </List>
            )}
          </section>
        ))}

        {starting.length > 0 && (
          <div className="space-y-1">
            {starting.map(({ key, name, time }) => (
              <p key={key} className="text-muted text-sm" data-starts-tomorrow={key}>
                {t("schedule.startsTomorrow", { name, time: clockText(time, words) })}
              </p>
            ))}
          </div>
        )}

        {due.asNeeded.length > 0 && (
          <section aria-labelledby="today-as-needed" className="space-y-2">
            <h3 id="today-as-needed" className={`${TITLE_SUB} text-muted`}>
              {t("schedule.asNeeded")}
            </h3>
            {rounds.map((round) => (
              <AsNeededPassGroup
                key={round.passId}
                round={round}
                due={due}
                groupId={groupId}
                canWrite={canWrite}
              />
            ))}
            {ownAsNeeded.length > 0 && (
              <List>
                {ownAsNeeded.map((item) => (
                  <AsNeededRow
                    key={item.medication.id}
                    item={item}
                    due={due}
                    groupId={groupId}
                    canWrite={canWrite}
                  />
                ))}
              </List>
            )}
          </section>
        )}

        {missed && (
          <p className="text-muted text-sm" data-missed>
            {missed}
          </p>
        )}

        {canWrite && <MarkDoseDialog marking={marking} groupId={groupId} onClose={() => setMarking(null)} />}
      </section>
    </UndoToastProvider>
  );
}
