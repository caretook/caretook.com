import type {
  BatchDose,
  QuickEntryContext,
  QuickEntryReading,
  UnitChoices,
  DuePass,
} from "@caretook/data/schema";
import type { ReadingHalf } from "@caretook/data/domain";
import type { QuickEntryCard, SymptomChoice } from "./quickEntryCards";
import type { RefObject } from "react";
import type { Location, NavigateOptions } from "react-router";
import type { QuickEntryReads } from "./useQuickEntryReads";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { parseQuickEntry, symptomKey } from "@caretook/data/schema";
import { jot } from "@caretook/data/i18n";
import { offerUndoToast, usePassLog } from "~/components/medications";
import { toast } from "~/components/ui";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { appUrls } from "~/lib/app-shell/appUrls";
import { localTimeZone } from "~/lib/core/format";
import { useGroup } from "~/lib/app-shell/group";
import { keepsScroll } from "~/lib/app-shell/keepsScroll";
import { offerUndo } from "~/lib/medications/passUndo";
import { beginLanding, releaseLanding } from "~/lib/assistant/quickEntryLanding";
import { draftState, eventDraftFor, eventDraftFrom } from "~/lib/assistant/quickEntryDraft";
import { recentLineFor, recordLine } from "~/lib/assistant/recentLines";
import { getSync } from "~/lib/sync";
import { inNewTab, runCommand } from "~/lib/assistant/runCommand";
import { runActions } from "~/lib/assistant/quickEntry.sync";
import { jotMode } from "~/lib/assistant/jotMode";
import { plainParts } from "~/lib/assistant/plainNote";
import {
  buildCards,
  canSaveCards,
  carryCardState,
  cardActions,
  cardsAnnouncement,
  draftCardOf,
  draftSummary,
  editTarget,
  isDraftReading,
  markDraft,
  newItemLine,
  newItemPreview,
  newItemTarget,
  openAfterSave,
  opensEntryPage,
  partsForRole,
  passOpenAt,
  partKey,
  placesOf,
  pruneCardState,
  savedText,
  staysPut,
  withDoseWarnings,
  withPassNotices,
  withPassPlans,
  withSymptomGates,
} from "./quickEntryCards";
import { commandTarget } from "./quickEntryText";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { pageContextFor, readCommand, readingHalves } from "@caretook/data/domain";
import { actionPreview } from "@caretook/data/schema";
import { track } from "~/lib/usage-analytics/usage";
import { jotAbandoned, jotSaved } from "./jotUsage";

/** Where quick entry's Undo is shown (`PassUndoStatus`'s `place`): in the box, under what was saved. */
export const QUICK_ENTRY_UNDO = "quickEntry";

/**
 * A line begun before the box was there, when it went from empty to typed (null: nothing typed), and whether a
 * close has counted it as abandoned with nothing typed since.
 */
export type QuickEntryStart = { text: string; startedAt: number | null; counted: boolean };

