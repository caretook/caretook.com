import type { MarkStatus } from "./DoseSlotRow";
import type { BadgeTone } from "~/components/ui";

import { CheckCheck } from "lucide-react";
import { useId, useState } from "react";
import { clockText } from "@caretook/data/domain";
import { listWords, medications } from "@caretook/data/i18n";
import { Badge, Button, Chevron, Collapse, Message, STATUS_TONE, TITLE_SECTION } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { ActionsColumn } from "./ActionsColumn";
import { DoseSlotRow } from "./DoseSlotRow";
import { PassExtraDoseWarnings } from "./ExtraDoseWarning";
import { usePassLog } from "./usePassLog";
import type { DoseSlot, DuePass, PassState } from "@caretook/data/schema";
import {
  givenAllLabel,
  shortMedicationName,
  passLoggedText,
  passStateText,
  passTitle,
  passLogIdFor,
} from "@caretook/data/schema";

/** A pass state's badge tone (here and on the Passes tab). */
export const PASS_TONE: Record<PassState, BadgeTone> = {
  upcoming: "neutral",
  due: STATUS_TONE.dueSoon,
  overdue: STATUS_TONE.overdue,
  done: STATUS_TONE.done,
};

/**
 * One of today's passes (Today, the Dose sheet): its name and time, its
 * state, who logged what so far, and, for writers while anything in it is
 * open, **Given all** (every open medication, given now; then Undo). The
 * expand lists each medication with its own Given, Skipped and Refused, which
 * join the pass's round. A medication given twice in it is called out on
 * the card. Viewers see the same without logging controls. Given all is solid
 * unless another round comes first (`next`); a medication's own Given never is.
 */
export function PassCard({
  pass,
  groupId,
  timeZone,
  canWrite,
  nameOf,
  onMark,
  defaultExpanded = false,
  underTime = false,
  next = true,
}: {
  pass: DuePass;
  groupId: string;
  timeZone: string;
  canWrite: boolean;
  /** A user's name as it reads here ("you" for the viewer). */
  nameOf: (userId: string) => string;
  onMark: (slot: DoseSlot, status: MarkStatus, passLogId: string) => void;
  defaultExpanded?: boolean;
  /** Under a time header (Schedule's Today): the header says the time, so the card's title doesn't, one level down. */
  underTime?: boolean;
  /** The next round to give on its screen: its Given all is the solid button, a later one's outlined. */
  next?: boolean;
}) {
  const t = useText(medications);
  const words = useWords();
  const { givenAll, busy, error } = usePassLog(groupId);
  const [expanded, setExpanded] = useState(defaultExpanded);
  // The round a single mark joins: the pass's, else the one its key and day
  // derive, so two members' marks in one pass fold into one timeline item.
  const passLogId = passLogIdFor(pass);
  const listId = useId();
  const title = passTitle(pass);
  const logged = passLoggedText(pass, nameOf, words);
  const Heading = underTime ? "h4" : "h3";

  return (
    <section
      aria-label={t("pass.label", { pass: title, time: clockText(pass.time, words) })}
      className="rounded-box border-base-300 bg-base-100 border"
      data-pass={pass.key}
      data-pass-state={pass.state}
      data-pass-partly={pass.partly ? "" : undefined}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
        <div className="min-w-0 flex-1">
          <Heading className={TITLE_SECTION}>
            <span data-pass-name>{title}</span>
            {!underTime && (
              <>
                {" "}
                <time className="text-muted font-normal tabular-nums">{clockText(pass.time, words)}</time>
              </>
            )}
          </Heading>
          <p className="text-muted text-sm" data-pass-summary>
            {logged ??
              listWords(
                pass.slots.map((s) => keepUnits(shortMedicationName(s.medication))),
                words,
              )}
          </p>
        </div>
        <ActionsColumn
          status={
            <Badge tone={PASS_TONE[pass.state]} className="shrink-0" data-pass-badge="">
              {passStateText(pass, words)}
            </Badge>
          }
          actions={
            <>
              {canWrite && pass.open.length > 0 && (
                <Button
                  variant={next ? "primary" : "outlined"}
                  size="sm"
                  icon={CheckCheck}
                  busy={busy}
                  aria-label={givenAllLabel(pass, words)}
                  data-given-all=""
                  data-next-dose={next ? "" : undefined}
                  onClick={() => void givenAll(pass)}
                >
                  {t("pass.givenAll")}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                shape="square"
                expanded={expanded}
                controls={listId}
                aria-label={t(expanded ? "pass.hide" : "pass.show", { pass: title })}
                data-pass-expand=""
                onClick={() => setExpanded((e) => !e)}
              >
                <Chevron open={expanded} closed="down" />
              </Button>
            </>
          }
        />
        {/* On the card itself, so a double dose reads without opening it. */}
        <PassExtraDoseWarnings pass={pass} timeZone={timeZone} className="w-full" />
        {error && (
          <Message tone="error" className="w-full">
            {error}
          </Message>
        )}
      </div>
      <Collapse open={expanded} id={listId}>
        <ul className="border-base-300 divide-base-300 divide-y border-t">
          {pass.slots.map((slot) => (
            <DoseSlotRow
              key={slot.medication.id}
              slot={slot}
              groupId={groupId}
              timeZone={timeZone}
              canWrite={canWrite}
              passLogId={passLogId}
              loggedBy={slot.dose?.createdBy ? nameOf(slot.dose.createdBy) : null}
              onMark={(s, status) => onMark(s, status, passLogId)}
            />
          ))}
        </ul>
      </Collapse>
    </section>
  );
}
