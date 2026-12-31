import type { ReviewField, ReviewWords } from "./ScanReview";
import type { ReviewRow } from "~/lib/scan/reviewRows";
import type { Ref } from "react";
import type { StripAsk } from "./StripQuestion";

import { scan as scanText } from "@caretook/data/i18n";
import { Maximize2, X } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { Button, ChipGroup, KEYBOARD_SHRINK } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { standingValues } from "~/lib/scan/reviewRows";
import { PhotoFull } from "./PhotoFull";
import { CHANGE, ChangeTap } from "./reviewParts";
import { NUMBER, StripQuestion } from "./StripQuestion";

/**
 * The check's rows drawn as cards, a photo each (`ScanReview`'s third way, beside its ticked rows and its short
 * form): what several photos of health devices read is checked in one place. No tick: every card whose needed
 * values stand is saved by the one Save; one with something to ask waits for its turn, one at a time. A card may
 * still be read when the check opens, and takes its values as they come.
 */
export type ReviewCards<Key extends string> = {
  /** How far a row has come: still being read, read, or with no kind yet (the person says which). */
  state: (row: ReviewRow<Key>) => "reading" | "read" | "ask";
  /** A row the person took out: it is drawn nowhere and never saved. */
  gone: (row: ReviewRow<Key>) => boolean;
  /** The row's photo (an object URL the caller holds) and what a screen reader hears for it. */
  picture: (row: ReviewRow<Key>) => { url: string; alt: string } | null;
  /** Said beside the card's name: when its photo was taken. */
  when: (row: ReviewRow<Key>) => string;
  /** A checked card in a line: its numbers ("128/82 · heart rate 70"). */
  line: (row: ReviewRow<Key>) => string;
  /** After a value: its unit ("%", "°F"). */
  unit?: (key: Key, row: ReviewRow<Key>) => string | undefined;
  /**
   * What is asked of a card's numbers, in the shape of one record's (`ReviewOne.questions`), in the order they are
   * asked: a number read in doubt, or not read, stands as its question right under the picture, one at a time.
   * `needed`: Save leaves the card out while it is open. One that isn't needed is itself left out while nobody
   * answered it.
   */
  questions: (row: ReviewRow<Key>) => readonly (StripAsk & { key: Key; needed?: true })[];
  /** A typed value the row can't take: the words to say under its box. Null for one it can. */
  refuse: (key: Key, value: string, values: Partial<Record<Key, string>>) => string | null;
  /** Whether a row's values make something to save. */
  ready: (values: Partial<Record<Key, string>>) => boolean;
  /**
   * For a row with no kind: the kinds to pick from, and what picking one does. `change`: a row that has its kind
   * can be asked again, by "Change" beside its name; picked another, what stood in it goes.
   */
  ask: {
    change?: true;
    label: string;
    choices: readonly { id: string; label: string }[];
    onPick: (row: number, id: string) => void;
  };
  remove: { label: (row: ReviewRow<Key>) => string; onPress: (row: number) => void };
  /**
   * A card was just taken out: said over the cards with its Undo, in the check itself (a toast would lie under
   * it, out of reach). The caller says when it has gone.
   */
  removed?: { said: string; undo: string; onUndo: () => void } | null;
  /**
   * A card still read when Save is tapped is left behind: Save takes the others and waits for none. Where the
   * caller keeps such a photo after (a row in its list); elsewhere Save waits until every card is read.
   */
  behind?: boolean;
  /** Beside Cancel: back for one more photo, the check left as it stands. */
  /** None where the check is a step of a walk: the walk's own ways on are its foot. */
  another?: { label: string; onPress: () => void };
  /** At the title's right: the day. */
  aside?: string;
  reading: string;
};

/** How many further keys are looked ahead to tell whether a typed number could still come to fit. */
const MORE_KEYS = 3;

/** How much of the page is in view, in pixels: less while a phone's keys are up, the same while it is enlarged. */
const inView = () => {
  const view = window.visualViewport;
  return Math.round(view ? view.height * view.scale : window.innerHeight);
};
const watchView = (watcher: () => void) => {
  const view = window.visualViewport ?? window;
  view.addEventListener("resize", watcher);
  return () => view.removeEventListener("resize", watcher);
};

