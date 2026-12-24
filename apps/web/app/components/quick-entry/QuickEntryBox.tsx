import type { UnitChoices } from "@caretook/data/schema";
import type { RefObject } from "react";
import type { QuickEntryAsk } from "./QuickEntryTips";
import type { QuickEntryReads } from "./useQuickEntryReads";

import { lazy, Suspense, useEffect, useId, useMemo, useRef } from "react";
import { common, jot } from "@caretook/data/i18n";
import { PassUndoStatus } from "~/components/medications";
import { useCanScan } from "~/components/scan";
import { endScan, endUnread, startScan, useWaitingScans } from "~/lib/scan/waitingScans";
import { Button, Field, Message } from "~/components/ui";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { useCanDictate } from "~/lib/assistant/canDictate";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { QuickEntryCard } from "./QuickEntryCard";
import { QuickEntryCommandCard } from "./QuickEntryCommandCard";
import { QuickEntryCompletions, useCompletionsOverlay } from "./QuickEntryCompletions";
import { QuickEntryHelpButton, QuickEntryHelpRow } from "./QuickEntryHelpRow";
import { QuickEntryScanButton, SCAN_AND_SUGGEST_ROOM } from "./QuickEntryScanButton";
import { QuickEntrySuggestButton, SUGGEST_ROOM } from "./QuickEntrySuggestButton";
import { QuickEntryTips, useQuickEntryAsk, useQuickEntryTips } from "./QuickEntryTips";
import { QUICK_ENTRY_UNDO, useQuickEntry } from "./useQuickEntry";
import { useQuickEntryReads } from "./useQuickEntryReads";
import { useQuickEntrySuggestions } from "./useQuickEntrySuggestions";
import { JOT, quickEntryExamples } from "./quickEntryCopy";
import { quickEntryRules } from "./quickEntryText";

/** The scan's screen, its card and the reviews, with their rules: only once it's opened. */
const QuickEntryScan = lazy(() => import("./QuickEntryScan"));

/** The box's look: the timeline's (`md`), or easy mode's large one (`lg`, its label and a dictation hint shown). */
export type QuickEntrySize = "md" | "lg";
const TEXTAREA_CLASS: Record<QuickEntrySize, string> = {
  md: "min-h-11 text-base",
  lg: "textarea-lg min-h-16 text-xl",
};

/**
 * One box to say what happened: type (or dictate with the keyboard's mic)
 * a line, see a card per part, fix any with its chips, Edit or Remove, then
 * Save writes them all at once, on this device (offline too), and offers
 * Undo for the whole line for about 20 s (with `onSaved`, as a toast). An empty box offers suggestions
 * behind the Sparkles button inside it, and a ? at the end of its row (in the quick
 * entry sheet, in its header) opens the tips at any time; while typing, matching names float
 * above the field (Tab completes a lone one). Nothing is saved before Save,
 * except a due pass's chip, which is Given all in one tap (with the same
 * Undo). On a user's first few
 * focuses a tips panel floats under the empty box (`QuickEntryTips`).
 * The empty box of someone who may add medications and contacts has a Scan button (on the website, where
 * nothing scans, a paste button): what it reads shows as one card under the box (`QuickEntryScan`), or goes
 * into the box as a note's words.
 * The timeline leaves it out for viewers; in the quick entry sheet a
 * reader's line shows no cards and no Save, only why (`refusal`).
 * In a language its parser doesn't read (`jotMode`), it's a plain note box:
 * Save writes what's typed as one note, and it shows no cards, suggestions,
 * completions, example lines or tips, only a line saying so.
 * It reads the device itself (`useQuickEntryReads`) unless it's handed
 * `reads`: the quick entry sheet holds them while it's closed, so its box
 * opens with them.
 */
export function QuickEntryBox(props: QuickEntryBoxProps & { reads?: QuickEntryReads }) {
  return props.reads ? (
    <QuickEntryForm {...props} reads={props.reads} />
  ) : (
    <QuickEntryBoxReading {...props} />
  );
}

type QuickEntryBoxProps = {
  groupId: string;
  units: UnitChoices;
  size?: QuickEntrySize;
  /** Offer the due passes as one-tap chips ("Give evening meds"). Easy mode turns them off: its Upcoming block has Given all. */
  passChips?: boolean;
  /** The field itself, for a caller that brings it into view and focuses it (the empty Today's "Add an entry"). */
  fieldRef?: RefObject<HTMLTextAreaElement | null>;
  /** Called once Save has written the line (the sheet closes); its Undo is then a toast, not the box's line. */
  onSaved?: () => void;
  /** The sheet's: its title is the ? button (`QuickEntryTitleButton`), so the box has no ? of its own. */
  ask?: QuickEntryAsk;
  /** The caller shows the dictation hint (`box.dictationHint`) by the box, so the tips don't. */
  hintShown?: boolean;
  /** The dictation hint as a line under the field (easy mode's box, where it can dictate), so the tips don't. */
  dictationLine?: boolean;
};

