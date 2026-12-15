import type { SeriesRow } from "~/lib/appointments/series.sync";
import type { LiveEntry } from "./useLiveEntry";

import { entrySections as sectionText } from "@caretook/data/i18n";
import { Repeat } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { RepeatMark } from "~/components/entry";
import { Button } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { defaultChoice, draftTiming } from "~/lib/appointments/repeatChoice";
import { seriesQuery, toRepeatInput } from "~/lib/appointments/series.sync";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { ENTRY_CHIP } from "./entryPage";
import { repeatText } from "@caretook/data/domain";

// The field's preview needs rrule: its folder loads only when Repeat opens.
const RepeatSheet = lazy(() => import("~/components/repeat").then((m) => ({ default: m.RepeatSheet })));

/** Stable: useLiveQuery restarts on a new starting array. */
const NO_ROWS: SeriesRow[] = [];

/**
 * How the entry repeats, under its time. A series visit
 * shows its rule in words ("Every Mon, Wed, Fri at 6:00"), for viewers too.
 * A new note or event (writers) gets a Repeat button that opens the repeat
 * sheet; a repeat chosen on a draft shows here until the draft is saved as
 * a series.
 */
export function EntryRepeat({ live }: { live: LiveEntry }) {
  const { entry, canSetUp, isNew, deleted, repeat } = live;
  const { recipient } = useGroup();
  const t = useText(sectionText);
  const words = useWords();
  const [open, setOpen] = useState(false);
  // Closed with the button as the role changes: the role back doesn't open it again.
  if (open && !canSetUp) setOpen(false);
  const query = seriesQuery(entry.seriesId);
  const rows = useLiveQuery<SeriesRow>(query.sql, query.params, NO_ROWS);
  if (deleted || (entry.kind !== "event" && entry.kind !== "note")) return null;

  if (entry.seriesId) {
    const series = toRepeatInput(rows[0]);
    return (
      <p className="text-muted flex items-center gap-1 text-sm" data-repeat-text>
        <RepeatMark seriesId={entry.seriesId} />
        <span>{series ? repeatText(series, words) : t("repeat.some")}</span>
      </p>
    );
  }
  // Series are events only: a note has no Repeat.
  if (!canSetUp || !isNew || entry.kind !== "event") return null;
  const kind = "event";

  const schedule = { occurredAt: entry.occurredAt, endsAt: entry.endsAt, allDay: entry.allDay };
  const timing = draftTiming(schedule, {
    entryTimeZone: entry.timeZone,
    recipientTimeZone: recipient?.timeZone ?? entry.timeZone,
  });
  const label = repeat ? repeatText({ ...timing, rule: repeat.rule, kind }, words) : t("repeat.none");

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        shape="pill"
        icon={Repeat}
        className={ENTRY_CHIP}
        aria-label={t("repeat.button", { label })}
        onClick={() => setOpen(true)}
        data-repeat-button=""
      >
        {label}
      </Button>
      {open && (
        <Suspense fallback={null}>
          <RepeatSheet
            initial={repeat?.choice ?? defaultChoice(timing.startsOn)}
            timing={timing}
            kind={kind}
            onClose={() => setOpen(false)}
            onDone={(choice, rule) => {
              setOpen(false);
              live.applyRepeat(choice, rule);
            }}
          />
        </Suspense>
      )}
    </>
  );
}
