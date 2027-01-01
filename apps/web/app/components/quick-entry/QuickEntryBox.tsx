import type { UnitChoices } from "@caretook/data/schema";
import type { RefObject } from "react";
import type { QuickEntryStart } from "./useQuickEntry";
import type { QuickEntryAsk } from "./useQuickEntryAsk";
import type { QuickEntryReads } from "./useQuickEntryReads";
import type { Given } from "~/lib/scan/waitingScans";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { common, jot, scan as scanText } from "@caretook/data/i18n";
import { PassUndoStatus } from "~/components/medications";
import { useCanScan } from "~/components/scan";
import { FILE_ACCEPT, filesRead } from "~/lib/scan/readStill";
import { displaysKey, useDisplaysWaiting } from "~/lib/scan/displaysWaiting";
import { endScan, endSitting, scanDrops, startScan, useWaitingScans } from "~/lib/scan/waitingScans";
import { isPdf } from "~/lib/documents/documentFile";
import { isNativeApp } from "~/lib/native/platform";
import { papersPdfOnly } from "~/lib/paperwork/pdfOnly";
import { Button, Field, Message } from "~/components/ui";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { useCanDictate } from "~/lib/assistant/canDictate";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { QuickEntryCard } from "./QuickEntryCard";
import { QuickEntryCommandCard } from "./QuickEntryCommandCard";
import { QuickEntryCompletions, useCompletionsOverlay } from "./QuickEntryCompletions";
import { QuickEntryHeard } from "./QuickEntryHeard";
import { QuickEntryHeld } from "./QuickEntryHeld";
import { QuickEntryHelpButton, QuickEntryHelpRow } from "./QuickEntryHelpRow";
import { QuickEntryMicButton } from "./QuickEntryMicButton";
import { BUTTON_ROOM, QuickEntryScanButtons } from "./QuickEntryScanButton";
import { QuickEntrySuggestButton } from "./QuickEntrySuggestButton";
import { QuickEntryTips, useQuickEntryTips } from "./QuickEntryTips";
import { QUICK_ENTRY_UNDO, useQuickEntry } from "./useQuickEntry";
import { useQuickEntryAsk } from "./useQuickEntryAsk";
import { useQuickEntryMic } from "./useQuickEntryMic";
import { useQuickEntryReads } from "./useQuickEntryReads";
import { useQuickEntrySuggestions } from "./useQuickEntrySuggestions";
import { isPage } from "./isPage";
import { JOT, quickEntryExamples } from "./quickEntryCopy";
import { quickEntryRules } from "./quickEntryText";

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
 * For someone who may add medications and contacts it takes more than typing: a paste of several lines, a file
 * and, on a phone that scans, the camera (`QuickEntryScanButtons`). Each becomes a line under the box
 * (`QuickEntryLines`), read here on the device, and the box stays as it was. In the sheet that makes Jot full
 * (`full`), and then a save of what is typed leaves it open.
 * The timeline leaves it out for viewers; in the quick entry sheet a
 * reader's line shows no cards and no Save, only why (`refusal`).
 * In a language its parser doesn't read (`jotMode`), it's a plain note box:
 * Save writes what's typed as one note, and it shows no cards, suggestions,
 * completions, example lines or tips, only a line saying so. Its microphone listens in that language.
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
  /** The sheet's: it fills the screen, for the lines, so it has a Done (`onDone`) and closes by nothing else. */
  full?: boolean;
  onDone?: () => void;
  /** The sheet's: what was typed in its field before the box was there. */
  start?: QuickEntryStart;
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
  full = false,
  onDone,
  start,
  hintShown = size === "lg",
  dictationLine = false,
  reads,
}: QuickEntryBoxProps & { reads: QuickEntryReads }) {
  const ownField = useRef<HTMLTextAreaElement>(null);
  const field = fieldRef ?? ownField;
  const t = useText(jot);
  const c = useText(common);
  const said = useText(scanText);
  const words = useWords();
  const { canWrite, userId } = useGroup();
  // What was pasted, picked or scanned waits under the box, in memory outside it (`waitingScans`): a label's
  // full form closes Jot, and the rest is here when it opens again.
  const lines = useWaitingScans(groupId, userId);
  useEffect(() => endSitting, []);
  // A device's photo waits in the same list, held by the lines' own part (`DisplayScan` there).
  const devices = useDisplaysWaiting(displaysKey(groupId, userId));
  const holdsLines = full || lines.length > 0 || devices > 0;
  const q = useQuickEntry({
    groupId,
    units,
    reads,
    field,
    stay: holdsLines,
    start,
    onSaved: holdsLines ? undefined : onSaved,
  });
  const { plain } = q;
  const count = q.cards.length;
  const rulesId = useId();
  const { usual, recent, completions } = useQuickEntrySuggestions({ groupId, text: q.text, reads });
  const names = useCompletionsOverlay(q.text, field);
  const empty = !q.text.trim();
  const due = passChips ? q.dueNow : [];
  const suggest = !plain && empty && (due.length > 0 || usual.length > 0 || recent.length > 0);
  const canScan = useCanScan();
  // Jot reads what it is given only where the list scan is on.
  const listScan = useFlag("listScan");
  const takes = canWrite && listScan;
  // Kept as papers, an app that can't scan takes the files it doesn't read too; the website takes PDFs only.
  const papers = useFlag("paperwork");
  const accept =
    takes && canScan !== null ? (papers && !papersPdfOnly() ? FILE_ACCEPT : filesRead(canScan)) : null;
  const camera = takes && canScan === true;
  const section = useRef<HTMLElement>(null);
  const [partFailed, setPartFailed] = useState(false);
  const give = (given: Given) => {
    setPartFailed(false);
    startScan(groupId, userId, given);
  };
  const giveFiles = async (files: readonly File[]) => {
    if (papers && files.length > 1) {
      // On the website what is no PDF, whatever it calls itself, is no page: it is refused on a line of its own.
      const before = scanDrops();
      const pages = papersPdfOnly() ? await Promise.all(files.map(isPdf)) : files.map(() => true);
      // Signed out meanwhile, or the session ended: what they picked goes with the lines, whatever files are kept.
      if (scanDrops() !== before) return;
      const kept = files.filter((_, at) => pages[at]);
      if (kept.length > 1)
        give({ paper: kept.map((file) => ({ id: crypto.randomUUID(), file })), perhaps: true });
      else kept.forEach((file) => give({ file }));
      files.filter((_, at) => !pages[at]).forEach((file) => give({ file }));
    } else files.forEach((file) => give({ file }));
  };
  const takeBack = () => {
    // Jot is closing, and the box goes with it: what waits stays waiting, for the next time it opens.
    if (section.current?.closest("[data-closing]")) return;
    // Nothing given is lost: pasted words go into the box, as they would with no reader; a file is still the
    // person's to pick again.
    const words = lines.flatMap(({ given, saved }) =>
      given && "text" in given && !saved ? [given.text.trim()] : [],
    );
    lines.forEach(({ id }) => endScan(id));
    if (words.length) q.setText([q.text.trim(), ...words].filter(Boolean).join("\n"));
    setPartFailed(true);
  };
  const toWays = () =>
    requestAnimationFrame(() => {
      const ways = section.current?.querySelectorAll<HTMLElement>("[data-scan-button], [data-quick-file]");
      ways?.[ways.length - 1]?.focus();
    });
  const mic = useQuickEntryMic(q);
  const others = (((accept ?? camera) ? 1 : 0) + (suggest ? 1 : 0)) as 0 | 1 | 2;
  const room = BUTTON_ROOM[size][others + (mic.able ? 1 : 0)];
  // An app's phone scans, all but an old one: said so before the phone has answered.
  const scans = canScan ?? isNativeApp();
  const placeholder = !takes ? "box.placeholder" : scans ? "box.scanPlaceholder" : "box.pastePlaceholder";
  const showNames = !plain && !empty && completions.length > 0 && names.open;
  const ownAsk = useQuickEntryAsk(field);
  const ask = sheetAsk ?? ownAsk;
  const asked = ask.asked && !plain;
  const inSheet = !!sheetAsk;
  // The plain box never shows the tips, nor counts a focus toward them.
  const tips = useQuickEntryTips(field, asked, !plain && count === 0 && !q.command && !showNames, inSheet);
  const dictation = t("box.dictationHint");
  // Where the box has its own microphone, the keyboard's isn't pointed at.
  const canDictate = useCanDictate() && !mic.able;
  const hint = canDictate && !hintShown && !dictationLine ? dictation : undefined;
  const typedHelp = size === "lg" ? `${t("plainBox.help")} ${dictation}` : t("plainBox.help");
  const plainHelp = plain ? (mic.able ? t("plainBox.helpSpoken") : typedHelp) : undefined;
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
      ref={section}
      aria-labelledby="quick-entry-heading"
      className={`space-y-2 ${inSheet ? "pt-2" : ""} ${full ? "min-h-[60dvh]" : ""}`}
      onDragOver={(e) => {
        if (accept && e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!accept || !e.dataTransfer.files.length) return;
        e.preventDefault();
        void giveFiles([...e.dataTransfer.files]);
      }}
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
          help={plainHelp ?? (size === "lg" && !mic.able ? dictation : undefined)}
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
                  placeholder={plain && !takes ? t("plainBox.placeholder") : t(placeholder)}
                  autoComplete="off"
                  enterKeyHint="done"
                  value={q.text}
                  onChange={(e) => q.setText(e.target.value)}
                  onPaste={(e) => {
                    if (!takes) return;
                    // The words the browser hands over with the paste, never a look at the clipboard.
                    const text = e.clipboardData.getData("text/plain");
                    const files = text.trim() || !accept ? [] : [...e.clipboardData.files];
                    if (!isPage(text) && !files.length) return;
                    e.preventDefault();
                    if (files.length) void giveFiles(files);
                    else give({ text });
                  }}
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
                {(accept ?? camera) && (
                  <QuickEntryScanButtons
                    size={size}
                    beside={suggest}
                    // Where the phone scans, its scan screen is the one way in: it takes a photo or a file too.
                    accept={camera ? null : accept}
                    camera={camera}
                    onFiles={(files) => void giveFiles(files)}
                    onScan={() => {
                      // The scan screen covers the box: a take can't go on behind it, its Stop out of reach.
                      mic.cancel();
                      setPartFailed(false);
                      startScan(groupId, userId);
                    }}
                  />
                )}
                {mic.able && (
                  <QuickEntryMicButton size={size} beside={others} state={mic.state} onPress={mic.toggle} />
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
        {mic.able && <QuickEntryHeard mic={mic} large={size === "lg" || dictationLine} />}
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
      <PassUndoStatus groupId={groupId} place={QUICK_ENTRY_UNDO} className="empty:hidden" />
      <Message data-quick-status="">{q.status || q.refusal || cardError || q.passError}</Message>
      <Message tone="error">{partFailed ? said("jot.failed") : undefined}</Message>
      {/* Outside the form: Enter in a review's fields saves no line. */}
      {(lines.length > 0 || devices > 0) && (
        <QuickEntryHeld
          lines={lines}
          reading={said("jot.reading")}
          onBack={toWays}
          onClose={empty ? onDone : undefined}
          typed={toSave}
          onFail={takeBack}
        />
      )}
      {full && (
        // As `FormFooter`: at the right, in a thumb's reach.
        <div className="flex justify-end pt-2">
          <Button size={size} data-quick-done="" onClick={onDone}>
            {c("actions.done")}
          </Button>
        </div>
      )}
      <p aria-live="polite" className="sr-only" data-quick-announce>
        {q.announcement}
      </p>
    </section>
  );
}
