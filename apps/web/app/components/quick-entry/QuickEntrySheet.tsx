import type { RefObject } from "react";
import type { OpeningCaret } from "./QuickEntryOpening";
import type { QuickEntryReads } from "./useQuickEntryReads";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigationType } from "react-router";
import { Sheet } from "~/components/ui";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { useCachedSettings } from "~/lib/app-shell/me";
import { jotMode } from "~/lib/assistant/jotMode";
import { useLanguage } from "~/lib/i18n/useText";
import {
  closeQuickEntry,
  holdQuickEntryField,
  afterSheetPaints,
  openQuickEntry,
  quickEntryResumed,
  useQuickEntryOffered,
  useQuickEntryOpen,
} from "~/lib/assistant/quickEntryOpen";
import { displaysKey, useDisplaysWaiting } from "~/lib/scan/displaysWaiting";
import { endScan, startScan, useWaitingScans } from "~/lib/scan/waitingScans";
import { track } from "~/lib/usage-analytics/usage";
import { jotAbandoned } from "./jotUsage";
import { QuickEntryTitleButton } from "./QuickEntryHelpRow";
import { QuickEntryOpening } from "./QuickEntryOpening";
import { JOT } from "./quickEntryCopy";
import { useOpeningLine } from "./openingLine";
import { focusWhenThere, useQuickEntryShortcut } from "./useQuickEntryShortcut";
import { isSamePage } from "@caretook/ui";
import { useQuickEntryAsk } from "./useQuickEntryAsk";
import { useQuickEntryPart } from "./useQuickEntryPart";
import { useQuickEntryWarm } from "./useQuickEntryWarm";
import { useOpeningTapGuard } from "./useOpeningTapGuard";

// Quick entry from any group page: the shared box in a kit `Sheet`, mounted
// once in the group layout (it needs the group) and opened from anywhere by
// `openQuickEntry` (the frame's header button, and the shortcut). The open
// state lives in `lib/assistant/quickEntryOpen`, so the /app shell can open
// it without loading the box (B-1071). So does whether the frame offers it
// (`useOfferQuickEntry`): the shortcut works only where the button shows.

/**
 * The quick entry sheet: the same `QuickEntryBox` as the timeline's. Save
 * closes it, with Undo for the line as a toast (a due pass's one tap doesn't:
 * its Undo is the box's); Escape, Close or a tap outside close it too, and so
 * does going to another page (the box's Edit, a draft), but not the page under
 * it being renamed (`isSamePage`: a new entry's first save).
 * Readers get it too: their lines show no Save (the box's role rule).
 * `/` and Cmd/Ctrl+K open it (`useQuickEntryShortcut`); from any opener it
 * opens with the box focused, in the opener's own handler (`openQuickEntry`),
 * so a phone's keyboard comes up with it (in the iPhone app, once the sheet shows). A centred card sized to the box
 * (`placement="center"`), above the on-screen keyboard; once anything is pasted, picked or scanned it is full,
 * with X, Escape and Done the only ways out. The title and
 * the ? beside it are one button, for the tips. For a moment after it opens,
 * a tap outside it is ignored (`useOpeningTapGuard`), so a double tap on Jot
 * doesn't close it.
 *
 * It opens on the tap: the window and its field are in the tap's own render,
 * with the box's device reads already in hand. The sheet holds them
 * (`useQuickEntryReads`) from the page's first idle moment or an opener's
 * press (`useQuickEntryWarm`), so the tap neither waits for them nor
 * renders the box twice. Opening them on the tap had PowerSync look up each
 * query's tables, then run them, one at a time: the names, passes and
 * suggestions came in most of a second after the window.
 *
 * The box itself, with the parser and the scanner's code, is a chunk of its
 * own asked for at that same moment (`useQuickEntryPart`), so a group page
 * doesn't wait for it. A tap before it is here opens the window on a plain
 * field (`QuickEntryOpening`), whose line and cursor the box takes over.
 */
export function QuickEntrySheet() {
  const shown = useQuickEntryOpen();
  const keys = useQuickEntryOffered();
  const field = useRef<HTMLTextAreaElement>(null);
  const warm = useQuickEntryWarm(shown);
  const location = useLocation();
  const action = useNavigationType();
  const opened = useRef(location.pathname);
  useEffect(() => {
    if (location.pathname !== opened.current && !isSamePage(opened.current, location, action))
      closeQuickEntry();
    opened.current = location.pathname;
  }, [location, action]);
  // Every opener focuses the box in its own handler (`openQuickEntry`); this
  // catches focus a layer moved after it (React Aria's dialog, on a
  // screen reader's press).
  useEffect(() => holdQuickEntryField(() => field.current), []);
  useEffect(() => {
    // Back from a label's full form, what waits is looked at first: no keyboard over it.
    if (shown && !quickEntryResumed()) afterSheetPaints(() => focusWhenThere(field));
  }, [shown]);
  useQuickEntryShortcut({ on: keys, open: openQuickEntry, field });
  // A quick double tap on Jot leaves it open: its second tap lands on the backdrop (B-1506).
  useOpeningTapGuard(shown, field);
  // Leaving the group (another group remounts the layout) closes it.
  useEffect(() => closeQuickEntry, []);
  return warm ? <ReadySheet shown={shown} field={field} /> : null;
}

