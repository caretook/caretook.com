import type { RescheduleTarget } from "~/components/entry";

import { events } from "@caretook/data/i18n";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button, CheckField, Message, Sheet, unfinishedDay } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { feltSave } from "~/lib/core/savedTap";
import { endError, sameSchedule } from "~/lib/appointments/entrySchedule";
import { keepOldByDefault, scheduleOf, withMovedStart } from "~/lib/appointments/eventReschedule";
import { getSync } from "~/lib/sync";
import { rescheduleEvent } from "~/lib/appointments/appointments.sync";
import { upcomingTitle } from "~/lib/appointments/upcomingLabels";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { ScheduleFields } from "./ScheduleFields";

/**
 * Rescheduling an event, opened in place from its ⋯ menu (the timeline,
 * Upcoming and the entry page): the new time (its end moves with it, so the
 * event keeps its length; all day and the end can change too), then "Keep
 * the old one as cancelled" (on for an event still to come or already
 * cancelled, off for a past one), and Reschedule.
 *
 * Off, the event just moves: same id, notes and providers; the sheet closes.
 * On, a new event takes over the title, place, providers and notes, the old
 * one stays cancelled and links to it, and the sheet opens the new event.
 * Both are local writes (`rescheduleEvent`), so they work offline.
 */
export function RescheduleSheet({
  entry,
  groupId,
  onClose,
}: {
  entry: RescheduleTarget;
  groupId: string;
  onClose: () => void;
}) {
  const t = useText(events);
  const language = useLanguage();
  const navigate = useNavigate();
  const [initial] = useState(() => scheduleOf(entry));
  const [schedule, setSchedule] = useState(initial);
  const [keepOld, setKeepOld] = useState(() => keepOldByDefault(entry, new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endProblem = endError(schedule);

  const save = async () => {
    if (busy || endProblem) return;
    // Nothing to move: nothing to write.
    if (!keepOld && sameSchedule(schedule, initial)) return onClose();
    setBusy(true);
    setError(null);
    const res = await rescheduleEvent(getSync(), entry.id, { ...schedule, keepOldAsCancelled: keepOld });
    setBusy(false);
    if (!res.ok) return setError(res.issues[0]?.message ?? res.error);
    feltSave("form");
    onClose();
    if (res.id !== entry.id) void navigate(appUrls.entry(groupId, res.id));
  };

  return (
    <Sheet
      guardChanges
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={t("reschedule.title", { title: upcomingTitle(entry, language) })}
    >
      <form
        className="space-y-3"
        data-reschedule-sheet=""
        onSubmit={(e) => {
          e.preventDefault();
          if (!unfinishedDay(e.currentTarget)) void save();
        }}
      >
        <ScheduleFields
          kind="event"
          schedule={schedule}
          timeZone={entry.timeZone}
          startLabel={t("reschedule.newTime")}
          moveStart={withMovedStart}
          onChange={(next) => {
            setSchedule(next);
            setError(null);
          }}
        />
        <CheckField
          label={t("reschedule.keepOld")}
          help={keepOld ? t("reschedule.keepOldHelp") : t("reschedule.moveHelp")}
          checked={keepOld}
          data-keep-old=""
          onChange={(e) => setKeepOld(e.target.checked)}
        />
        {error && <Message tone="error">{error}</Message>}
        <Button
          type="submit"
          variant="primary"
          block
          busy={busy}
          busyLabel={t("reschedule.busy")}
          disabled={!!endProblem}
        >
          {t("reschedule.submit")}
        </Button>
      </form>
    </Sheet>
  );
}
