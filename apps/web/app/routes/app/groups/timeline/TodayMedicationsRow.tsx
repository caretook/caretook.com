import type { TodayCardData } from "./useTodayCard";

import { timelineToday } from "@caretook/data/i18n";
import { CheckCheck, Pill } from "lucide-react";
import { useLocation } from "react-router";
import { RecordLink } from "~/components/links";
import { MEDICATION_GLYPH, PassUndoStatus, usePassLog } from "~/components/medications";
import { Button, Message } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { useHold } from "~/lib/core/useHold";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { medicationStripText } from "~/lib/medications/medicationStrip";
import { useZoneNote } from "~/lib/profiles/useZoneNote";
import { SHEET_LINK_STATE } from "./sheet";
import { TodayRow, TodayRowSkeleton } from "./TodayRow";
import { givenAllLabel } from "@caretook/data/schema";

/**
 * The Today card's medications row (B-86's strip, moved): there while the
 * group has scheduled medications. "Next: Evening · 20:00 · 4 meds" until a
 * pass is due; then "Due: …" with **Given all** for writers, and "Overdue: …"
 * (an overdue earlier pass takes the row). For writers the pass's name opens
 * the Dose sheet on that pass (filters kept); Given all logs every open
 * medication in it and offers Undo below. The pass just given keeps the row
 * for a moment (`useHold`), its Given all off, so the rest of a double click
 * never gives the next one. Viewers get the text only.
 * Remembered from earlier this session, it's dimmed with Given all off until
 * the device confirms it; on a first visit a skeleton holds its place.
 */
export function TodayMedicationsRow({
  groupId,
  canWrite,
  medications,
  status: liveStatus,
}: {
  groupId: string;
  canWrite: boolean;
  medications: TodayCardData["medications"];
  status: TodayCardData["status"]["medications"];
}) {
  const t = useText(timelineToday);
  const { easyRole } = useGroup();
  const words = useWords();
  const { ready, fresh, timeZone } = medications;
  const zoneNote = useZoneNote(timeZone);
  const { search } = useLocation();
  const { givenAll, busy, error } = usePassLog(groupId);
  const live = { strip: medications.strip, status: liveStatus };
  const { held, holdFor } = useHold(groupId, live);
  // Given, until the next pass takes the row; still open (its write out, refused or undone), it shows as it is.
  const given = !!held?.strip && held.strip.pass.key !== live.strip?.pass.key;
  const { strip, status } = given ? held : live;
  if (!ready) return <TodayRowSkeleton row="medications" />;
  if (!strip) return null;

  const { state, pass, tomorrow } = strip;
  const { lead, title, rest, text } = medicationStripText(strip, words);
  const dueNow = state !== "next";

  return (
    <TodayRow
      row="medications"
      status={status}
      Icon={Pill}
      stale={!fresh}
      seeAll={appUrls.medicationSchedule(groupId)}
      seeAllLabel={t("card.seeAllMedications")}
      action={
        canWrite &&
        dueNow && (
          <Button
            variant={state === "overdue" ? "danger" : "warning"}
            size="xs"
            icon={CheckCheck}
            className="shrink-0"
            disabled={busy || given || !fresh}
            aria-label={givenAllLabel(pass, words)}
            data-given-all=""
            onClick={() => void holdFor(() => givenAll(pass))}
          >
            {t("card.givenAll")}
          </Button>
        )
      }
      below={
        <>
          {error && (
            <Message tone="error" className="px-3 pb-1">
              {error}
            </Message>
          )}
          <PassUndoStatus groupId={groupId} className="not-empty:px-3 not-empty:pb-2" />
        </>
      }
    >
      {/* The name is what the row is for: the time and count are cut first, and only then a long name. */}
      <span
        className="flex min-w-0 items-center"
        data-med-pass={tomorrow ? undefined : pass.key}
        data-med-state={state}
        title={zoneNote ? `${text} · ${zoneNote}` : text}
      >
        <span className={`me-1 shrink-0 ${dueNow ? "font-semibold" : "text-muted"}`}>{lead}:</span>{" "}
        {canWrite && !tomorrow ? (
          <RecordLink
            oneLine
            to={appUrls.newDose(
              groupId,
              pass.passId
                ? { passId: pass.passId, search }
                : {
                    medicationId: pass.open[0]?.medication.id ?? pass.slots[0]?.medication.id,
                    slot: pass.time,
                    search,
                  },
            )}
            state={SHEET_LINK_STATE}
            preventScrollReset
            prefetch="render"
            icon={MEDICATION_GLYPH}
            accent={sectionAccent("medications", { easy: easyRole })?.accent}
            aria-label={t("card.openDose", { title })}
            data-med-open=""
          >
            {title}
          </RecordLink>
        ) : (
          <span className="min-w-0 truncate font-medium">{title}</span>
        )}
        <span className="ms-1 min-w-0 flex-1 truncate">
          {" "}
          · {rest}
          {zoneNote && <span className="text-faint"> · {zoneNote}</span>}
        </span>
      </span>
    </TodayRow>
  );
}
