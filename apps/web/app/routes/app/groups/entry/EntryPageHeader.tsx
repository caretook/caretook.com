import type { ReactNode, RefObject } from "react";
import type { TitleState } from "./entryPage";
import type { LiveEntry } from "./useLiveEntry";

import { entryPage } from "@caretook/data/i18n";
import { canHaveNoteDocument, isPaperworkDetails } from "@caretook/data/schema";
import { useState } from "react";
import {
  CancelEventDialog,
  EntryActions,
  SeriesScopeDialog,
  useEntryRemoval,
  useEventReschedule,
  useRemindMe,
  useSeriesScope,
} from "~/components/entry";
import { Message, ViaTag } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { isUpcoming } from "~/lib/appointments/upcoming";
import { canRemind } from "~/lib/calendars/remindMe";
import { canReschedule } from "~/lib/appointments/eventReschedule";
import { asksScope } from "~/lib/appointments/seriesScope";
import { isLiveEntryKind } from "~/lib/live-notes/liveEntry";
import { onDemo } from "~/lib/marketing/noindex";
import { papersPdfOnly } from "~/lib/paperwork/pdfOnly";
import { startScan } from "~/lib/scan/waitingScans";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { resumeQuickEntry, useQuickEntryOffered } from "~/lib/assistant/quickEntryOpen";
import { useNow } from "~/lib/live-notes/editors.sync";
import { useText } from "~/lib/i18n/useText";
import { useVisitPrep } from "~/components/visitPrep";
import { EntryEvents } from "./EntryEvents";
import { EntryFiles } from "./EntryFiles";
import { EntryLabResults } from "./EntryLabResults";
import { EntryMedications } from "./EntryMedications";
import { dayKeyIn } from "~/lib/timeline/timelineDays";
import { EntryPaperFiles } from "./EntryPaperFiles";
import { EntryReading } from "./EntryReading";
import { EntrySummary } from "./EntrySummary";
import { EntryHeader, EntryTime } from "./EntryHeader";
import { EntryPeopleSections } from "./EntryPeopleSections";
import { EntryPlaceSection } from "./EntryPlaceRow";
import { EntryProvidersSection } from "./EntryProvidersSection";
import { usePeopleSheet, useProvidersSheet } from "./people/usePeopleSheet";
import { EntryRepeat } from "./EntryRepeat";
import { EntryTagsSection } from "./EntryTagsSection";
import { EntryTimeChip } from "./EntryTimeChip";
import { EntryTitleRegion } from "./EntryTitleRegion";
import { wordsKind } from "./entryPage";
import { PeriodSuggestionChip } from "./PeriodSuggestionChip";
import { ShareButton } from "./ShareButton";
import { PlaceFillProvider } from "./usePlaceFill";

/** Re-check every minute whether the event has ended. */
const TICK_MS = 60_000;

/**
 * The entry page's header, filled from its live entry: the title, when it
 * happened (a chip for who may change it), who's writing, and, once there's an entry to
 * link to, Share and the ⋯ menu (for writers, Manage contacts and Manage
 * caretakers (their sheets, a draft's menu too), an upcoming event's Prepare for this visit (not on a
 * cancelled or rescheduled one), an event's Reschedule, its Cancel or Undo
 * cancel, then Print and Delete (at once, back to where it was opened from,
 * with the toast's Undo: `useEntryRemoval`); for viewers, Print);
 * for writers on an event that says the recipient moved, a care period to
 * start; for lab results, the report's values; then a section each: the linked
 * contacts (Seeing or About), an event's Going to, Caretakers and (events)
 * Roles, with the roles an event still to come needs; then its Tags and Files, and a note's or lab
 * results' Events. A paper's stand in its own order: Files (a draft's chosen its own way,
 * `EntryPaperFiles`), Summary, Medications, Events, then About; its Tags follow its to-dos, on the page.
 * On an upcoming series visit, the ⋯ menu's Edit, Reschedule, Cancel and
 * Delete, and a title, time or place typed here, ask Only this visit or
 * This and later visits first.
 */