/** How long the cards wait after typing stops before they're announced. */
const ANNOUNCE_DELAY_MS = 800;

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Quick entry's state: the line, its cards (one per part, with the reading
 * chosen for each and the ones removed), Save (every card in one local
 * transaction, then Undo for about 20 s, which removes the whole line: in
 * the box, or as a toast when there's an `onSaved` to close it) and
 * Edit (the usual sheet, filled in), and the due passes offered as one tap
 * (`givePass`: Given all, with the same Undo). The line is read against the
 * group's medications, passes and providers on this device (`reads`), in the user's
 * `units` and the recipient's time zone, so it all works offline.
 */
export function useQuickEntry({
  groupId,
  units,
  reads,
  field,
  stay = false,
  start,
  onSaved,
}: {
  groupId: string;
  units: UnitChoices;
  /** What the line is read against, from the device (`useQuickEntryReads`). */
  reads: QuickEntryReads;
  /** The box's field: what a save that opens nothing gives focus back to. */
  field: RefObject<HTMLTextAreaElement | null>;
  /** Jot is used for more than this line (things wait under its box): Save opens no entry's page over them. */
  stay?: boolean;
  /** What was typed before the box was there (`QuickEntrySheet`): its first line. */
  start?: QuickEntryStart;
  /** Called once Save has written the line, or found it all already logged (not on a refusal or a lone draft); Undo is then a toast. */
  onSaved?: () => void;
}) {
  const group = useGroup();
  const navigate = useNavigate();
  const { pathname, search, state: pageState } = useLocation() as Location<unknown>;
  const { medications, providers, members, passes, dueNow, dueAt, symptoms, hasOwnNote } = reads;
  const passLog = usePassLog(groupId);
  const t = useText(jot);
  const words = useWords();
  // In a language the parser doesn't read, the line is saved as one note, as typed (`jotMode`).
  const plain = jotMode(useLanguage()) === "plain";
  const [text, setTextState] = useState(start?.text ?? "");
  const [chosen, setChosen] = useState<ReadonlyMap<string, number>>(new Map());
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<ReadonlyMap<string, string>>(new Map());
  const [symptomChoices, setSymptomChoices] = useState<ReadonlyMap<string, SymptomChoice>>(new Map());
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  // The line's usage: when it last went from empty to typed (null while empty), whether its leaving is already
  // counted, and whether it was handed on (an editor opened) rather than left. One object for the box's life, so
  // its unmount reads the last.
  const typing = useRef<{ startedAt: number | null; counted: boolean; handedOn: boolean; plain: boolean }>({
    startedAt: start?.startedAt ?? null,
    counted: start?.counted ?? false,
    handedOn: false,
    plain: start ? plain : false,
  });

  const timeZone = group.recipient?.timeZone ?? deviceZone();
  // The provider's or medication's page the box is on (none on the timeline): what a line naming none is about.
  const params = useParams();
  const page = useMemo(() => pageContextFor(params), [params]);
  // The reading and what it was read against, kept together for whoever asks more of the same line.
  const { parts, context, read } = useMemo(() => {
    const now = new Date();
    if (plain)
      return { parts: partsForRole(plainParts(text, now), group.canWrite), context: null, read: null };
    // A typed time's med time counts what Save writes then, so its card refuses what Save would.
    const openAt = (passId: string, at: Date) => {
      const pass = passes.find((p) => p.id === passId);
      return pass && dueAt ? passOpenAt(pass, at, dueAt, now) : undefined;
    };
    const context: QuickEntryContext = {
      now,
      timeZone,
      units,
      medications,
      providers,
      passes,
      openAt,
      members,
      symptoms,
      page,
    };
    const read = (line: string) => partsForRole(parseQuickEntry(line, context).parts, group.canWrite);
    return { parts: read(text), context, read };
  }, [
    plain,
    text,
    timeZone,
    units,
    medications,
    providers,
    passes,
    dueAt,
    members,
    symptoms,
    page,
    group.canWrite,
  ]);

  // A whole line opening a page or a day is a command: it has no save cards, so nothing can reach the runner.
  const command = plain ? null : readCommand(text, { now: new Date(), timeZone: localTimeZone() });
  const isCommand = command !== null;

  // Forget a card's state as soon as its part of the line is gone (adjusted while rendering, so no stale frame).
  const kept = pruneCardState(parts, { chosen, removed, errors, symptoms: symptomChoices });
  if (kept.chosen !== chosen) setChosen(kept.chosen);
  if (kept.removed !== removed) setRemoved(kept.removed);
  if (kept.errors !== errors) setErrors(kept.errors);
  if (kept.symptoms !== symptomChoices) setSymptomChoices(kept.symptoms!);

  const preview = useMemo(() => {
    const context = {
      units,
      now: new Date(),
      medications: new Map(medications.map((m) => [m.id, m])),
      providers: new Map(providers.map((p) => [p.id, p])),
      passes: new Map(passes.map((p) => [p.id, p])),
      members: new Map(members.map((m) => [m.id, { name: m.id === group.userId ? t("card.you") : m.name }])),
      recipientTimeZone: timeZone,
    };
    const practiceName = (id: string) => context.providers.get(id)?.name;
    // `planned`: the doses the line plans before a med time's card (`withPassPlans`).
    return (reading: QuickEntryReading, planned?: readonly BatchDose[]) => {
      if (reading.newItem) return newItemPreview(reading.newItem, practiceName, words);
      const action = reading.actions[0]!;
      const pass = action.type === "givePass" ? context.passes.get(action.passId) : undefined;
      if (action.type !== "givePass" || !pass) return actionPreview(action, context, words);
      // A med time counts the doses Save writes at the line's moment, a typed time's round.
      const open = passOpenAt(pass, new Date(action.occurredAt), dueAt, context.now, planned);
      return actionPreview(action, { ...context, passes: new Map([[pass.id, { ...pass, open }]]) }, words);
    };
  }, [units, medications, providers, passes, members, group.userId, timeZone, dueAt, t, words]);
  const titleOf = useCallback((r: QuickEntryReading) => preview(r).title, [preview]);

  // A reader (a viewer, an Easy viewer) gets the box for what writes nothing: their line shows no cards.
  const reader = !group.canLog;
  const cards = useMemo(
    () =>
      isCommand || reader
        ? []
        : withPassPlans(
            withDoseWarnings(
              withPassNotices(
                markDraft(
                  withSymptomGates(
                    buildCards(parts, { chosen, removed }, titleOf, words),
                    symptoms,
                    symptomChoices,
                  ),
                  { words },
                ),
                dueAt,
                new Date(),
                words,
              ),
              dueAt,
              new Date(),
              words,
            ),
            dueAt,
            words,
          ),
    [isCommand, reader, parts, chosen, removed, titleOf, symptoms, symptomChoices, dueAt, words],
  );

  // A half the line's reading leaves out is asked about while its card is here as Jot read it: Save waits, so the
  // number is never saved without it unasked. A card taken away, or kept as a note with all its words, asks nothing.
  const lost = useMemo(() => (read ? readingHalves(text, read) : []), [text, read]);
  const places = useMemo(() => (lost.length ? placesOf(text, parts) : []), [lost, text, parts]);
  const halves = lost.filter((half) => {
    const own = places.findIndex((place) => place && place.start <= half.start && half.start < place.end);
    return cards.some(
      (card) =>
        (own < 0 ? card.text.includes(half.number) : card.key === partKey(own, parts[own]!)) &&
        (!chosen.has(card.key) || card.reading.actions.some((action) => action.type === "logVital")),
    );
  });
  const canSave = canSaveCards(cards) && !busy && !halves.length;

  /** Why a reader's line has no Save. */
  const refusal = reader && !isCommand && parts.length > 0 ? t("reader.refusal") : "";

  // Announce the cards once typing settles, not on every keystroke.
  // The plain box shows no cards, so it has none to announce.
  const spoken = plain
    ? refusal
    : command
      ? [
          t("command.goToTarget", { target: commandTarget(command, words) }),
          ...(inNewTab(command) ? [t("command.inNewTab")] : []),
          ...(command.kind === "day" && command.ahead ? [t("command.ahead")] : []),
        ].join(". ")
      : refusal ||
        [
          cardsAnnouncement(cards, (r, card) => preview(r, card.planned).title, words),
          ...halves.map((half) => t("heard.isThat", { name: half.half })),
        ]
          .filter(Boolean)
          .join(" ");
  useEffect(() => {
    const timer = setTimeout(() => setAnnouncement(spoken), ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [spoken]);

  const setText = useCallback(
    (value: string) => {
      const line = typing.current;
      if (!value.trim()) {
        line.startedAt = null;
      } else line.startedAt ??= Date.now();
      line.counted = false;
      line.handedOn = false;
      line.plain = plain;
      setTextState(value);
      setErrors(new Map());
      setStatus("");
    },
    [plain],
  );

  // Closed with a line typed and neither saved, run nor handed to an editor: abandoned, once. The sheet's box
  // unmounts as it closes; the timeline's as its page is left.
  useEffect(() => {
    const line = typing.current;
    return () => {
      if (line.startedAt === null || line.counted || line.handedOn) return;
      track("jot.abandoned", jotAbandoned({ ...line, startedAt: line.startedAt, now: Date.now() }), groupId);
      line.counted = true;
    };
  }, [groupId]);

  /** A due pass in one tap: Given all now, with Undo in the box. */
  const givePass = (pass: DuePass) => {
    setStatus("");
    void passLog.givenAll(pass, { place: QUICK_ENTRY_UNDO });
  };

  /** A half's answer takes its place in the line; every other card stays as the person left it. */
  const answerHalf = (half: ReadingHalf, said: string) => {
    const next = text.slice(0, half.start) + said + text.slice(half.end);
    const state = carryCardState(
      { chosen, removed, errors, symptoms: symptomChoices },
      { text, parts },
      { text: next, parts: read ? read(next) : [] },
      { ...half, said },
    );
    setText(next);
    setChosen(state.chosen);
    setRemoved(state.removed);
    setSymptomChoices(state.symptoms!);
  };

  const reset = () => {
    typing.current.startedAt = null;
    setTextState("");
    setChosen(new Map());
    setRemoved(new Set());
    setErrors(new Map());
    setSymptomChoices(new Map());
  };

  const choose = (card: QuickEntryCard, index: number) => {
    setChosen((m) => new Map(m).set(card.key, index));
    setErrors((m) => {
      const next = new Map(m);
      next.delete(card.key);
      return next;
    });
  };

  /** A symptom card's answer: the catalog's name to use, or null to add the name as typed. */
  const chooseSymptom = (card: QuickEntryCard, use: string | null) => {
    if (!card.symptomDefault) return;
    const answer = { key: symptomKey(card.symptomDefault.typed), use };
    setSymptomChoices((m) => new Map(m).set(card.key, answer));
  };

  const remove = (card: QuickEntryCard) => setRemoved((s) => new Set(s).add(card.key));

  /** Write these cards together: what they wrote (and how many are todos), or null when refused. */
  const write = async (which: readonly QuickEntryCard[]) => {
    const planned = cardActions(which);
    const result = await runActions(
      getSync(),
      groupId,
      planned.map((p) => p.action),
      { typedTimes: new Set(planned.flatMap((p, i) => (p.typedTime ? [i] : []))) },
    );
    if (result.ok) {
      const todos = planned.reduce(
        (n, p, i) => n + (p.action.type === "addTodo" ? (result.byAction[i]?.length ?? 0) : 0),
        0,
      );
      const typed = planned.map((p, i) => ({ type: p.action.type, ids: result.byAction[i] ?? [] }));
      return { ids: result.ids, todos, typed };
    }
    const key = result.index !== null ? planned[result.index]?.key : undefined;
    const message = result.issues[0]?.message ?? result.error;
    if (key) setErrors(new Map([[key, message]]));
    else setStatus(result.error);
    return null;
  };

  /** What a card that opens as the draft says: "Opens to finish · Dr. Elena Alvarez · Wed, Nov 25". */
  const draftLine = (card: QuickEntryCard) => {
    if (card.opensDraft && card.reading.newItem) return newItemLine(card.reading.newItem, words);
    const action = card.reading.actions[0];
    if (!card.opensDraft || action?.type !== "addEvent") return null;
    const names = action.providerIds.flatMap((id) => providers.find((p) => p.id === id)?.name ?? []);
    return draftSummary(names, preview(card.reading).when, words);
  };

  /**
   * Open an entry's page, the sheet (if the box is in it) closed first: open
   * over the page, it would pull focus back from the page's field.
   */
  const openPage = (to: string, options?: NavigateOptions) => {
    closeQuickEntry();
    return navigate(to, options);
  };

  /**
   * Open a provider event on the new-event page, or a new medication or
   * provider on its Add sheet, filled in: nothing is written until it saves there.
   */
  const openDraft = async (card: QuickEntryCard) => {
    if (card.reading.newItem) {
      const target = newItemTarget(card.reading.newItem, groupId);
      await navigate(target.to, { state: target.state });
      return;
    }
    const action = card.reading.actions[0];
    if (action?.type !== "addEvent") return;
    const to = appUrls.newEntry(groupId, "event");
    const state = draftState(eventDraftFor(action));
    // On the new-event page with no draft of theirs, this one takes its place (and its way back): Back would
    // only open it empty. A draft there of their own stays a Back away.
    const replace = `${pathname}${search}` === to && !eventDraftFrom(pageState);
    await openPage(
      to,
      replace ? { replace, state: { ...(pageState as object | null), ...state } } : { state },
    );
  };

  /**
   * Run the line's command (read again, in case midnight passed): open its
   * page or the timeline on its day, here or in a new tab, then close the
   * sheet. Saves and records nothing.
   */
  const go = async () => {
    const target = readCommand(text, { now: new Date(), timeZone: localTimeZone() });
    if (!target || (target.kind === "day" && target.ahead)) return;
    track("jot.command", { command: target.kind }, groupId);
    reset();
    setStatus("");
    await runCommand(target, { groupId, pathname, search, navigate });
    closeQuickEntry();
  };

  const save = async () => {
    if (isCommand) return go();
    if (!canSave) return;
    // Your first note in the group stays here, as a dose does. Read once: the write makes it no longer the first.
    const stays = stay || staysPut(cards, hasOwnNote);
    // In the tap, before the first await: a phone's keyboard stays up only then.
    const landing = !stays && opensEntryPage(cards);
    if (landing) beginLanding(field.current);
    let opens = false;
    setBusy(true);
    try {
      // The first provider event opens as a draft; everything else is written first, as one batch.
      const { draft, rest } = draftCardOf(cards);
      const startedAt = typing.current.startedAt;
      // A line being saved is handed on, not left: a close during the write is no abandon. A refusal
      // leaves it typed, so the next close may abandon it; so does a write that throws.
      const handedOn = typing.current.handedOn;
      typing.current.handedOn = true;
      let saved: Awaited<ReturnType<typeof write>> = null;
      try {
        saved = rest.length ? await write(rest) : { ids: [], todos: 0, typed: [] };
      } finally {
        if (!saved) typing.current.handedOn = handedOn;
      }
      if (saved) {
        // A lone draft wrote nothing: it is saved, if at all, on its own page.
        if (rest.length) {
          const now = Date.now();
          track(
            "jot.saved",
            jotSaved({ plain, cards: rest, chosen, startedAt: startedAt ?? now, now }),
            groupId,
          );
        }
        recordLine(
          group.userId,
          groupId,
          recentLineFor(
            text,
            cards.map((c) => ({ text: c.text, readings: [c.reading] })),
          ),
        );
        const open = draft || stays ? null : openAfterSave(saved.typed);
        opens = !!draft || !!open;
        reset();
        // "Saved 3 entries · Undo": Undo removes the whole line (its todos too). A lone draft wrote nothing.
        if (saved.ids.length) {
          const label = savedText(saved.ids.length, saved.todos, words);
          if (onSaved) {
            offerUndoToast(groupId, label, [], saved.ids);
            onSaved();
          } else offerUndo({ groupId, label, doseIds: [], entryIds: saved.ids, place: QUICK_ENTRY_UNDO });
        } else if (saved.typed.some((a) => a.ids.length)) {
          // Every action was already there (a dose repeated on its slot): nothing to undo, but say so.
          const already = t("alreadyLogged");
          if (onSaved) {
            toast({ message: already });
            onSaved();
          } else setStatus(already);
        }
        // The draft opens on the new-event page; else a lone note (not your first) or event opens on its page (a push: Back returns here).
        if (draft) await openDraft(draft);
        else if (open) await openPage(appUrls.entry(groupId, open));
      }
    } finally {
      if (landing && !opens) releaseLanding(field.current);
      setBusy(false);
    }
  };

  /**
   * The card is going to its editor: the line is handed on there, not left, when it was the line's last
   * card. Another card still typed stays left, so a close may abandon it. Returns what it was before.
   */
  const handOn = (card: QuickEntryCard) => {
    const before = typing.current.handedOn;
    if (cards.every((c) => c.key === card.key)) typing.current.handedOn = true;
    return before;
  };

  /** The card's editor is opening. */
  const editOpened = (card: QuickEntryCard) => {
    handOn(card);
    track("jot.editOpened", { kind: card.reading.kind }, groupId);
  };

  const edit = async (card: QuickEntryCard) => {
    // A provider event is finished on the new-event page, a new medication or provider on its Add sheet: Edit opens it there, writing nothing.
    if (isDraftReading(card.reading) || card.reading.newItem) {
      if (card.blocking.length) return;
      editOpened(card);
      if (opensEntryPage([{ ...card, opensDraft: true }])) beginLanding(field.current);
      remove(card);
      await openDraft(card);
      return;
    }
    const target = editTarget(card.reading.actions[0]!, groupId, search, card.reading.asksAmount);
    if (target === "saveAndOpen") {
      // A note or event is written on its page: save this card and open it there.
      if (card.blocking.length) return;
      beginLanding(field.current);
      // Handed on before the write, as Save's line is: a close during it is no abandon. A refusal undoes it.
      const handedOn = handOn(card);
      let id: string | undefined;
      try {
        id = (await write([card]))?.ids[0];
      } finally {
        if (!id) {
          releaseLanding(field.current);
          typing.current.handedOn = handedOn;
        }
      }
      if (!id) return;
      editOpened(card);
      remove(card);
      await openPage(appUrls.entry(groupId, id));
      return;
    }
    editOpened(card);
    remove(card);
    await navigate(target.to, { state: target.state, preventScrollReset: keepsScroll(pathname, target.to) });
  };

  return {
    plain,
    text,
    setText,
    parts,
    context,
    /** The reading of one line by itself, as the box's own text is read. */
    read,
    cards,
    command,
    preview,
    draftLine,
    errors,
    status,
    refusal,
    busy,
    announcement,
    canSave,
    /** The halves asked about, each answered by what takes its place in the line. */
    halves,
    answerHalf,
    choose,
    chooseSymptom,
    remove,
    save,
    edit,
    clear: reset,
    medications,
    providers,
    passes,
    dueNow: reader ? [] : dueNow,
    givePass,
    passError: passLog.error,
    passBusy: passLog.busy,
  };
}