/** What a card does for the check round it, as Save or another way on is tapped. */
export type CardHandle<Key extends string> = {
  /**
   * What a question's box still holds is taken, as leaving a box takes it. Answers the first one the row refuses,
   * which now says why.
   */
  settle: () => Key | null;
  /**
   * What the card would take of what its boxes hold, in order, and what it leaves in them: a question's nobody
   * answered, an answer's opened again, a line's the row refuses. Nothing changes by asking.
   */
  typed: () => {
    taken: readonly (readonly [Key, string])[];
    left: Partial<Record<Key, string>>;
  };
};

/**
 * One card: its name and time, the x that takes it out, its photo the card's full width, the one question it is at
 * right under it, and the numbers that stand (read clearly, or answered) as lines to tap; one that still waits for
 * its question is on no line. The photo is drawn whole, at most half
 * of what is in view, and is held at the top while an answer is typed, so the two are compared over the keys; a
 * tap opens it over the whole screen (`PhotoFull`), to be enlarged (B-4052). A tap on a line is the whole fix's
 * start: its box takes the focus in that tap, its digits selected, so the pad is up and typing replaces them. A
 * typed number is judged on leaving its box, and a whole one that can take no further digit is taken by itself:
 * on to the card's next empty box.
 */
export function CardItem<Key extends string>({
  row,
  fields,
  words,
  cards,
  error,
  disabled,
  onEdit,
  onBlocked,
  onGone,
  onTyping,
  onDraft,
  reopens,
  onFold,
  ref,
}: {
  row: ReviewRow<Key>;
  fields: readonly ReviewField<Key>[];
  words: ReviewWords<Key>;
  cards: ReviewCards<Key>;
  error?: string;
  disabled: boolean;
  onEdit: (key: Key, value: string) => void;
  /** A box holds a value the row refuses: Save waits. */
  onBlocked: (key: Key, blocked: boolean) => void;
  /** The card left the list (removed): what its boxes held back from Save goes with it. One function for good. */
  onGone: (row: number) => void;
  /** A line's box is in use, or left. */
  onTyping: (is: boolean) => void;
  /** An answer opened again holds something typed and not taken, or no longer does. One function for good. */
  onDraft: (row: number, is: boolean) => void;
  /** Checked already and put back by "Change": the one question asked again at once, where it had one alone. */
  reopens?: Key;
  /** The way back to its line, from there. */
  onFold?: () => void;
  ref?: Ref<CardHandle<Key>>;
}) {
  const t = useText(scanText);
  const state = cards.state(row);
  const picture = cards.picture(row);
  const shown = fields.filter((field) => field.shows?.(row.values) ?? true);
  /** Its questions, those answered too: the open one stands first, right under the photo; answered, in their place among the lines. */
  const questions =
    state === "read" ? cards.questions(row).filter(({ key }) => row.asked?.includes(key)) : [];
  const asks = (key: Key) => questions.find((asked) => asked.key === key);
  /** The values a number is judged beside: one still asked about is nobody's yet, so nothing is refused by it. */
  const standing = standingValues(row);
  const refusal = (key: Key, value: string, values = standing) =>
    value.trim() ? cards.refuse(key, value.trim(), { ...values, [key]: value.trim() }) : null;
  /** The lines' boxes an earlier look left holding what the row refuses: they stand open again, and say so. */
  const [stoodOpen] = useState(() =>
    shown.flatMap(({ key }) => {
      const text = asks(key) ? undefined : row.typed?.[key];
      const no = text && refusal(key, text);
      return no ? [{ key, text, no }] : [];
    }),
  );
  /** The boxes open for typing, each with what it holds; a value the row refuses stays only here. */
  const [typing, setTyping] = useState(
    () => Object.fromEntries(stoodOpen.map(({ key, text }) => [key, text])) as Partial<Record<Key, string>>,
  );
  const [refused, setRefused] = useState(
    () => Object.fromEntries(stoodOpen.map(({ key, no }) => [key, no])) as Partial<Record<Key, string>>,
  );
  /** An answered question opened again; an earlier look may have left one so. */
  const [reopened, setReopened] = useState<Key | null>(
    () => reopens ?? questions.find(({ key }) => row.typed?.[key] && !row.unsure.includes(key))?.key ?? null,
  );
  const waiting = questions.map(({ key }) => key).filter((key) => row.unsure.includes(key));
  /** The one question that shows: the one opened again, else the first nobody answered. */
  const active = reopened ?? waiting[0] ?? null;
  const isOpen = (key: Key) => key === active;
  /** What the questions' boxes hold, and those of them to be judged now (`refusal`). */
  const [drafts, setDrafts] = useState<Partial<Record<Key, string>>>(row.typed ?? {});
  const [judged, setJudged] = useState<readonly Key[]>([]);
  const photo = useRef<HTMLButtonElement>(null);
  const seen = useSyncExternalStore(watchView, inView, () => 0);
  /** What a phone's keys cover of the page: room to scroll the box in use clear of them. */
  const covered = seen && seen < window.innerHeight * KEYBOARD_SHRINK ? window.innerHeight - seen : 0;
  const { id } = row;
  const labelOf = (field: ReviewField<Key>) =>
    typeof field.label === "string" ? field.label : field.label(row.values);
  /**
   * Whether typing on could still make ANOTHER number the row takes: some further digits (a point among them),
   * up to the box's length. "1" may yet be 128; "300" in a box that ends at 250 can't be mended by typing on;
   * "128.0" is 128 again, so a whole number's box is full at 128.
   */
  const mayFit = (field: ReviewField<Key>, value: string, from = value, more = MORE_KEYS): boolean => {
    if (more === 0 || value.length >= (field.maxLength ?? Infinity)) return false;
    const other = (next: string) => Number(next.replace(",", ".")) !== Number(from.replace(",", "."));
    return [..."0123456789", ...(/[.,]/.test(value) ? [] : ["."])].some(
      (key) =>
        (key !== "." && other(value + key) && !refusal(field.key, value + key)) ||
        mayFit(field, value + key, from, more - 1),
    );
  };
  /** A box's message held back while it is typed in: said on leaving the box. */
  const held = useRef<Partial<Record<Key, string>>>({});
  const name = state === "read" ? words.summary(row.values) : "";
  /** The kinds to pick from stand in place of its numbers: asked for by "Change". */
  const [changing, setChanging] = useState(false);
  const change = useRef<HTMLButtonElement>(null);
  // Another kind now: what its boxes held was the old one's, with what they held back from Save.
  const [named, setNamed] = useState(name);
  const toAsk = row.doubted ?? waiting;
  if (named !== name) {
    setNamed(name);
    setTyping({});
    setRefused({});
    setReopened(null);
    setDrafts({});
    setJudged([]);
  }
  useEffect(
    () => () => {
      held.current = {};
      onGone(id);
    },
    [onGone, id, name],
  );
  // Save waits for them as it did. Said after the clearing above, which React's strict mode runs once more.
  const stillHeld = useEffectEvent(() => {
    for (const { key } of stoodOpen) onBlocked(key, true);
  });
  useEffect(() => stillHeld(), []);
  const type = (field: ReviewField<Key>, value: string) => {
    const { key } = field;
    const grew = value.length > (typing[key] ?? row.values[key] ?? "").length;
    setTyping((now) => ({ ...now, [key]: value }));
    const no = refusal(key, value);
    // Judged on leaving the box, never red at each key on the way to a number ("1", "12", "128"): only a
    // number no further digit could mend is said at once. Save waits meanwhile either way.
    const numbers = field.input === "number";
    const now = no && !(numbers && mayFit(field, value.trim())) ? no : undefined;
    held.current = { ...held.current, [key]: no && !now ? no : undefined };
    setRefused((before) => ({ ...before, [key]: now }));
    onBlocked(key, !!no);
    if (no) return;
    // Taken before the box is left, below: leaving it reads what it was last refused for.
    flushSync(() => take(key, value));
    // A whole number that fits and can take no further digit is done (a phone's number pad has no Next): the
    // pad goes down. A temperature or a weight may still get its decimal, so it never ends by itself.
    if (!numbers || !grew || !value.trim() || mayFit(field, value.trim())) return;
    item.current?.querySelector<HTMLInputElement>(`[data-scan-box="${key}"]`)?.blur();
  };
  /** A value the row takes. */
  const take = (key: Key, value: string) => {
    onEdit(key, value);
    // Another box may hold a number refused only beside this one's old value (a low over the top): it is judged
    // anew, and stands once it fits.
    for (const { key: other } of shown) {
      const waits = typing[other];
      if (other === key || waits === undefined || !(refused[other] ?? held.current[other])) continue;
      if (refusal(other, waits, { ...standing, [key]: value.trim() })) continue;
      held.current = { ...held.current, [other]: undefined };
      setRefused((before) => ({ ...before, [other]: undefined }));
      onBlocked(other, false);
      onEdit(other, waits);
    }
  };
  /** What a question's box held is gone, and its judgement with it. */
  const drop = (key: Key) => {
    setDrafts(({ [key]: _dropped, ...rest }) => rest as Partial<Record<Key, string>>);
    setJudged((now) => now.filter((one) => one !== key));
  };
  /**
   * One answered question at a time stands open again. An answered one that folds for it keeps nothing typed: what
   * the card shows is what Save writes. One nobody answered yet has what was typed again, once it is back.
   */
  const reopen = (key: Key | null) => {
    if (reopened !== null && reopened !== key) drop(reopened);
    setReopened(key);
  };
  const drafted = reopened !== null && !!drafts[reopened]?.trim();
  useEffect(() => onDraft(id, drafted), [onDraft, id, drafted]);
  /** A question's answer, tapped or typed: judged as any typed number is. False for one the row refuses. */
  const answer = (key: Key, value: string) => {
    if (refusal(key, value)) {
      setJudged((now) => [...now, key]);
      return false;
    }
    take(key, value);
    reopen(null);
    drop(key);
    if (reopens !== undefined && !stuck()) onFold?.();
    return true;
  };
  /** At each key in a question's box: a whole number that is full is taken, and the next open box goes on. */
  const draft = (field: ReviewField<Key>, text: string) => {
    const { key } = field;
    const value = text.trim();
    const grew = text.length > (drafts[key] ?? "").length;
    const full = field.input === "number" && !!value && !mayFit(field, value);
    if (grew && full && !refusal(key, value)) {
      flushSync(() => answer(key, value));
      const boxes = item.current?.querySelectorAll<HTMLInputElement>("[data-scan-other-box]") ?? [];
      const next = [...boxes].find((box) => !box.value);
      if (next) next.focus({ preventScroll: true });
      else (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    setDrafts((now) => ({ ...now, [key]: text }));
    setJudged((now) => (full && refusal(key, value) ? [...now, key] : now.filter((one) => one !== key)));
  };
  const leave = (key: Key) => {
    // A refused value keeps its box open, with its message: it was never the row's.
    const no = refused[key] ?? held.current[key];
    if (no) return setRefused((before) => ({ ...before, [key]: no }));
    setTyping(({ [key]: _closed, ...rest }) => rest as Partial<Record<Key, string>>);
  };
  /** A line's box that holds a number the row refuses. */
  const stuck = () => shown.find(({ key }) => refused[key] ?? held.current[key])?.key;
  /** The questions' boxes, in order: what is taken of them, up to the first the row refuses. */
  const answersIn = () => {
    const values = { ...standing };
    const taken: [Key, string][] = [];
    let no: Key | null = null;
    for (const key of reopened === null ? waiting : [reopened, ...waiting]) {
      const value = drafts[key]?.trim();
      if (!value) continue;
      if (refusal(key, value, values)) {
        no = key;
        break;
      }
      taken.push([key, value]);
      values[key] = value;
    }
    return { taken, no, values };
  };
  const typed = () => {
    const { taken, values } = answersIn();
    const left: Partial<Record<Key, string>> = {};
    for (const key of reopened === null ? waiting : [reopened, ...waiting])
      if (drafts[key]?.trim() && !taken.some(([one]) => one === key)) left[key] = drafts[key];
    for (const { key } of shown) {
      const text = typing[key];
      if (!text || !(refused[key] ?? held.current[key])) continue;
      // Refused only beside what an answer just changed, it stands now.
      if (refusal(key, text, values)) left[key] = text;
      else {
        taken.push([key, text]);
        values[key] = text.trim();
      }
    }
    return { taken, left };
  };
  const settle = () => {
    // Save may go to a question: they are back in place of the kinds.
    setChanging(false);
    const { taken, no } = answersIn();
    for (const [key, value] of taken) {
      take(key, value);
      drop(key);
      setReopened(null);
    }
    if (no) {
      setJudged((now) => [...now, no]);
      // One that waited behind an answer being changed is what shows again.
      if (no !== reopened) setReopened(null);
      return no;
    }
    const key = stuck();
    if (key) leave(key);
    return key ?? null;
  };
  useImperativeHandle(ref, () => ({ settle, typed }));
  /** Back to its line: not while a box holds a number the row refuses. */
  const fold = () => {
    if (!settle()) onFold?.();
  };
  // The next question took the last one's place: the focus goes to it, never to an answer.
  const asked = useRef(active);
  useEffect(() => {
    const was = asked.current;
    asked.current = active;
    if (was === null || active === null || was === active || reopened !== null) return;
    const next = item.current?.querySelector<HTMLElement>(`[data-scan-ask="${id}-${active}"] h3`);
    if (!next) return;
    next.tabIndex = -1;
    next.focus({ preventScroll: true });
  }, [active, reopened, id]);
  const item = useRef<HTMLLIElement>(null);
  /** The value's box, open, focused and selected within the tap itself: a phone raises its pad only then. */
  const edit = (key: Key, value: string) => {
    flushSync(() => setTyping((now) => ({ ...now, [key]: value })));
    const box = item.current?.querySelector<HTMLInputElement>(`[data-scan-box="${key}"]`);
    box?.focus();
    box?.select();
  };
  const [full, setFull] = useState(false);
  /** The open question stands before the lines, which are in the fields' order. */
  const placed = shown
    .filter(({ key }) => isOpen(key))
    .concat(shown.filter(({ key }) => !isOpen(key) && !waiting.includes(key)));
  return (
    <li
      ref={item}
      className="group/card bg-base-200 rounded-box space-y-2 p-3"
      data-scan-card={state}
      data-scan-card-of={String(row.id)}
      onFocus={({ target }) => {
        if (target.matches("[data-scan-box]")) onTyping(true);
      }}
      onBlur={({ target }) => {
        if (target.matches("[data-scan-box]")) onTyping(false);
        // Left as it stands, what a question's box holds is judged.
        const left = questions.find(({ key }) => target.closest(`[data-scan-ask="${row.id}-${key}"]`));
        if (left && target instanceof HTMLInputElement) setJudged((now) => [...now, left.key]);
      }}
    >
      <div className="flex items-center gap-2">
        <h3 className="min-w-0">
          {name && <span className="me-2 font-semibold">{name}</span>}
          <span className="text-muted text-sm">{cards.when(row)}</span>
        </h3>
        {state === "read" && cards.ask.change && (
          <ChangeTap
            ref={change}
            says={name}
            open={changing}
            disabled={disabled}
            onPress={() => setChanging((now) => !now)}
          />
        )}
        <Button
          variant="ghost"
          size="sm"
          // The list's own x: one way to take a scan away, wherever it shows.
          icon={X}
          className="ms-auto size-11"
          label={cards.remove.label(row)}
          disabled={disabled}
          data-scan-card-remove=""
          onClick={() => cards.remove.onPress(row.id)}
        />
      </div>
      <div className="space-y-2">
        {picture && (
          <button
            ref={photo}
            type="button"
            className="bg-base-200 rounded-field block w-full group-has-[[data-scan-other-box]:focus]/card:sticky group-has-[[data-scan-other-box]:focus]/card:top-0 group-has-[[data-scan-other-box]:focus]/card:z-10"
            aria-label={t("review.enlarge")}
            data-scan-card-enlarge=""
            onClick={() => setFull(true)}
          >
            <img
              src={picture.url}
              alt=""
              className="bg-neutral rounded-field w-full object-contain"
              // Over the keys a little less: the question takes two lines on a small phone.
              style={{ maxHeight: seen ? seen * (covered ? 0.45 : 0.5) : undefined }}
              data-scan-card-picture=""
            />
            {/* The sign that it enlarges stands under the picture, never over it: a digit may be anywhere. Over a phone's keys there is no room for it. */}
            <span
              className={`text-muted flex items-center justify-end gap-1.5 pt-1 text-sm ${covered ? "group-has-[[data-scan-other-box]:focus]/card:hidden" : ""}`}
              data-scan-card-enlarge-sign=""
            >
              <Maximize2 aria-hidden="true" className="size-4" />
              {t("review.enlargeSign")}
            </span>
          </button>
        )}
        <div className="divide-base-300 min-w-0 grow divide-y">
          {state === "reading" && (
            <p role="status" className="text-muted flex items-center gap-2 py-2 text-sm">
              <span aria-hidden="true" className="loading loading-spinner loading-xs" />
              {cards.reading}
            </p>
          )}
          {(state === "ask" || (state === "read" && changing)) && (
            <fieldset disabled={disabled} className="min-w-0 py-1">
              <p aria-hidden="true" className="pb-1.5 font-semibold" data-scan-card-which="">
                {cards.ask.label}
              </p>
              <ChipGroup
                wrap
                label={cards.ask.label}
                actions={cards.ask.choices.map(({ id, label }) => ({
                  id,
                  label,
                  onPress: () => {
                    cards.ask.onPick(row.id, id);
                    if (state === "ask") return;
                    // The kinds go with the pick: the focus goes to the way to change it again.
                    setChanging(false);
                    change.current?.focus();
                  },
                }))}
              />
            </fieldset>
          )}
          {state === "read" &&
            !changing &&
            placed.map((field) => {
              const { key } = field;
              const value = row.values[key] ?? "";
              const unit = cards.unit?.(key, row);
              const asked = asks(key);
              if (asked) {
                const text = drafts[key]?.trim();
                return (
                  <StripQuestion
                    key={key}
                    // Named with its card: two devices ask the same number.
                    name={`${row.id}-${key}`}
                    asked={asked}
                    value={value}
                    unit={unit}
                    open={isOpen(key)}
                    step={
                      toAsk.length > 1 && waiting.includes(key)
                        ? t("review.step", { at: toAsk.length - waiting.length + 1, of: toAsk.length })
                        : undefined
                    }
                    held={drafts[key]}
                    disabled={disabled}
                    onAnswer={(one) => answer(key, one.value)}
                    onOpen={() => reopen(key)}
                    // One card asks at a time, so leaving a number out is a tap, on to the next; an open box has its own.
                    onLeaveOut={asked.none && asked.answers.length ? () => answer(key, "") : undefined}
                    onTyped={(typed) => draft(field, typed)}
                    refused={(text && judged.includes(key) && refusal(key, text)) || undefined}
                    above={photo}
                  />
                );
              }
              const open = key in typing;
              const said = refused[key];
              return (
                <div key={key} className="py-1" data-scan-row-field={key}>
                  {/* A long name beside an open box on a narrow phone: the box goes under it, at the right. */}
                  <div className="flex min-h-11 flex-wrap items-center justify-end gap-x-2">
                    <span className="text-muted min-w-20 grow basis-0 text-sm">{labelOf(field)}</span>
                    <span className="flex items-center gap-2">
                      {open ? (
                        <input
                          className={`input w-24 text-end text-[1.625rem] font-semibold tabular-nums ${said ? "input-error" : ""}`}
                          inputMode={field.input === "number" ? "decimal" : undefined}
                          aria-label={labelOf(field)}
                          aria-invalid={said ? true : undefined}
                          maxLength={field.maxLength}
                          disabled={disabled}
                          value={typing[key] ?? value}
                          data-scan-box={key}
                          onChange={(e) => type(field, e.target.value)}
                          onBlur={() => leave(key)}
                          onKeyDown={(e) => {
                            if (e.key !== "Enter") return;
                            // The check may stand inside a form (the vitals form's door): Enter ends the
                            // typing here and submits nothing under it (B-3972).
                            e.preventDefault();
                            e.currentTarget.blur();
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className={`rounded-field motion-colors hover:bg-base-300 min-h-11 px-1 ${value ? NUMBER : CHANGE}`}
                          aria-label={
                            value
                              ? t("review.editValue", { label: labelOf(field), value })
                              : t("review.addField", { label: labelOf(field) })
                          }
                          disabled={disabled}
                          data-scan-value={key}
                          onClick={() => edit(key, value)}
                        >
                          {value || t("review.save")}
                        </button>
                      )}
                      {unit && (open || value) && <span className="text-muted text-sm">{unit}</span>}
                    </span>
                  </div>
                  {said && (
                    <p className="text-error-ink pb-1 text-sm" role="alert" data-scan-refused={key}>
                      {said}
                    </p>
                  )}
                </div>
              );
            })}
        </div>
      </div>
      {error && (
        <p className="text-error text-sm" role="alert">
          {error}
        </p>
      )}
      {onFold && !waiting.length && (
        <p className="flex justify-end">
          <Button variant="outlined" disabled={disabled} data-scan-card-done="" onClick={fold}>
            {t("review.done")}
          </Button>
        </p>
      )}
      {covered > 0 && (
        <div
          className="hidden group-has-[[data-scan-other-box]:focus]/card:block"
          style={{ height: covered }}
        />
      )}
      {full && picture && (
        <PhotoFull
          url={picture.url}
          alt={picture.alt}
          close={t("review.closePhoto")}
          onClose={() => setFull(false)}
        />
      )}
    </li>
  );
}