export function EntryPageHeader({
  live,
  text,
  groupId,
  heading,
  title,
  titleInput,
  pickDay,
  onPickTitle,
  editors,
  printing,
}: {
  live: LiveEntry;
  /** The entry's words, live. */
  text: string;
  groupId: string;
  heading: string;
  title: TitleState;
  /** The title field, for the page to focus too. */
  titleInput: RefObject<HTMLTextAreaElement | null>;
  /** Open the time chip first (`?when=pick`). */
  pickDay: boolean;
  /** A suggested title was chosen. */
  onPickTitle: (title: string) => void;
  editors: ReactNode;
  /** The page's `usePrint`. Not its `busy`: the menu has closed, and one entry's dialog is up at once. */
  printing: { print: () => void; error: string | null };
}) {
  const { entry, canWrite, canEditFields, canSetUp, deleted, stored } = live;
  const now = useNow(TICK_MS);
  const t = useText(entryPage);
  const removal = useEntryRemoval();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const rescheduling = useEventReschedule(groupId, canSetUp && entry.kind === "event");
  const remind = useRemindMe(groupId);
  const scope = useSeriesScope(canSetUp && !!entry.seriesId);
  // The title being typed counts for suggestions until it's saved (or someone else renames it).
  const [typed, setTyped] = useState<{ text: string; over: string | null } | null>(null);
  const currentTitle = typed && typed.over === entry.title ? typed.text : entry.title;
  const schedule = { occurredAt: entry.occurredAt, endsAt: entry.endsAt, allDay: entry.allDay };
  const liveKind = isLiveEntryKind(entry.kind) ? entry.kind : null;
  // Off the page once (the role changed), the time chip has had its arrival: it comes back closed.
  const [asksDay, setAsksDay] = useState(pickDay);
  if (asksDay && !canEditFields) setAsksDay(false);

  const people = {
    entry: {
      id: entry.id,
      kind: entry.kind,
      createdBy: entry.createdBy,
      seriesId: entry.seriesId,
      seriesDetached: entry.seriesDetached,
    },
    ensureStored: live.ensureStored,
    needs: entry.kind === "event" && !entry.cancelledAt && isUpcoming(entry, new Date(now)),
  };
  const pending = {
    ids: live.pendingProviders,
    onDrop: live.dropProvider,
    onRestore: live.restoreProvider,
  };
  const peopleSheet = usePeopleSheet(people);
  const providersSheet = useProvidersSheet({
    entry: people.entry,
    ensureStored: live.ensureStored,
    pending,
  });
  const canManage = canSetUp && !deleted && canHaveNoteDocument(entry.kind);
  const canPrepare =
    canSetUp &&
    stored &&
    !deleted &&
    entry.kind === "event" &&
    !entry.cancelledAt &&
    !entry.rescheduledTo &&
    isUpcoming(entry, new Date(now));
  const prep = useVisitPrep(groupId, canPrepare);
  // A note's words read again for what is in them: a line of Jot's, whose readers are the device's own. The note stays.
  const { userId } = useGroup();
  const jotReads = useFlag("listScan");
  const jotHere = useQuickEntryOffered();
  const canReadAs =
    canSetUp && stored && !deleted && entry.kind === "note" && jotReads && jotHere && !!text.trim();
  const readAs = () => {
    startScan(groupId, userId, { text }, { saved: true });
    resumeQuickEntry();
  };

  // A paper's sections stand in an order of their own: Files, Summary, Medications, Events, About.
  const paper = entry.kind === "paperwork";
  const events = stored &&
    (entry.kind === "note" || entry.kind === "labResults" || entry.kind === "paperwork") && (
      <EntryEvents entry={entry} />
    );
  const files = stored && canHaveNoteDocument(entry.kind) && (
    <EntryFiles
      owner={{ entryId: entry.id }}
      canAdd={live.canWriteText}
      startOpen={paper}
      pdfOnly={paper && papersPdfOnly()}
    />
  );
  // A draft paper's files are chosen its own way, by whoever may add them (nobody on the demo).
  // One whose check is open when it is deleted elsewhere stays to be saved as a new paper.
  const canPickFiles = (live.canWriteText || deleted) && !onDemo();
  const paperFiles = (
    <EntryPaperFiles
      entryId={entry.id}
      day={dayKeyIn(entry.occurredAt, entry.timeZone)}
      at={
        live.daySet
          ? { occurredAt: entry.occurredAt, allDay: entry.allDay, timeZone: entry.timeZone }
          : undefined
      }
      title={currentTitle ?? ""}
      summary={isPaperworkDetails(entry.details) ? entry.details.summary : ""}
      deleted={deleted}
      stored={stored ? files : null}
      ensureStored={live.ensureStored}
    />
  );

  return (
    <>
      <EntryHeader
        kind={entry.kind}
        title={
          <EntryTitleRegion
            key={live.editRevision}
            state={title}
            heading={heading}
            kind={entry.kind}
            title={entry.title}
            groupId={groupId}
            inputRef={titleInput}
            onCommit={live.commitTitle}
            onPick={onPickTitle}
            onTextChange={(text) => setTyped({ text, over: entry.title })}
          />
        }
        time={
          canEditFields && !deleted && liveKind ? (
            <EntryTimeChip
              key={live.editRevision}
              kind={liveKind}
              schedule={schedule}
              timeZone={entry.timeZone}
              // Once saved it's had its day: a chip that comes back doesn't open by itself.
              pickDay={asksDay && !stored}
              // A new event's day picked first: a title is what saves it (B-692).
              onFirstDayPick={() => titleInput.current?.focus()}
              onChange={live.changeSchedule}
            />
          ) : (
            <>
              <EntryTime {...schedule} timeZone={entry.timeZone} />
              {!canWrite && ` · ${t("viewOnly")}`}
            </>
          )
        }
        actions={
          // A draft's menu is Manage contacts and Manage people alone: each sheet saves it first.
          (stored || canManage) && (
            <>
              {stored && <ShareButton title={heading} path={appUrls.entry(groupId, entry.id)} />}
              <EntryActions
                kind={entry.kind}
                entry={stored ? { id: entry.id, createdBy: entry.createdBy, label: heading } : undefined}
                label={t(`actionsLabel.${wordsKind(entry.kind)}`)}
                onManageProviders={canManage ? providersSheet.open : undefined}
                onManageCaretakers={canManage ? peopleSheet.open : undefined}
                onReadAs={canReadAs ? readAs : undefined}
                onPrepare={canPrepare ? () => prep.ask({ id: entry.id, title: entry.title }) : undefined}
                onEdit={
                  stored && canSetUp && asksScope(entry, new Date())
                    ? () => scope.ask(entry, "edit", { only: live.onlyThisVisit })
                    : undefined
                }
                cancel={
                  stored && canSetUp && entry.kind === "event"
                    ? {
                        cancelled: !!entry.cancelledAt,
                        onCancel: () => scope.ask(entry, "cancel", { only: () => setConfirmCancel(true) }),
                        onUncancel: live.uncancel,
                        onReschedule: canReschedule(entry)
                          ? () => scope.ask(entry, "reschedule", { only: () => rescheduling.ask(entry) })
                          : undefined,
                      }
                    : undefined
                }
                onRemind={
                  stored && canRemind(entry, new Date())
                    ? () => remind.ask({ id: entry.id, title: heading })
                    : undefined
                }
                // Everyone can print; writers delete any entry, an Easy helper their own.
                onPrint={stored ? printing.print : undefined}
                onDelete={
                  stored && canWrite
                    ? () => {
                        const only = () => void live.leaveAfter(removal.remove(entry));
                        const removeLater = () =>
                          scope.later(entry, { action: "delete" }, { only }).then((res) => res.ok);
                        scope.ask(entry, "delete", {
                          only,
                          later: () => void live.leaveAfter(removeLater()),
                        });
                      }
                    : undefined
                }
              />
            </>
          )
        }
        editors={editors}
        via={entry.via && <ViaTag via={entry.via} />}
        repeat={<EntryRepeat live={live} />}
        sections={
          <PlaceFillProvider groupId={groupId} entryId={entry.id}>
            {/* A paper leads with what it is: its files, its summary and what it names. A check open on it outlives it. */}
            {(deleted || (stored && canEditFields)) && <EntryReading live={live} groupId={groupId} />}
            {paper && canPickFiles && paperFiles}
            {!deleted && (
              <>
                {providersSheet.element}
                {peopleSheet.element}
                {paper && !canPickFiles && files}
                {paper && <EntrySummary live={live} />}
                {paper && stored && <EntryMedications entry={entry} />}
                {paper && events}
                {entry.kind === "labResults" && <EntryLabResults live={live} groupId={groupId} />}
                <EntryProvidersSection
                  {...people}
                  groupId={groupId}
                  canWrite={canSetUp}
                  title={currentTitle}
                  place={entry.kind === "event" ? entry.place : null}
                  pending={pending}
                />
                {entry.kind === "event" && (
                  <EntryPlaceSection
                    entryId={entry.id}
                    place={entry.place}
                    canWrite={canEditFields}
                    editRevision={live.editRevision}
                    onCommit={live.commitPlace}
                  />
                )}
                <EntryPeopleSections {...people} />
                {/* A paper's tags come last on its page, after its to-dos (the route's). */}
                {!paper && (
                  <EntryTagsSection
                    entryId={entry.id}
                    createdBy={entry.createdBy}
                    label={heading}
                    stored={stored}
                    draft={live.draftTags}
                  />
                )}
                {/* Events before Files: the Files band stays last, right above the editor. */}
                {!paper && events}
                {!paper && files}
              </>
            )}
          </PlaceFillProvider>
        }
        suggestion={
          canSetUp &&
          !deleted &&
          stored &&
          entry.kind === "event" &&
          !entry.cancelledAt && (
            <PeriodSuggestionChip
              groupId={groupId}
              entryId={entry.id}
              title={currentTitle}
              occurredAt={entry.occurredAt}
              allDay={entry.allDay}
            />
          )
        }
      />
      <CancelEventDialog
        open={confirmCancel}
        onConfirm={(reason) => {
          setConfirmCancel(false);
          live.cancel(reason);
        }}
        onClose={() => setConfirmCancel(false)}
      />
      {rescheduling.sheet}
      {prep.sheet}
      {remind.sheet}
      {scope.element}
      <SeriesScopeDialog
        open={live.scopeAsked}
        action="edit"
        onChoose={live.chooseScope}
        onClose={() => live.chooseScope(null)}
      />
      <Message tone="error">{scope.error ?? removal.error ?? printing.error}</Message>
    </>
  );
}
