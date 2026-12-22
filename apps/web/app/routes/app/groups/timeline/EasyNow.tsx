import type { DuePass } from "@caretook/data/schema";
import type { ReactNode } from "react";

import { timelineToday } from "@caretook/data/i18n";
import { CalendarClock, CheckCheck } from "lucide-react";
import { useMemo } from "react";
import { PassUndoStatus, usePassLog } from "~/components/medications";
import { Button, ICON_LG, Message, Skeleton } from "~/components/ui";
import { useHold } from "~/lib/core/useHold";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useDueDoses } from "~/lib/medications/dueDoses.sync";
import { EASY_BLOCK, EASY_HEADING, STALE } from "./layout";
import { duePasses, isPassDueNow, givePassText, medicationCountText, passTitle } from "@caretook/data/schema";

/** Where the Upcoming block's Undo is shown (`PassUndoStatus`'s `place`). */
export const EASY_NOW_UNDO = "easyNow";

/**
 * A long name wraps, so the button grows, and its tick stays with the first
 * line: the margin puts the 20px icon in the middle of a 28px line. The
 * padding keeps a one-line button at the big button's 48px.
 */
const GIVE =
  "h-auto min-h-12 items-start justify-start py-2.25 text-start text-xl [&>svg]:mt-1 [&>svg]:shrink-0";

/**
 * One due pass's big Given all, with its own error. Each has its own
 * `usePassLog`, so a tap on one while another's write is out still logs.
 * `given`: logged, and holding its place a moment longer.
 */
function GivePass({
  groupId,
  pass,
  given,
  fresh,
  holdFor,
}: {
  groupId: string;
  pass: DuePass;
  given: boolean;
  fresh: boolean;
  holdFor: (write: () => Promise<unknown>) => Promise<void>;
}) {
  const words = useWords();
  const { givenAll, busy, error } = usePassLog(groupId);
  return (
    <li>
      <Button
        variant={pass.state === "overdue" ? "danger" : "warning"}
        size="lg"
        block
        icon={CheckCheck}
        className={GIVE}
        disabled={busy || given || !fresh}
        data-easy-give={pass.key}
        onClick={() => void holdFor(() => givenAll(pass, { place: EASY_NOW_UNDO }))}
      >
        {givePassText(pass, words)}
      </Button>
      <Message tone="error" className="text-base!">
        {error}
      </Message>
    </li>
  );
}

/**
 * Easy mode's Upcoming block: what needs doing. Each pass due
 * now (named or a time of its own) as one big Given all button ("Give
 * evening meds (4)"), with Undo for about 10 s, as on the medication strip;
 * one just given keeps its place for a moment (`useHold`), off, so the next
 * tap lands on the button it was aimed at;
 * then `next` (the next appointment, given by the caller: `EasyNext`, which
 * opens the next five). Viewers get the due passes as text and no Given all. Nothing at all when nothing is due and
 * there's no `next`. Local data, so it works offline.
 *
 * It never pops in (the tile cache): passes remembered from earlier this
 * session paint at once, dimmed (`data-stale`, buttons off) until the
 * device confirms them; on a first visit a skeleton holds their place.
 */
export function EasyNow({
  groupId,
  canWrite,
  next,
}: {
  groupId: string;
  canWrite: boolean;
  next?: ReactNode;
}) {
  const t = useText(timelineToday);
  const words = useWords();
  const { due, ready, fresh, passes } = useDueDoses(groupId);
  const dueNow = useMemo(
    () => (ready ? duePasses(due, passes).filter(isPassDueNow) : []),
    [due, ready, passes],
  );
  const { held, holdFor } = useHold(groupId, dueNow);
  // A pass no longer due is given; one that came due meanwhile joins at the end.
  const shown = useMemo(() => {
    const live = new Set(dueNow.map((pass) => pass.key));
    const all = new Map([...(held ?? []), ...dueNow].map((pass) => [pass.key, pass]));
    return [...all.values()].map((pass) => ({ pass, given: !live.has(pass.key) }));
  }, [held, dueNow]);

  // The Undo line stays mounted while a round was just logged, even once nothing is due.
  if (ready && !dueNow.length && !next && !canWrite) return null;
  const stale = fresh ? "" : STALE;
  // A card only while it shows something (an Undo line alone stays plain).
  const shows = shown.length > 0 || !!next || !ready;
  return (
    <section
      aria-label={t("now.heading")}
      className={`space-y-3 ${shows ? EASY_BLOCK : ""}`}
      data-easy-now=""
    >
      {shows && (
        <h2 className={EASY_HEADING}>
          <CalendarClock aria-hidden="true" className={`text-primary-ink ${ICON_LG}`} />
          {t("now.heading")}
        </h2>
      )}
      {!ready && (
        <div className="h-16" aria-hidden="true" data-easy-skeleton="now">
          <Skeleton lines={3} />
        </div>
      )}
      {shown.length > 0 &&
        (canWrite ? (
          <ul
            className={`space-y-2 ${stale}`}
            aria-label={t("now.dueList")}
            data-stale={fresh ? undefined : ""}
          >
            {shown.map(({ pass, given }) => (
              <GivePass
                key={pass.key}
                groupId={groupId}
                pass={pass}
                given={given}
                fresh={fresh}
                holdFor={holdFor}
              />
            ))}
          </ul>
        ) : (
          <ul
            className={`space-y-1 text-xl ${stale}`}
            aria-label={t("now.dueList")}
            data-stale={fresh ? undefined : ""}
          >
            {dueNow.map((pass) => (
              <li key={pass.key} data-easy-due={pass.key}>
                {t(pass.state === "overdue" ? "now.overdueLine" : "now.dueLine", {
                  pass: passTitle(pass),
                  medications: medicationCountText(pass.open.length, words),
                })}
              </li>
            ))}
          </ul>
        ))}
      {canWrite && <PassUndoStatus groupId={groupId} place={EASY_NOW_UNDO} className="text-base" />}
      {next}
    </section>
  );
}