/** The box reading the device itself (the timeline's, easy mode's). */
function QuickEntryBoxReading(props: QuickEntryBoxProps) {
  const reads = useQuickEntryReads(props.groupId);
  return <QuickEntryForm {...props} reads={reads} />;
}

function QuickEntryForm({
  groupId,
  units,
  size = "md",
  passChips = size === "md",
  fieldRef,
  onSaved,
  ask: sheetAsk,
  hintShown = size === "lg",
  dictationLine = false,
  reads,
}: QuickEntryBoxProps & { reads: QuickEntryReads }) {
  const ownField = useRef<HTMLTextAreaElement>(null);
  const field = fieldRef ?? ownField;
  const t = useText(jot);
  const c = useText(common);
  const words = useWords();
  const q = useQuickEntry({ groupId, units, reads, field, onSaved });
  const { plain } = q;
  const count = q.cards.length;
  const rulesId = useId();
  const { usual, recent, completions } = useQuickEntrySuggestions({ groupId, text: q.text, reads });
  const names = useCompletionsOverlay(q.text, field);
  const empty = !q.text.trim();
  const due = passChips ? q.dueNow : [];
  const suggest = !plain && empty && (due.length > 0 || usual.length > 0 || recent.length > 0);
  // Each scan has its card under the box until it is saved, opened, made a note or removed. The button is always
  // there: someone setting up scans ten things in a row, and one more scan loses no waiting card nor typed words.
  // They wait in memory outside this box (`waitingScans`): opening one label closes Jot, and the others are
  // here when it opens again. A scan whose screen was still up when the box went is over.
  const { canWrite, userId } = useGroup();
  const scans = useWaitingScans(groupId, userId);
  useEffect(() => endUnread, []);
  const canScan = useCanScan();
  // Jot's Scan button is the list scan's, and shows nowhere while that is switched off.
  const listScan = useFlag("listScan");
  const scan = canWrite && canScan !== null && listScan;
  const room = scan && suggest ? SCAN_AND_SUGGEST_ROOM[size] : scan || suggest ? SUGGEST_ROOM[size] : "";
  const showNames = !plain && !empty && completions.length > 0 && names.open;
  const ownAsk = useQuickEntryAsk(field);
  const ask = sheetAsk ?? ownAsk;
  const asked = ask.asked && !plain;
  const inSheet = !!sheetAsk;
  // The plain box never shows the tips, nor counts a focus toward them.
  const tips = useQuickEntryTips(field, asked, !plain && count === 0 && !q.command && !showNames, inSheet);
  const dictation = t("box.dictationHint");
  const canDictate = useCanDictate();
  const hint = canDictate && !hintShown && !dictationLine ? dictation : undefined;
  const plainHelp = q.scanNote
    ? [t("scanNote.help"), q.scanNote.cut ? t("scanNote.cut") : undefined].filter(Boolean).join(" ")
    : plain
      ? [t("plainBox.help"), size === "lg" ? dictation : undefined].filter(Boolean).join(" ")
      : undefined;
  const cardError = plain ? q.errors.values().next().value : undefined;
  const examples = useMemo(
    () => quickEntryExamples({ providers: q.providers, medications: q.medications }),
    [q.providers, q.medications],
  );
  /** A suggestion fills the box and waits there, the cursor at the end (it never saves). */
  const fill = (value: string) => {
    q.setText(value);
    requestAnimationFrame(() => {
      const el = field.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(value.length, value.length);
    });
  };
  /** A tapped example joins what's typed as one more part, and puts the asked-for tips away, as a suggestion does its popover. */
  const pickExample = (line: string) => {
    const typed = q.text.trim().replace(/,$/, "");
    fill(typed ? `${typed}, ${line}` : line);
    if (asked) ask.close();
  };
  // In the flow, under the box; once there are cards or a command to save,
  // after them and Save, so on a phone what's about to be saved is in view first.
  const toSave = count > 0 || !!q.command;
  const flowTips = (
    <>
      {/* In the sheet it's in the flow: floating, the card would clip it. */}
      {tips.visible && inSheet && (
        <QuickEntryTips
          inFlow
          typed={!empty}
          examples={examples}
          hint={hint}
          onPick={pickExample}
          onClose={tips.dismiss}
        />
      )}
      {asked && (
        <QuickEntryTips
          asked
          id={ask.id}
          typed={!empty}
          examples={examples}
          hint={hint}
          onPick={pickExample}
          onClose={ask.close}
        />
      )}
    </>
  );
  return (
    <section
      aria-labelledby="quick-entry-heading"
      className={`space-y-2 ${inSheet ? "pt-2" : ""}`}
      data-quick-entry
    >
      <h2 id="quick-entry-heading" className="sr-only">
        {JOT}
      </h2>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void q.save();
        }}
      >
        <Field
          label={t("box.label")}
          kind="textarea"
          labelHidden={size === "md"}
          help={plainHelp ?? (size === "lg" ? dictation : undefined)}
          // Its help is larger than a form's, for easy readers.
          className={`[&>p]:text-base ${size === "lg" ? "[&>label]:text-xl [&>label]:font-semibold" : ""}`}
        >
          {(control) => (
            <div className="flex items-center gap-2">
              <div
                className="relative min-w-0 flex-1"
                onFocus={names.area.onFocus}
                onBlur={(e) => {
                  names.area.onBlur(e);
                  tips.area.onBlur(e);
                }}
              >
                <textarea
                  {...control}
                  aria-describedby={[control["aria-describedby"], rulesId].filter(Boolean).join(" ")}
                  ref={field}
                  {...tips.field}
                  name="quickEntry"
                  rows={1}
                  className={`${control.className ?? ""} field-sizing-content max-h-48 resize-none ${TEXTAREA_CLASS[size]} ${room}`}
                  placeholder={plain ? t("plainBox.placeholder") : t("box.placeholder")}
                  autoComplete="off"
                  enterKeyHint="done"
                  value={q.text}
                  onChange={(e) => q.setText(e.target.value)}
                  onKeyDown={(e) => {
                    names.onKeyDown(e);
                    if (showNames) names.onFieldKeyDown(e, completions, fill);
                    // Enter saves; Shift+Enter is a new line.
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void q.save();
                    }
                  }}
                />
                {scan && (
                  <QuickEntryScanButton
                    size={size}
                    beside={suggest}
                    onClick={() => startScan(groupId, userId)}
                  />
                )}
                {suggest && (
                  <QuickEntrySuggestButton
                    size={size}
                    usual={usual}
                    recent={recent}
                    duePasses={due}
                    onFill={fill}
                    onGivePass={passChips ? q.givePass : undefined}
                    passBusy={q.passBusy}
                  />
                )}
                {showNames && (
                  <QuickEntryCompletions
                    completions={completions}
                    onFill={fill}
                    onKeyDown={names.onKeyDown}
                    overlayRef={names.overlayRef}
                  />
                )}
                {tips.visible && !inSheet && (
                  <QuickEntryTips
                    examples={examples}
                    hint={hint}
                    onPick={pickExample}
                    onClose={tips.dismiss}
                  />
                )}
              </div>
              {/* The plain box (a language Jot doesn't read) has no tips, so no ?. */}
              {!inSheet && !plain && <QuickEntryHelpButton ask={ask} />}
            </div>
          )}
        </Field>
        <p id={rulesId} className="sr-only">
          {[plain ? undefined : quickEntryRules(examples, words), hint].filter(Boolean).join(" ")}
        </p>
        {!inSheet && <QuickEntryHelpRow line={dictationLine && canDictate ? dictation : undefined} />}
        {!toSave && flowTips}
        {q.command && <QuickEntryCommandCard command={q.command} />}
        {count > 0 && !plain && (
          <ul aria-label={t("box.toSave")} className="space-y-2" data-quick-cards>
            {q.cards.map((card) => (
              <QuickEntryCard
                key={card.key}
                card={card}
                preview={q.preview(card.reading, card.planned)}
                draftLine={q.draftLine(card)}
                error={q.errors.get(card.key)}
                onChoose={(index) => q.choose(card, index)}
                onSymptomChoice={(use) => q.chooseSymptom(card, use)}
                onEdit={() => void q.edit(card)}
                onRemove={() => q.remove(card)}
                onSave={() => void q.save()}
                canSave={q.canSave}
                count={count}
              />
            ))}
          </ul>
        )}
        {!empty && (
          // As `FormFooter`: at the right, the submit last, in a thumb's reach.
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" size={size} onClick={q.clear}>
              {t("box.clear")}
            </Button>
            {q.command && (
              <Button
                type="submit"
                variant="primary"
                size={size}
                disabled={q.command.kind === "day" && q.command.ahead}
              >
                {t("box.go")}
              </Button>
            )}
            {count > 0 && (
              <Button type="submit" variant="primary" size={size} disabled={!q.canSave}>
                {q.busy ? c("actions.saving") : count === 1 ? c("actions.save") : t("box.saveAll", { count })}
              </Button>
            )}
          </div>
        )}
        {toSave && flowTips}
      </form>
      {/* Outside the form: Enter in its review's fields saves no line. */}
      {scans.map(({ id }) => (
        <Suspense key={id}>
          <QuickEntryScan
            id={id}
            onNote={(words) => {
              endScan(id);
              q.takeNote(words);
              requestAnimationFrame(() => field.current?.focus());
            }}
            onSaved={() => {
              endScan(id);
              // A line typed while the scan's card waited, or another scan's card, is still to save: Jot stays
              // open for it.
              if (!q.text.trim() && scans.length === 1) onSaved?.();
            }}
            onClose={() => endScan(id)}
          />
        </Suspense>
      ))}
      <PassUndoStatus groupId={groupId} place={QUICK_ENTRY_UNDO} className="empty:hidden" />
      <Message data-quick-status="">{q.status || q.refusal || cardError || q.passError}</Message>
      <p aria-live="polite" className="sr-only" data-quick-announce>
        {q.announcement}
      </p>
    </section>
  );
}