/** The sheet, open or not, with its box's reads held once the box has loaded. */
function ReadySheet({ shown, field }: { shown: boolean; field: RefObject<HTMLTextAreaElement | null> }) {
  const group = useGroup();
  const { units } = useCachedSettings(group.userId);
  const [reads, setReads] = useState<QuickEntryReads | null>(null);
  // Until the box has it, a line stays though Jot closes, and is there at the next open.
  const [line, changeLine] = useOpeningLine(group.id, group.userId);
  const waits = useWaitingScans(group.id, group.userId);
  // Only the box shows a pasted page: with none to come, its words go back in the field, as the box's own do.
  const takeBack = () => {
    const pages = shown
      ? waits.flatMap(({ id, given, saved }) =>
          given && "text" in given && !saved ? [{ id, text: given.text.trim() }] : [],
        )
      : [];
    if (!pages.length) return;
    pages.forEach(({ id }) => endScan(id));
    changeLine((was) => ({
      text: [was.text.trim(), ...pages.map(({ text }) => text)].filter(Boolean).join("\n"),
      startedAt: was.startedAt ?? Date.now(),
      counted: false,
    }));
  };
  const { part, failed, retry } = useQuickEntryPart(true, takeBack);
  const boxed = !!part && !!reads;
  // As the box: a pasted page waits under it, for whoever may add what it holds.
  const listScan = useFlag("listScan");
  const takes = group.canWrite && listScan;
  const caret = useRef<OpeningCaret>(null);
  const ask = useQuickEntryAsk(field);
  // The plain box has no tips, so its title is only a title.
  const tips = jotMode(useLanguage()) === "parse";
  // It opens with the tips shut, whatever they were as it closed.
  const [was, setWas] = useState(shown);
  // Which opening this is: each has a box of its own, also one that comes while the last box is still fading out.
  const [opening, setOpening] = useState(0);
  // Once something is pasted, picked or scanned, or waits from before, Jot fills the screen until it is closed:
  // with no outside to tap, a slip can't close it in the middle of ten scans.
  const devices = useDisplaysWaiting(displaysKey(group.id, group.userId));
  const holds = waits.length > 0 || devices > 0;
  const [full, setFull] = useState(false);
  if (was !== shown) {
    setWas(shown);
    if (shown) {
      ask.reset();
      setOpening((n) => n + 1);
      setFull(holds);
      if (failed) retry();
    }
  } else if (shown && holds && !full) setFull(true);
  // Shown with the line, the box has it, to keep or lose. Not one that comes while the sheet fades out: nobody saw
  // the line in it, so it stays, but that box counts it as abandoned as it goes.
  const take = useEffectEvent((opens: boolean) => {
    // As it opens, the sheet may still wear its last closing's mark.
    const fading = !opens && !!field.current?.closest("[data-closing]");
    changeLine((was) => (fading ? { ...was, counted: true } : null));
  });
  const wasShown = useRef(false);
  useLayoutEffect(() => {
    if (shown && boxed) take(!wasShown.current);
    wasShown.current = shown;
  }, [shown, boxed]);
  // Closed, or gone with its page, before the box had the line: abandoned, as the box says of its own
  // (`useQuickEntry`). Counted once: the line stays, and is counted again only if more is typed.
  const leave = useEffectEvent(() => {
    const { startedAt, counted } = changeLine((was) =>
      was.startedAt === null || was.counted ? was : { ...was, counted: true },
    );
    if (startedAt === null || counted) return;
    track("jot.abandoned", jotAbandoned({ plain: !tips, startedAt, now: Date.now() }), group.id);
  });
  useEffect(() => {
    if (!shown) leave();
  }, [shown]);
  useEffect(() => () => leave(), []);
  // The box in the opening field's place: focus and the cursor go over in the same turn, so a phone's keyboard stays up.
  useLayoutEffect(() => {
    const at = caret.current;
    caret.current = null;
    if (!shown || !boxed || !at) return;
    field.current?.focus({ preventScroll: true });
    field.current?.setSelectionRange(at.start, at.end);
  }, [shown, boxed, field]);
  return (
    <>
      {part && <part.QuickEntryReadsHeld groupId={group.id} onReads={setReads} />}
      <Sheet
        isOpen={shown}
        onOpenChange={(next) => !next && closeQuickEntry()}
        title={JOT}
        titleButton={group.canLog && tips && <QuickEntryTitleButton ask={ask} />}
        placement={full ? "full" : "center"}
        outsideCloses={!full}
        inset={full ? undefined : "narrow"}
      >
        {part && reads ? (
          <part.QuickEntryBox
            key={opening}
            groupId={group.id}
            units={units}
            fieldRef={field}
            reads={reads}
            start={line}
            onSaved={() => {
              // Never to be saved twice, whatever the sheet is doing.
              changeLine(() => null);
              closeQuickEntry();
            }}
            ask={ask}
            full={full}
            onDone={closeQuickEntry}
          />
        ) : (
          <QuickEntryOpening
            fieldRef={field}
            caretRef={caret}
            plain={!tips}
            line={line}
            onLine={(next) => changeLine(() => next)}
            onPage={takes && !failed ? (text) => void startScan(group.id, group.userId, { text }) : undefined}
            failed={failed}
            onRetry={retry}
          />
        )}
      </Sheet>
    </>
  );
}
