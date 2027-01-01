import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { LiveNotesEditorHandle } from "~/components/notes";

import { noteText } from "@caretook/data/domain";
import { canHaveNoteDocument } from "@caretook/data/schema";
import { useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { EditorAvatars, LiveNotesEditor } from "~/components/notes";
import { PageBack } from "~/components/shell";
import { Message, Notice, Page, TITLE_SUB, useLostFocus } from "~/components/ui";
import { START_AT_PARAM } from "~/lib/timeline/urls";
import { WHEN_PARAM, WITH_PROVIDER_PARAM } from "~/lib/live-notes/urls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { useRecordView } from "~/lib/core/recentlyViewed";
import { NEW_ENTRY } from "~/lib/live-notes/liveEntry";
import { titleFromText } from "~/lib/live-notes/noteTitle";
import { createNoteDoc } from "~/lib/live-notes/notes.sync";
import { sessionContext } from "~/lib/auth/session";
import { onDemo } from "~/lib/marketing/noindex";
import { papersPdfOnly } from "~/lib/paperwork/pdfOnly";
import { getSync } from "~/lib/sync";
import { entryKind } from "@caretook/data/labels/timeline";
import { entryPage, entryShell, labelWords } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { eventDraftFrom } from "~/lib/assistant/quickEntryDraft";
import { EntryCancelledBanner } from "./EntryCancelledBanner";
import { usePrint } from "~/components/print/controls";
import { EntryPageHeader } from "./EntryPageHeader";
import { EntryPrintView } from "./EntryPrintView";
import { EntryTagsSection } from "./EntryTagsSection";
import { EntryTodos } from "./EntryTodos";
import { EventLinkedEntries } from "./EventLinkedEntries";
import { entryTiming } from "~/lib/appointments/upcoming";
import { entryHeading, landingField, titleState, withEventDraft, wordsKind } from "./entryPage";
import { loadEntry } from "./loadEntry";
import { useEntryMentions } from "./useEntryMentions";
import { useEntryPrint } from "./useEntryPrint";
import { RefusesPhotos } from "./RefusesPhotos";
import { useAddPhoto } from "./useAddPhoto";
import { useLanding } from "./useLanding";
import { useLiveEntry } from "./useLiveEntry";

// Shared by web + native. A note (or an event, or lab results) is its live document: this page
// is where it's written, by several people at once (Yjs), offline included.
// Everything is local; edits sync through PowerSync like the rest of the
// timeline. `/entries/new?kind=note|event|labResults|paperwork` is a draft: the same route, so the
// editor stays mounted when it's saved (see useLiveEntry).

export function meta({ loaderData }: Route.MetaArgs) {
  // The words are the ones in use as the page loaded (`loadEntry`); the title follows the next load.
  return [{ title: pageTitle(loaderData?.heading) }];
}

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const { canLog } = getGroup(context);
  const { db } = context.get(sessionContext);
  const search = new URL(request.url).searchParams;
  return loadEntry(db, {
    groupId: params.groupId,
    entryId: params.entryId,
    kind: search.get("kind"),
    when: search.get(WHEN_PARAM),
    withProvider: search.get(WITH_PROVIDER_PARAM),
    at: search.get(START_AT_PARAM),
    canLog,
  });
}

/**
 * Live queries keep the page current, so submissions need no reload. A
 * draft never reloads in place either: that would make it a new draft.
 */
export function shouldRevalidate({
  formMethod,
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod) return false;
  const draft = currentUrl.pathname.endsWith(`/entries/${NEW_ENTRY}`);
  if (draft && currentUrl.href === nextUrl.href) return false;
  return defaultShouldRevalidate;
}

export default function Entry(props: Route.ComponentProps) {
  // Another entry is another page: start fresh. The draft keeps its id when saved, so it stays.
  // A new event opened from quick entry starts from its draft, in history state: another one at the same
  // URL loads nothing (above), so its own id makes it another page. Read once per state: after sign-out
  // nobody's copy is open, and the page leaving would lose its draft.
  const { loaderData: loaded } = props;
  const state: unknown = useLocation().state;
  const words = useWords();
  const loaderData = useMemo(
    () => withEventDraft(loaded, eventDraftFrom(state), words),
    [loaded, state, words],
  );
  return <EntryPage key={loaderData.entry.id} {...props} loaderData={loaderData} />;
}

