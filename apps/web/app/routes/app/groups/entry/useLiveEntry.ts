import type * as Y from "yjs";
import type { LabResult, TimelineEntryDetails, TimelineEntryKind } from "@caretook/data/schema";
import type { SeriesEditChange, SeriesScope } from "@caretook/data/series";
import type { ActionResult } from "~/lib/core/api";
import type { Schedule } from "~/lib/appointments/entrySchedule";
import type { RepeatChoice } from "~/lib/appointments/repeatChoice";
import type { MaterializeInput } from "~/lib/live-notes/liveEntry.sync";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { EntryRow } from "~/lib/timeline/timeline.sync";
import type { EntryPageData } from "./loadEntry";
import type { DraftTags } from "./useDraftTags";

import { entryPage } from "@caretook/data/i18n";
import { canHaveNoteDocument } from "@caretook/data/schema";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { UNSAFE_DataRouterContext, useLocation, useNavigate } from "react-router";
import { toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { useGroup } from "~/lib/app-shell/group";
import { feltSave } from "~/lib/core/savedTap";
import { isLiveEntryKind, savedTitle, shouldMaterialize } from "~/lib/live-notes/liveEntry";
import { copiedTitle, titleFromText } from "~/lib/live-notes/noteTitle";
import { samePageState } from "@caretook/ui";
import { useText } from "~/lib/i18n/useText";
import { getSync, useLiveQuery } from "~/lib/sync";
import { cancelEvent, uncancelEvent } from "~/lib/appointments/appointments.sync";
import { draftTiming } from "~/lib/appointments/repeatChoice";
import { applySeriesEdit, createSeries } from "~/lib/appointments/series.sync";
import { recordSeriesLater } from "~/lib/appointments/seriesLaterUndo";
import { asksScopeOnEdit, openedForOnlyThisVisit } from "~/lib/appointments/seriesScope";
import {
  backIsHistoryStep,
  plannerReturnFrom,
  plannerReturnState,
  plannerReturnTo,
} from "~/lib/appointments/plannerReturn";
import { localTimeZone } from "~/lib/core/format";
import { entryLabel } from "~/lib/timeline/entryLabels";
import { dayKeyIn } from "~/lib/timeline/timelineDays";
import { entryOriginFrom, entryOriginState } from "~/lib/timeline/entryOrigin";
import { entrySql, readEntryRows } from "~/lib/timeline/entryPage.sync";
import { materializeLiveEntry, oneSaveAtATime } from "~/lib/live-notes/liveEntry.sync";
import { JUMP_LINK_STATE } from "~/lib/timeline/timelineJump";
import { linkProvider, unlinkProvider } from "~/lib/providers/providers.sync";
import { canWrite as writesIn, forbidden, toTimelineEntry, updateEntry } from "~/lib/timeline/timeline.sync";
import { canChangeEntry, canChangeEntryText, canLogEntry, noteHasContent } from "@caretook/data/domain";
import { wordsKind } from "./entryPage";
import { useDraftTags } from "./useDraftTags";
import { fillPlaceFrom, officeOf } from "./usePlaceFill";

/** Where the page was opened from: the screen Back names, and the deleted notice says. */
export type BackWhere = "timeline" | "planner" | "provider" | "todo";

export type LiveEntry = {
  /** The entry as it is now: the stored row (live), else the draft. */
  entry: {
    id: string;
    kind: TimelineEntryKind;
    title: string | null;
    occurredAt: string;
    timeZone: string;
    endsAt: string | null;
    allDay: boolean;
    place: string | null;
    /** A vital's readings, a report's values; null while it's a draft. */
    details: TimelineEntryDetails | null;
    /** An event's cancel: when, by whom (the server's record) and why. */
    cancelledAt: string | null;
    cancelledBy: string | null;
    cancelReason: string | null;
    /** A cancelled event's new one, after a reschedule that kept it. */
    rescheduledTo: string | null;
    /** The member's AI assistant it was added through ("Claude"), or null. */
    via: string | null;
    /** The repeating series it's a visit of, or null. */
    seriesId: string | null;
    /** The local day the series made it for. */
    seriesDay: string | null;
    /** Changed on its own: later series edits leave it as it is. */
    seriesDetached: boolean;
    /** Who made it (null while it's a draft): who may tag it (`canTagRecord`). */
    createdBy: string | null;
  };
  /**
   * Whether its day was set by a person: it isn't the one the page opened a draft on, or, of an entry stored
   * before, the one it was added on.
   */
  daySet: boolean;
  /** Whether the entry is stored (false while it's a draft). */
  stored: boolean;
  /** Opened as `/entries/new` (stays true after the draft is saved). */
  isNew: boolean;
  /**
   * Whether you may change this entry (its title, time, place, text, or delete it): writers any,
   * an Easy helper one they made or their draft (`canChangeEntry`). Live: a role changed on
   * another device shows without a reload.
   */
  canWrite: boolean;
  /**
   * Whether you may change its title, time and place: `canWrite`, but not an Easy helper on a
   * series visit, whose change would take it off its series (a detached visit's fields are its own).
   */
  canEditFields: boolean;
  /**
   * Whether you may change its text and files (add, rename, remove; `canChangeEntryText`): `canWrite`,
   * but not once it's deleted or, for an event, rescheduled (its notes and files carried on in the new
   * one; these stay as they were).
   */
  canWriteText: boolean;
  /** You could change them when the page opened, or since, and can't now: the fields turned to text. */
  fieldsLost: boolean;
  /** Puts that notice away. */
  dismissFieldsLost: () => void;
  /** Whether you may set up around it (cancel, reschedule, a series, a repeat, providers, visit prep): writers only. */
  canSetUp: boolean;
  /** It was stored and is gone (deleted here or elsewhere). */
  deleted: boolean;
  /** For the editor: saves a draft on its first real change; resolves true once saved. Stable. */
  ensureSaved: (doc: Y.Doc) => Promise<boolean>;
  /** Saves a draft with this title, or renames the entry. */
  commitTitle: (title: string) => void;
  /** When it is (start, end, all day): a draft keeps it to be saved with; a stored entry is updated. */
  changeSchedule: (schedule: Schedule) => void;
  /**
   * An event's place (null clears it): a draft with a place is saved; a stored entry is updated.
   * Resolves to whether it was saved; while the scope question is open, and once that's called off
   * or answered This and later (the fields then follow the store), it doesn't.
   */
  commitPlace: (place: string | null) => Promise<boolean>;
  /**
   * A report's values, the whole list (none clears them): a draft is saved first. Resolves to
   * whether they were saved. `undo: false`: the caller records the save's Undo itself.
   */
  commitResults: (results: LabResult[], options?: { undo?: boolean; quiet?: boolean }) => Promise<boolean>;
  /**
   * A paper's summary (blank clears it): a draft is saved first. Resolves to whether it was saved.
   */
  commitSummary: (summary: string) => Promise<boolean>;
  /** Cancels a stored event, with an optional reason (it stays, marked Cancelled). */
  cancel: (reason: string) => void;
  /** Undoes a cancel. */
  uncancel: () => void;
  /**
   * Where the back link goes, worked out now: the Planner when it opened the
   * page (B-690; see lib/appointments/plannerReturn.ts), a provider's or a
   * todo's page when one did (B-936; lib/timeline/entryOrigin.ts), else the timeline.
   */
  back: { label: string; to: string; where: BackWhere };
  /** Leaves the page for `back`, decided at the moment it's called (a time edited here counts). */
  leave: () => void;
  /** Leaves once this page's own delete resolves true; a refused one (false, or thrown) stays. */
  leaveAfter: (removal: Promise<boolean>) => Promise<void>;
  /** Being deleted here: from `leaveAfter` until the page is left, or the delete is refused. */
  removing: boolean;
  /**
   * Saves a draft now (to link a provider to it); resolves true once it's stored, false where it was and has been
   * deleted since. The editor stays mounted.
   */
  ensureStored: () => Promise<boolean>;
  /** The last failed write's message, cleared by the next one that works. */
  saveError: string | null;
  /** A draft's providers, linked once it's saved (empty once it is, and while you can't link them). */
  pendingProviders: readonly string[];
  /**
   * The draft has providers and you can't link them (a writer made an Easy helper): it saves
   * without them. The role back before that, so are they.
   */
  providersLost: boolean;
  /** Puts that notice away. */
  dismissProvidersLost: () => void;
  /** Drops one of a draft's providers before it's saved. */
  dropProvider: (providerId: string) => void;
  /** Puts a dropped one back: with the draft, or linked when the draft was saved meanwhile. */
  restoreProvider: (providerId: string) => Promise<ActionResult>;
  /** A new entry's tags, held until it's saved; null on an entry that was stored when the page opened. */
  draftTags: DraftTags | null;
  /** A new entry's repeat, chosen but not saved yet (a draft saves it as a series); null for none. */
  repeat: { choice: RepeatChoice; rule: string } | null;
  /**
   * A repeat was picked and you can't set one up any more (a writer made an Easy helper): the
   * draft saves as a single event. The role back before that, so is the repeat.
   */
  repeatLost: boolean;
  /** Puts that notice away. */
  dismissRepeatLost: () => void;
  /**
   * Set how a new entry repeats (null: it doesn't). A draft keeps it and is
   * saved as a series; an entry already saved becomes the series' first visit now.
   */
  applyRepeat: (choice: RepeatChoice, rule: string | null) => void;
  /**
   * A title, time or place change to an upcoming series visit waits for
   * Only this visit or This and later visits (true while it's asked).
   */
  scopeAsked: boolean;
  /** Answers it; null (Cancel) drops the change and puts the fields back. */
  chooseScope: (scope: SeriesScope | null) => void;
  /** Bumped when a change is dropped, or the fields turn to text or back: the fields remount with the stored values. */
  editRevision: number;
  /** "Only this visit" chosen from the ⋯ menu: this page's edits stop asking. */
  onlyThisVisit: () => void;
};

/** How long typing pauses before an untitled note's title takes its text's start. */
export const TITLE_COPY_PAUSE_MS = 1_000;

/** The router's own state on the browser's history entry. */
type HistoryEntry = { idx?: number };
const historyEntry = () => window.history.state as HistoryEntry | null;

/**
 * A live entry's state and writes: the stored entry (live), or a draft that
 * nothing is written for until its first real change (see lib/live-notes/liveEntry.ts).
 * Then the entry and its document are saved together and the URL is
 * replaced with `/entries/:id`; the id never changes, so the page and its
 * editor stay mounted. Returns data and callbacks only.
 *
 * `text` is its document's text, live: while it changes, an untitled note's
 * title follows its first line (`copiedTitle`), written on a pause.
 */
export function useLiveEntry(data: EntryPageData, groupId: string, text = ""): LiveEntry {
  const group = useGroup();
  const { recipient } = group;
  const navigate = useNavigate();
  const location = useLocation();
  const t = useText(entryPage);

  // Opened from the Planner (B-690), or a provider's or todo's page or the Timeline (B-936): read
  // once, and carried over the first save's URL replace.
  const [returnTo] = useState(() => plannerReturnFrom(location.state));
  const [origin] = useState(() => (returnTo ? null : entryOriginFrom(groupId, location.state)));
  const [savedState] = useState(() =>
    returnTo ? plannerReturnState(returnTo) : origin ? entryOriginState(origin) : undefined,
  );

  // The draft's fields, read when it's saved.
  const [draft] = useState(data.entry);
  const [isNew] = useState(data.isNew);

  // The stored entry, live: other members' renames, and deletion.
  const rows = useLiveQuery<EntryRow>(entrySql, [draft.id, groupId], data.entryRows);
  const live = rows[0] ? toTimelineEntry(rows[0]) : null;
  const [seen, setSeen] = useState(!!live);
  if (live && !seen) setSeen(true);
  const deleted = seen && !live;
  const canWrite = live
    ? canChangeEntry({ role: group.role, userId: group.userId, entry: live })
    : group.canLog;
  const canSetUp = group.canWrite;
  // Every change here to a series visit detaches it, which the server takes only from writers.
  const canEditFields =
    canWrite && (!live?.seriesId || canLogEntry(group.role, live.kind, { seriesDetached: true }, live));

  // Saving: once, on the first real change (text or a title).
  const saved = useRef(!isNew && data.hasDocument);
  const titleRef = useRef(draft.title ?? "");
  // A draft's title as last committed: what its first save writes, so the field compares with that.
  const [draftTitle, setDraftTitle] = useState(draft.title);
  // A time (or place) picked on a draft is what it's saved with.
  const initialSchedule: Schedule = { occurredAt: draft.occurredAt, endsAt: null, allDay: draft.allDay };
  const [draftSchedule, setDraftSchedule] = useState(initialSchedule);
  const scheduleRef = useRef(initialSchedule);
  const [draftPlace, setDraftPlace] = useState<string | null>(draft.place);
  const placeRef = useRef<string | null>(draft.place);
  // The providers a draft is linked to once it's saved (`?provider=`, quick entry's); a writer can drop one first.
  const [withProviders, setWithProviders] = useState(data.withProviders);
  const providersRef = useRef(data.withProviders);
  const droppedRef = useRef<string[]>([]);
  // What was changed on this page while it's a draft and isn't in the row its first save writes (its
  // entry's too, if it turns out to be stored already).
  const typedRef = useRef<Parameters<typeof updateEntry>[2]>({});
  // Its tags go on with the first save.
  const { put: putTags, ...draftTags } = useDraftTags(draft.id, groupId);
  const saving = useRef<Promise<boolean> | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // A repeat picked on a draft: the draft is saved as a series, and becomes its first visit.
  const [repeat, setRepeat] = useState<LiveEntry["repeat"]>(null);
  const repeatRef = useRef<string | null>(null);
  // Kept while they can't set it up, for the role coming back before the save.
  const [couldSetUp, setCouldSetUp] = useState(canSetUp);
  const [repeatLost, setRepeatLost] = useState<"no" | "said" | "away">("no");
  // The draft's providers, the same; said at once on a draft opened by someone who can't link them.
  const [providersLost, setProvidersLost] = useState<"no" | "said" | "away">(
    !canSetUp && withProviders.length ? "said" : "no",
  );
  if (couldSetUp !== canSetUp) {
    setCouldSetUp(canSetUp);
    if (canSetUp) {
      setRepeatLost("no");
      setProvidersLost("no");
    } else {
      if (repeat) setRepeatLost("said");
      if (!live && withProviders.length) setProvidersLost("said");
    }
  }

  /** Make a series from this entry (its first visit keeps the entry's id), with the schedule, title and place given. */
  const startSeries = useCallback(
    async (rule: string, from: { schedule: Schedule; title: string | null; place: string | null }) => {
      if (draft.kind !== "event") return { ok: false as const, error: t("onlyEventsRepeat") };
      const timing = draftTiming(from.schedule, {
        entryTimeZone: draft.timeZone,
        recipientTimeZone: recipient?.timeZone ?? draft.timeZone,
      });
      return createSeries(
        getSync(),
        {
          groupId,
          kind: draft.kind,
          rule,
          ...timing,
          title: savedTitle(draft.kind, from.title ?? ""),
          place: draft.kind === "event" ? from.place : null,
          providerIds: providersRef.current,
        },
        { firstVisit: draft.id },
      );
    },
    [draft, groupId, recipient, t],
  );

  // The history entry this page is shown for; null once it's gone.
  const shown = useRef<string | null>(null);
  // Saved, its URL still to become the entry's own.
  const renaming = useRef(false);
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  // The place in the browser's history being renamed, and the one a step back stands on while a sheet
  // holds it: the router steps forward again, a moment later.
  const historyIdx = useRef<number>(undefined);
  const steppedTo = useRef<{ entry: HistoryEntry; href: string } | null>(null);
  /** Stops waiting for the browser to be on this page's place again, to rename it. */
  const forget = useRef<(() => void) | null>(null);

  /**
   * Replaces the draft's URL with the entry's own, if this page is the one
   * shown and no navigation is under way (loading, or held by a sheet, which
   * this one would cancel), by the router's own state: a render may be behind
   * it. Otherwise asked again when either changes: a navigation that completes
   * takes the page away, one called off leaves it to be renamed.
   */
  const rename = useCallback(() => {
    if (!renaming.current || !router) return;
    const { location: now, navigation, blockers } = router.state;
    if (shown.current !== now.key || navigation.state !== "idle") return;
    if ([...blockers.values()].some((b) => b.state !== "unblocked")) return;
    const to = appUrls.entry(groupId, draft.id);
    if (now.pathname === to) return void (renaming.current = false);
    historyIdx.current = historyEntry()?.idx;
    steppedTo.current = null;
    void navigate(to, { replace: true, state: samePageState(now.pathname, savedState) });
  }, [draft, groupId, navigate, router, savedState]);

  useEffect(() => {
    shown.current = location.key;
    rename();
    return () => void (shown.current = null);
  }, [location.key, rename]);
  useEffect(
    () =>
      // After the router's own turn: a navigation started inside it is undone by the rest of it.
      router?.subscribe(({ location: now, blockers }) => {
        if (!renaming.current) return;
        const entry = historyEntry();
        const { href } = window.location;
        if (now.pathname !== appUrls.entry(groupId, draft.id)) {
          const held = [...blockers.values()].some((b) => b.state === "blocked");
          if (held && entry && entry.idx !== historyIdx.current) steppedTo.current = { entry, href };
        } else if (steppedTo.current && entry && entry.idx === steppedTo.current.entry.idx) {
          // The replace landed on the page stepped back to: that page's entry is put back, and
          // this one's is renamed once the browser is on it again.
          window.history.replaceState(steppedTo.current.entry, "", steppedTo.current.href);
          steppedTo.current = null;
          const renamed = { ...entry, idx: historyIdx.current };
          forget.current?.();
          const onPop = () => {
            // Another step came first: that entry is another page's.
            if (historyEntry()?.idx !== renamed.idx) return;
            forget.current?.();
            window.history.replaceState(renamed, "", href);
          };
          window.addEventListener("popstate", onPop);
          forget.current = () => {
            window.removeEventListener("popstate", onPop);
            forget.current = null;
          };
        }
        setTimeout(rename);
      }),
    [draft, groupId, router, rename],
  );
  useEffect(() => () => forget.current?.(), []);

  /**
   * A draft's first save (B-693): its URL becomes the entry's own (replaced, so
   * Back goes to the timeline), and a toast says it's saved. A local write, so
   * the wording says nothing of syncing; the queue outlives the URL replace,
   * and the toast never takes focus from the field being typed in.
   */
  /** The caller's own toast says what was saved: the draft's first save says nothing. */
  const quiet = useRef(false);
  const savedDraft = useCallback(() => {
    feltSave("draft");
    // A save that says what it added itself (a scan's) says it once.
    if (!quiet.current) toast({ message: t(`saved.${wordsKind(draft.kind)}`) });
    // Left while it was being saved: the URL is another page's now.
    renaming.current = true;
    rename();
  }, [draft, rename, t]);

  /** Runs a write of the whole page: once done, only what's changed after it was built is left to write. */
  const writing = useCallback(async <R extends { ok: boolean }>(write: () => Promise<R>) => {
    const typed = typedRef.current;
    const dropped = droppedRef.current;
    typedRef.current = {};
    droppedRef.current = [];
    let ok = false;
    try {
      const res = await write();
      ok = res.ok;
      return res;
    } finally {
      if (!ok) {
        typedRef.current = { ...typed, ...typedRef.current };
        droppedRef.current = [...dropped, ...droppedRef.current];
      }
    }
  }, []);

  /** What was changed on this page goes to its stored entry, and then it's saved. Resolves to a refusal's message. */
  const catchUp = useCallback(async () => {
    const db = getSync();
    await putTags();
    let error: string | null = null;
    // Until nothing is left: more can be typed while this writes.
    for (;;) {
      if (Object.keys(typedRef.current).length) {
        const patch = typedRef.current;
        typedRef.current = {};
        const res = await updateEntry(db, draft.id, patch, { detach: true }).catch((cause: unknown) => {
          typedRef.current = { ...patch, ...typedRef.current };
          throw cause;
        });
        if (!res.ok) error = res.error;
        continue;
      }
      const dropped = droppedRef.current.pop();
      if (dropped) {
        await unlinkProvider(db, draft.id, dropped);
        continue;
      }
      const rule = repeatRef.current;
      if (!rule) break;
      repeatRef.current = null;
      setRepeat(null);
      const [row] = await readEntryRows(db, draft.id, groupId);
      const now = row && toTimelineEntry(row);
      // One series at most: the one it was saved with stays.
      if (!now || now.seriesId) continue;
      const schedule = { occurredAt: now.occurredAt, endsAt: now.endsAt ?? null, allDay: !!now.allDay };
      const made = await startSeries(rule, { schedule, title: now.title, place: now.place ?? null });
      if (made === forbidden) setRepeatLost((lost) => (lost === "no" ? "said" : lost));
      else if (!made.ok) error = made.error;
    }
    saved.current = true;
    return error;
  }, [draft, groupId, putTags, startSeries]);

  /** The draft's entry is stored already: what was changed on this page goes to it, and it takes its URL. */
  const adopt = useCallback(async () => {
    setSaveError(await catchUp());
    renaming.current = true;
    rename();
    return true;
  }, [catchUp, rename]);

  /** The first save's rows are written: a draft's later changes go to them (a stored entry's are written as made). */
  const written = useCallback(async () => {
    const error = isNew ? await catchUp() : null;
    if (error) setSaveError(error);
    saved.current = true;
    if (isNew) savedDraft();
    return true;
  }, [isNew, catchUp, savedDraft]);

  const firstSave = useCallback(async (): Promise<boolean> => {
    // Saved by an earlier showing of this page (quick entry's draft keeps its id).
    if (isNew && (await readEntryRows(getSync(), draft.id, groupId)).length) return adopt();
    if (!canHaveNoteDocument(draft.kind)) return false;
    const rule = repeatRef.current;
    if (rule) {
      const made = await writing(async () => {
        // At the office of who it's with, while no place is typed, as a single event is.
        const office = placeRef.current?.trim() ? null : await officeOf(groupId, providersRef.current);
        return startSeries(rule, {
          schedule: scheduleRef.current,
          title: titleRef.current,
          place: placeRef.current?.trim() ? placeRef.current : office,
        });
      });
      // Refused for the role: saved below as the single event an Easy helper may add (a viewer may not).
      const notTheirs = made === forbidden;
      if (!notTheirs) {
        if (!made.ok) {
          setSaveError(made.error);
          return false;
        }
        setSaveError(null);
        repeatRef.current = null;
        setRepeat(null);
        setRepeatLost("no");
        return written();
      }
    }
    const input: MaterializeInput = {
      id: draft.id,
      groupId,
      kind: draft.kind,
      title: isLiveEntryKind(draft.kind) ? savedTitle(draft.kind, titleRef.current) : draft.title,
      occurredAt: scheduleRef.current.occurredAt,
      timeZone: draft.timeZone,
      allDay: scheduleRef.current.allDay,
      endsAt: draft.kind === "event" ? scheduleRef.current.endsAt : null,
      place: draft.kind === "event" ? placeRef.current : null,
    };
    const res = await writing(() => materializeLiveEntry(getSync(), input));
    if (!res.ok) {
      setSaveError(res.error);
      return false;
    }
    setSaveError(null);
    if (rule && repeatRef.current) {
      // The event is single now, whatever the role is next; said even if the role's change isn't on screen yet.
      repeatRef.current = null;
      setRepeat(null);
      setRepeatLost((lost) => (lost === "no" ? "said" : lost));
    }
    // A new appointment from a provider's page (or quick entry) is with them, at their office while it has no place.
    for (const providerId of providersRef.current) {
      // The role first: a provider deleted meanwhile is nothing to tell someone who can't link one.
      const mayLink = await writesIn(getSync(), groupId);
      const linked = mayLink ? await linkProvider(getSync(), draft.id, providerId) : forbidden;
      if (linked === forbidden) {
        // The event has no providers now, whatever the role is next; said even if its change isn't on screen yet.
        providersRef.current = [];
        setWithProviders([]);
        setProvidersLost((lost) => (lost === "no" ? "said" : lost));
        break;
      }
      if (linked.ok) await fillPlaceFrom(groupId, draft.id, providerId);
      else setSaveError(linked.error);
    }
    return written();
  }, [draft, groupId, isNew, adopt, startSeries, writing, written]);

  const save = useCallback(async (): Promise<boolean> => {
    if (saved.current) return true;
    saving.current ??= oneSaveAtATime(getSync(), { groupId, id: draft.id }, firstSave).finally(() => {
      saving.current = null;
    });
    return saving.current;
  }, [draft, groupId, firstSave]);

  const ensureStored = useCallback(async (): Promise<boolean> => {
    // Read, not this page's own word: it may be gone, and this asked as the page is left.
    const stood = !isNew || saved.current;
    if (stood && !(await readEntryRows(getSync(), draft.id, groupId)).length) return false;
    return save();
  }, [isNew, draft, groupId, save]);

  // Back to a draft that keeps its id, left while it was being saved: it's the stored entry.
  const storedBefore = isNew && !!live;
  useEffect(() => {
    if (storedBefore && !saved.current && !saving.current) void save();
  }, [storedBefore, save]);

  // The editor asks on each local change until this says it's saved.
  const ensureSaved = useCallback(
    (doc: Y.Doc) => {
      if (saved.current) return Promise.resolve(true);
      // An existing entry only lacks its document: what it holds decides.
      const ready = shouldMaterialize({
        saved: false,
        hasContent: noteHasContent(doc),
        title: isNew ? titleRef.current : "",
      });
      return ready ? save() : Promise.resolve(false);
    },
    [save, isNew],
  );

  const kind = live?.kind ?? draft.kind;
  const reportWrite = (res: ActionResult) => setSaveError(res.ok ? null : res.error);

  // A stored series visit's own edits ask the scope (opened by "Only this visit": they don't).
  const onlyRef = useRef(openedForOnlyThisVisit(location.state));
  const [scopeAsk, setScopeAsk] = useState<{
    change: SeriesEditChange;
    only: () => void;
  } | null>(null);
  const [editRevision, setEditRevision] = useState(0);
  // The fields follow a role changed, or a series started, elsewhere: what was being typed
  // goes with them, and so does a question whose every answer would be refused.
  const [couldEditFields, setCouldEditFields] = useState(canEditFields);
  const [fieldsLost, setFieldsLost] = useState(false);
  if (!deleted && couldEditFields !== canEditFields) {
    setCouldEditFields(canEditFields);
    setFieldsLost(!canEditFields);
    setScopeAsk(null);
    // The place's row stays mounted: without this it would keep the text that wasn't saved.
    setEditRevision((r) => r + 1);
  }
  /** "Saved: <name>" with Undo for a field save, whose Undo writes the fields back through the same save. */
  const recordFieldEdit = async (was: TimelineEntry, patch: Parameters<typeof updateEntry>[2]) => {
    const db = getSync();
    const [row] = await readEntryRows(db, draft.id, groupId);
    const saved = (row && toTimelineEntry(row)) ?? was;
    recordEdit({
      groupId,
      name: saved.title || entryLabel(saved),
      key: `timeline_entry:${draft.id}`,
      // As stored: the fields a field save writes.
      before: {
        title: was.title,
        occurredAt: was.occurredAt,
        allDay: !!was.allDay,
        endsAt: was.endsAt ?? null,
        place: was.place ?? null,
        details: was.details,
      },
      after: patch,
      // Only this visit, as the save was: a visit stays detached.
      write: (prior) => updateEntry(getSync(), draft.id, prior, { detach: true }),
    });
  };
  /**
   * Write a stored entry's change: at once (detaching a series visit), or after the scope is chosen.
   * Written to this entry alone, it offers Undo (`recordEdit`), joined with its other field saves
   * while the toast is up; an entry made on this page offers none. A This and later change has its
   * own (`recordSeriesLater`).
   * Resolves to whether this entry's own write was saved (never, for any other answer to the scope).
   */
  const scoped = (
    change: SeriesEditChange,
    patch: Parameters<typeof updateEntry>[2],
    { undo = true }: { undo?: boolean } = {},
  ): Promise<boolean> => {
    const was = live;
    const only = async () => {
      const db = getSync();
      const res = await updateEntry(db, draft.id, patch, { detach: true });
      // A new entry made on this page says only "Event saved" (or "Note saved"): no edit Undo.
      // The write stands even if its Undo can't be read back (the database closed, as at sign-out).
      if (res.ok && was && !isNew && undo) await recordFieldEdit(was, patch).catch(() => undefined);
      return res;
    };
    const write = () =>
      only().then((res) => {
        reportWrite(res);
        return res.ok;
      });
    if (!live || onlyRef.current || !asksScopeOnEdit(live, new Date())) return write();
    return new Promise((resolve, reject) => {
      setScopeAsk({ change, only: () => void write().then(resolve, reject) });
    });
  };
  const chooseScope = (scope: SeriesScope | null) => {
    const pending = scopeAsk;
    setScopeAsk(null);
    if (!pending) return;
    if (!scope) return setEditRevision((r) => r + 1);
    if (scope === "only") {
      onlyRef.current = true;
      pending.only();
      return;
    }
    const db = getSync();
    void applySeriesEdit(db, { visitId: draft.id, scope: "later", change: pending.change }).then((res) => {
      setSaveError(res.ok ? null : res.error);
      if (!res.ok) return setEditRevision((r) => r + 1);
      feltSave("form");
      if (res.kept) recordSeriesLater(db, res.kept);
    });
  };

  // An untitled note's title follows its text (`copiedTitle`): `copied` is the title the text last gave
  // it, null once one is typed here. Only a stored note's text counts, once it has changed since the page
  // opened: from then on the title follows it whatever it becomes, the opening text again included. An
  // ordinary title write (last write wins), once typing pauses, or as the page is left.
  const copied = useRef<string | null>(titleFromText(text));
  const [openedText] = useState(text);
  const [textChanged, setTextChanged] = useState(false);
  if (!textChanged && text !== openedText) setTextChanged(true);
  const copyNow = useRef<(() => void) | null>(null);
  const liveTitle = live?.title ?? null;
  const copying =
    !!live && !deleted && canEditFields && live.kind === "note" && (textChanged || text !== openedText);
  useEffect(() => {
    copyNow.current = null;
    if (!copying) return;
    const next = copiedTitle({ kind: "note", title: liveTitle, copied: copied.current, text });
    if (next === null) {
      if (liveTitle?.trim() === titleFromText(text)) copied.current = liveTitle.trim();
      return;
    }
    const write = () => {
      // A title typed meanwhile is the note's own.
      if (copyNow.current !== write) return;
      copyNow.current = null;
      copied.current = next;
      void updateEntry(getSync(), draft.id, { title: savedTitle("note", next) }).catch(() => undefined);
    };
    copyNow.current = write;
    const timer = setTimeout(write, TITLE_COPY_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [copying, liveTitle, text, draft]);
  useEffect(() => () => copyNow.current?.(), []);

  const commitTitle = (next: string) => {
    // Typed: the note's own title, unless cleared (then the text names it again).
    copied.current = null;
    copyNow.current = null;
    titleRef.current = next;
    setDraftTitle(next);
    typedRef.current.title = isLiveEntryKind(kind) ? savedTitle(kind, next) : next;
    // A draft's title is saved with it. (An existing entry is renamed, even one still without its document.)
    if (isNew && !saved.current) {
      if (shouldMaterialize({ saved: false, hasContent: false, title: next })) void save();
      return;
    }
    if (!isLiveEntryKind(kind)) return;
    const title = savedTitle(kind, next);
    void scoped({ action: "edit", title }, { title });
  };

  const changeSchedule = (next: Schedule) => {
    scheduleRef.current = next;
    setDraftSchedule(next);
    const { occurredAt, allDay, endsAt } = next;
    const timing = { occurredAt, allDay, ...(kind === "event" && { endsAt }) };
    Object.assign(typedRef.current, timing);
    // Picking a time alone never saves a draft, unless it's an appointment
    // with a provider (from their page or quick entry): then it's ready to prepare.
    if (isNew && !saved.current) {
      if (providersRef.current.length) void save();
      return;
    }
    void scoped({ action: "edit", ...timing }, timing);
  };

  const commitPlace = async (next: string | null) => {
    placeRef.current = next;
    setDraftPlace(next);
    typedRef.current.place = next;
    // A typed place is a real change: a draft is saved with it.
    if (isNew && !saved.current) {
      return next ? save() : true;
    }
    return scoped({ action: "edit", place: next }, { place: next });
  };

  const commitResults = async (results: LabResult[], options?: { undo?: boolean; quiet?: boolean }) => {
    // A draft's first save has no values in it: they're written to its entry once it's stored.
    quiet.current = !!options?.quiet;
    const stored = !isNew || (await save());
    quiet.current = false;
    if (!stored) return false;
    const details = results.length ? { results } : null;
    return scoped({ action: "edit" }, { details }, options);
  };

  const commitSummary = async (summary: string) => {
    // As a report's values: a draft's first save has none, so it's written to the stored entry.
    const stored = !isNew || (await save());
    if (!stored) return false;
    const text = summary.trim();
    return scoped({ action: "edit" }, { details: text ? { summary: text } : null });
  };

  const cancel = (reason: string) => void cancelEvent(getSync(), draft.id, reason).then(reportWrite);
  const uncancel = () => void uncancelEvent(getSync(), draft.id).then(reportWrite);

  const applyRepeat = (choice: RepeatChoice, rule: string | null) => {
    // Saved already (a title or text came first): it becomes the series' first visit now.
    if (rule && live && !live.seriesId) {
      const schedule = { occurredAt: live.occurredAt, endsAt: live.endsAt ?? null, allDay: !!live.allDay };
      void startSeries(rule, { schedule, title: live.title, place: live.place ?? null }).then((made) => {
        if (made.ok) feltSave("form");
        setSaveError(made.ok ? null : made.error);
      });
      return;
    }
    repeatRef.current = rule;
    setRepeat(rule ? { choice, rule } : null);
  };

  const dropProvider = (providerId: string) => {
    providersRef.current = providersRef.current.filter((id) => id !== providerId);
    setWithProviders(providersRef.current);
    droppedRef.current.push(providerId);
  };

  const restoreProvider = async (providerId: string): Promise<ActionResult> => {
    const undrop = () => {
      droppedRef.current = droppedRef.current.filter((id) => id !== providerId);
    };
    undrop();
    if (!providersRef.current.includes(providerId)) {
      providersRef.current = [...providersRef.current, providerId];
      setWithProviders(providersRef.current);
    }
    // A save under way may have passed it by, or unlink it, or refused, put back what it was to drop.
    while (saving.current) await saving.current.catch(() => false);
    // Dropped again meanwhile.
    if (!providersRef.current.includes(providerId)) return { ok: true };
    undrop();
    const isStored = saved.current || (await readEntryRows(getSync(), draft.id, groupId)).length > 0;
    return isStored ? linkProvider(getSync(), draft.id, providerId) : { ok: true };
  };

  const entry: LiveEntry["entry"] = {
    id: draft.id,
    kind,
    title: live ? live.title : draftTitle,
    timeZone: live?.timeZone ?? draft.timeZone,
    occurredAt: live?.occurredAt ?? draftSchedule.occurredAt,
    endsAt: live ? (live.endsAt ?? null) : draftSchedule.endsAt,
    allDay: live ? !!live.allDay : draftSchedule.allDay,
    place: live ? (live.place ?? null) : draftPlace,
    details: live?.details ?? null,
    cancelledAt: live?.cancelledAt ?? null,
    cancelledBy: live?.cancelledBy ?? null,
    cancelReason: live?.cancelReason ?? null,
    rescheduledTo: live?.rescheduledTo ?? null,
    via: live?.via ?? null,
    seriesId: live?.seriesId ?? null,
    seriesDay: live?.seriesDay ?? null,
    seriesDetached: !!live?.seriesDetached,
    createdBy: live?.createdBy ?? null,
  };

  /**
   * The back link's target: a new event saved from the Planner by its time now, else where it was opened from.
   * `gone`: it's deleted, so there is no day of its own to open the timeline at.
   */
  const backTo = (stored: boolean, now: Date, gone: boolean) => {
    if (returnTo) {
      const viewerZone = localTimeZone();
      const { to, where, jump } = plannerReturnTo(returnTo, {
        groupId,
        entry,
        stored,
        gone,
        viewerZone,
        now,
      });
      return { label: t(`back.${where}`), to, where, jump };
    }
    return origin
      ? { label: origin.label, to: origin.from, where: origin.where, jump: false }
      : { label: t("back.timeline"), to: appUrls.timeline(groupId), where: "timeline" as const, jump: false };
  };
  const leavePage = (gone: boolean) => {
    const { to, jump } = backTo(seen || saved.current || !isNew, new Date(), gone);
    // Right after its opener in history: a step back, so the tab's scroll comes back.
    const idx: unknown = (window.history.state as { idx?: unknown } | null)?.idx;
    const opener = returnTo ?? origin;
    if (opener && backIsHistoryStep(opener, to, idx)) void navigate(-1);
    // The timeline scrolls to a jumped-to day itself.
    else void navigate(to, jump ? { state: JUMP_LINK_STATE, preventScrollReset: true } : undefined);
  };
  const leave = () => leavePage(deleted);

  const [removing, setRemoving] = useState(false);
  const leaveAfter = async (removal: Promise<boolean>) => {
    setRemoving(true);
    const gone = await removal.catch((error: unknown) => {
      setRemoving(false);
      throw error;
    });
    // Still set while the page leaves: a step back in history starts a moment later.
    if (gone) leavePage(true);
    else setRemoving(false);
  };

  // What gave the entry the day it has unasked: the draft's opening, or the moment it was added.
  const openedOn = (!isNew && live?.createdAt) || draft.occurredAt;

  return {
    entry,
    daySet: dayKeyIn(entry.occurredAt, entry.timeZone) !== dayKeyIn(openedOn, entry.timeZone),
    stored: !!live,
    isNew,
    canWrite,
    canEditFields,
    canWriteText: canChangeEntryText({ mayChange: canWrite, deleted, entry }),
    fieldsLost: fieldsLost && !deleted,
    dismissFieldsLost: () => setFieldsLost(false),
    canSetUp,
    deleted,
    ensureSaved,
    commitTitle,
    changeSchedule,
    commitPlace,
    commitResults,
    commitSummary,
    cancel,
    uncancel,
    back: backTo(!!live || !isNew, new Date(), deleted),
    leave,
    leaveAfter,
    removing,
    ensureStored,
    saveError,
    pendingProviders: live || !canSetUp ? [] : withProviders,
    providersLost: providersLost === "said" && canWrite && !canSetUp && !deleted,
    dismissProvidersLost: () => setProvidersLost("away"),
    dropProvider,
    restoreProvider,
    draftTags: isNew ? draftTags : null,
    repeat,
    repeatLost: repeatLost === "said" && canWrite && !canSetUp && !deleted,
    dismissRepeatLost: () => setRepeatLost("away"),
    applyRepeat,
    scopeAsked: !!scopeAsk,
    chooseScope,
    editRevision,
    onlyThisVisit: () => {
      onlyRef.current = true;
    },
  };
}