function EntryPage({ loaderData, params }: Route.ComponentProps) {
  const { groupId } = params;
  // The document's text, live (the print view's too): an untitled note's title follows it.
  const printed = useEntryPrint(loaderData.entry.id, loaderData.initial);
  const live = useLiveEntry(loaderData, groupId, printed.text);
  const printing = usePrint();
  const { entry, canEditFields, canWriteText, deleted, saveError } = live;
  // Deleted by someone else: focus that was on what goes with it goes to the notice.
  // Its own delete leaves the page, however long after the row is gone that is.
  const deletedNotice = useLostFocus(deleted && !live.removing);
  const fieldsLostNotice = useLostFocus(live.fieldsLost);
  const repeatLostNotice = useLostFocus(live.repeatLost);
  const providersLostNotice = useLostFocus(live.providersLost);
  const t = useText(entryPage);
  const shell = useText(entryShell);
  const words = useWords();
  const { easyRole, userId } = useGroup();
  // Recently viewed (B-947): a saved, live note or event; the todo link box suggests it.
  const viewable = live.stored && !deleted && canHaveNoteDocument(entry.kind);
  useRecordView(userId, entry.kind === "event" ? "event" : "note", viewable ? entry.id : null);
  // Read once: after sign-out closes the database, this page may render once more before it goes.
  const [db] = useState(getSync);
  const editor = useRef<LiveNotesEditorHandle>(null);
  // A mention in the text links the provider, or adds the member, as the With row does.
  const mentions = useEntryMentions({
    groupId,
    entryId: entry.id,
    kind: entry.kind,
    ensureStored: live.ensureStored,
  });
  // A photo placed in the note is the stored entry's file, added by whoever may change its text (not on the demo).
  const owner = useMemo(() => ({ entryId: entry.id }), [entry.id]);
  const photo = useAddPhoto(owner);
  // On the website a paper takes PDFs only, so its text has no photo to add either.
  const noPhotos = entry.kind === "paperwork" && papersPdfOnly();
  const canAddPhoto = live.stored && canWriteText && !onDemo() && !noPhotos;

  const label = labelWords({ entryKind }, entry.kind, words);
  // When it was opened is enough: the heading only names an unnamed event's side of now.
  const [openedAt] = useState(() => new Date());
  const timing = entry.kind === "event" ? entryTiming(entry, openedAt) : undefined;
  // An untitled note is named by its text's start until its title catches up (rows name it so too).
  const named = entry.title || (entry.kind === "note" ? titleFromText(printed.text) : null);
  const heading = entryHeading(label, named, live.isNew && !live.stored, timing, words);
  const title = titleState({
    kind: entry.kind,
    title: entry.title,
    saved: live.stored,
    canWrite: canEditFields,
    deleted,
    t: shell,
  });
  // Opened by quick entry's save: the empty field has the cursor, if they may write it.
  const titleInput = useRef<HTMLTextAreaElement>(null);
  const landing = useLanding(titleInput, () => {
    const hasText = !!noteText(createNoteDoc(loaderData.initial)).trim();
    const field = landingField({ kind: entry.kind, title: entry.title, hasText });
    return (field === "title" ? title.editable : canWriteText) ? field : null;
  });

  const notes = (notice?: string) => (
    <LiveNotesEditor
      key={entry.id}
      ref={editor}
      notice={notice}
      label={t(`editorLabel.${wordsKind(entry.kind)}`)}
      db={db}
      documentId={entry.id}
      groupId={groupId}
      // A rescheduled event's notes carried on in the new one: these stay as they were.
      canWrite={canWriteText}
      initial={loaderData.initial}
      autofocus={live.isNew && !loaderData.pickDay && landing !== "title"}
      ensureSaved={live.ensureSaved}
      // Everyone's chips show current providers and members as current.
      providers={mentions.providers}
      members={mentions.members}
      // A pick links a provider, which only writers who set up do: an Easy helper types plain text.
      mentionPopup={live.canSetUp}
      onMention={mentions.onMention}
      onAdd={mentions.onAdd}
      onImport={mentions.onImport}
      // The easy roles can't open a provider's page.
      linkMentions={!easyRole}
      owner={owner}
      onAddPhoto={canAddPhoto ? photo.onAddPhoto : undefined}
      // B-765: the same editor full screen, for a long note; readers too.
      fullScreen={{
        title: heading,
        aside: <EditorAvatars documentId={entry.id} groupId={groupId} viewerId={db.userId} ground="bar" />,
      }}
    />
  );
  return (
    <Page width="frame" className="print:p-0">
      <PageBack
        to={live.back.to}
        label={live.back.label}
        // Decided on leaving (B-690): a time edited here counts, and Back to the opener is a history step.
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          live.leave();
        }}
        className="print:hidden"
      />

      <h1 className="sr-only">{heading}</h1>
      <div className="space-y-4 print:hidden">
        <EntryPageHeader
          live={live}
          text={printed.text}
          groupId={groupId}
          heading={heading}
          title={title}
          titleInput={titleInput}
          pickDay={loaderData.pickDay}
          onPickTitle={(next) => {
            live.commitTitle(next);
            editor.current?.focus();
          }}
          printing={printing}
          editors={!deleted && <EditorAvatars documentId={entry.id} groupId={groupId} viewerId={db.userId} />}
        />
        {!deleted && (
          <EntryCancelledBanner
            groupId={groupId}
            cancelledAt={entry.cancelledAt}
            cancelledBy={entry.cancelledBy}
            cancelReason={entry.cancelReason}
            rescheduledTo={entry.rescheduledTo}
            onUndo={live.canSetUp ? live.uncancel : undefined}
          />
        )}
        {live.fieldsLost && (
          <Notice
            ref={fieldsLostNotice}
            tone="warning"
            action={{ label: t("fieldsLost.ok"), onAction: live.dismissFieldsLost }}
            data-fields-lost=""
          >
            {t(`fieldsLost.${wordsKind(entry.kind)}`)}
          </Notice>
        )}
        {live.repeatLost && (
          <Notice
            ref={repeatLostNotice}
            tone="warning"
            action={{ label: t("repeatLost.ok"), onAction: live.dismissRepeatLost }}
            data-repeat-lost=""
          >
            {t("repeatLost.text")}
          </Notice>
        )}
        {live.providersLost && (
          <Notice
            ref={providersLostNotice}
            tone="warning"
            action={{ label: t("providersLost.ok"), onAction: live.dismissProvidersLost }}
            data-providers-lost=""
          >
            {t("providersLost.text")}
          </Notice>
        )}
        {(saveError || mentions.error) && <Message tone="error">{saveError || mentions.error}</Message>}

        {deleted ? (
          <Notice
            ref={deletedNotice}
            tone="error"
            action={{
              label: t(`deleted.backTo.${live.back.where}`),
              to: live.back.to,
            }}
          >
            {t("deleted.text")}
          </Notice>
        ) : (
          <>
            {entry.rescheduledTo && (
              <h2 className={`text-muted ${TITLE_SUB}`} data-earlier-notes>
                {t("earlierNotes")}
              </h2>
            )}
            {noPhotos ? <RefusesPhotos>{notes}</RefusesPhotos> : notes()}
            {/* Notes, events and lab results link todos; other kinds have no page here. */}
            {live.stored && canHaveNoteDocument(entry.kind) && (
              <EntryTodos entryId={entry.id} kind={entry.kind} />
            )}
            {/* A paper's tags stand last, after its to-dos; every other kind's are in the header. */}
            {entry.kind === "paperwork" && (
              <EntryTagsSection
                entryId={entry.id}
                createdBy={entry.createdBy}
                label={heading}
                stored={live.stored}
                draft={live.draftTags}
              />
            )}
            {/* An event lists the vitals, doses, symptoms, notes and lab results linked to it. */}
            {live.stored && entry.kind === "event" && <EventLinkedEntries event={entry} name={heading} />}
            {canAddPhoto && <input {...photo.input} />}
          </>
        )}
      </div>
      {!deleted && live.stored && (
        <EntryPrintView
          heading={heading}
          kindLabel={label}
          entry={entry}
          {...printed}
          print={printing.print}
        />
      )}
    </Page>
  );
}
