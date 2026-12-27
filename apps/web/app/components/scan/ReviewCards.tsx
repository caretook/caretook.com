import type { ReviewField, ReviewWords } from "./ScanReview";
import type { ReviewRow } from "~/lib/scan/reviewRows";

import { scan as scanText } from "@caretook/data/i18n";
import { Maximize2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button, ChipGroup } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { PhotoFull } from "./PhotoFull";
import { optionsOf } from "./reviewParts";
import { DoubtMark } from "./ScannedMark";

/**
 * The check's rows drawn as cards, a photo each (`ScanReview`'s third way, beside its ticked rows and its short
 * form): what several photos of health devices read is checked in one place. No tick: every card whose needed
 * values stand is saved by the one Save. A card may still be read when the check opens, and takes its values as
 * they come.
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
  /** After a value: its unit ("%", "°F"). */
  unit?: (key: Key, row: ReviewRow<Key>) => string | undefined;
  /** Under a value or an empty box in doubt: why, and what to do. */
  why: (key: Key, row: ReviewRow<Key>) => string;
  /** A typed value the row can't take: the words to say under its box. Null for one it can. */
  refuse: (key: Key, value: string, values: Partial<Record<Key, string>>) => string | null;
  /** Whether a row's values make something to save. */
  ready: (values: Partial<Record<Key, string>>) => boolean;
  /** For a row with no kind: the kinds to pick from, and what picking one does. */
  ask: {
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

/**
 * One card: its name and time, the x that takes it out, its photo, and its values as lines to tap. A tap on a value is the whole
 * fix's start: its box takes the focus in that tap, its digits selected, so the pad is up and typing replaces
 * them. A card with something to check (a "?" or an empty box) draws its photo the card's full width, its values
 * under it, and stays so while it is typed in; a sure card keeps the small photo beside its values. Any card's
 * photo opens over the whole screen on a tap (`PhotoFull`), to be enlarged (B-4052). A typed number is judged
 * on leaving its box, and a whole one that can take no further digit moves on to the card's next box.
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
}) {
  const t = useText(scanText);
  const state = cards.state(row);
  const picture = cards.picture(row);
  const shown = fields.filter((field) => field.shows?.(row.values) ?? true);
  /** The boxes open for typing, each with what it holds; a value the row refuses stays only here. */
  const [typing, setTyping] = useState<Partial<Record<Key, string>>>({});
  const [refused, setRefused] = useState<Partial<Record<Key, string>>>({});
  const { id } = row;
  useEffect(() => () => onGone(id), [onGone, id]);
  const labelOf = (field: ReviewField<Key>) =>
    typeof field.label === "string" ? field.label : field.label(row.values);
  const refusal = (key: Key, value: string, values = row.values) =>
    value.trim() ? cards.refuse(key, value.trim(), { ...values, [key]: value.trim() }) : null;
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
    onEdit(key, value);
    // Another box may hold a number refused only beside this one's old value (a low over the top): it is judged
    // anew, and stands once it fits.
    for (const { key: other } of shown) {
      const waits = typing[other];
      if (other === key || waits === undefined || !(refused[other] ?? held.current[other])) continue;
      if (refusal(other, waits, { ...row.values, [key]: value.trim() })) continue;
      held.current = { ...held.current, [other]: undefined };
      setRefused((before) => ({ ...before, [other]: undefined }));
      onBlocked(other, false);
      onEdit(other, waits);
    }
    // A whole number that fits and can take no further digit is done (a phone's number pad has no Next): on
    // to the card's next box that is empty or marked; after the last, the pad goes down. A temperature or a
    // weight may still get its decimal, so it never moves on by itself.
    if (!numbers || !grew || !value.trim() || mayFit(field, value.trim())) return;
    const after = shown.slice(shown.indexOf(field) + 1);
    const next = after.find((one) => !one.options && (!row.values[one.key] || row.unsure.includes(one.key)));
    // What was typed there and not taken yet stays: only the person takes it out.
    if (next) edit(next.key, typing[next.key] ?? row.values[next.key] ?? "");
    else item.current?.querySelector<HTMLInputElement>(`[data-scan-box="${key}"]`)?.blur();
  };
  const leave = (key: Key) => {
    // A refused value keeps its box open, with its message: it was never the row's.
    const no = refused[key] ?? held.current[key];
    if (no) return setRefused((before) => ({ ...before, [key]: no }));
    setTyping(({ [key]: _closed, ...rest }) => rest as Partial<Record<Key, string>>);
  };
  const name = state === "read" ? words.summary(row.values) : "";
  const item = useRef<HTMLLIElement>(null);
  /** The value's box, open, focused and selected within the tap itself: a phone raises its pad only then. */
  const edit = (key: Key, value: string) => {
    flushSync(() => setTyping((now) => ({ ...now, [key]: value })));
    const box = item.current?.querySelector<HTMLInputElement>(`[data-scan-box="${key}"]`);
    box?.focus();
    box?.select();
  };
  const toCheck =
    state === "read" &&
    shown.some(({ key, options }) => !options && (row.unsure.includes(key) || !row.values[key]));
  /** Once wide, wide: a card doesn't jump under the fingers as its last box is filled. */
  const [wide, setWide] = useState(toCheck);
  if (toCheck && !wide) setWide(true);
  const [full, setFull] = useState(false);
  return (
    <li ref={item} className="bg-base-200 rounded-box space-y-2 p-3" data-scan-card={state}>
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 grow">
          {name && <span className="me-2 font-semibold">{name}</span>}
          <span className="text-muted text-sm">{cards.when(row)}</span>
        </h3>
        <Button
          variant="ghost"
          size="sm"
          // The list's own x: one way to take a scan away, wherever it shows.
          icon={X}
          className="size-11"
          label={cards.remove.label(row)}
          disabled={disabled}
          data-scan-card-remove=""
          onClick={() => cards.remove.onPress(row.id)}
        />
      </div>
      <div className={wide ? "space-y-2" : "flex items-start gap-3"}>
        {picture && (
          <button
            type="button"
            className={`rounded-field block shrink-0 ${wide ? "w-full" : ""}`}
            aria-label={t("review.enlarge")}
            data-scan-card-enlarge=""
            onClick={() => setFull(true)}
          >
            <img
              src={picture.url}
              alt=""
              className={`bg-neutral rounded-field object-contain ${wide ? "max-h-72 w-full" : "size-28 max-[22rem]:size-23"}`}
              data-scan-card-picture={wide ? "wide" : ""}
            />
            {/* The sign that it enlarges stands under the picture, never over it: a digit may be anywhere. */}
            <span className="text-muted flex justify-end pt-1">
              <Maximize2 aria-hidden="true" className="size-4" data-scan-card-enlarge-sign="" />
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
          {state === "ask" && (
            <fieldset disabled={disabled} className="min-w-0 py-1">
              <ChipGroup
                wrap
                label={cards.ask.label}
                actions={cards.ask.choices.map(({ id, label }) => ({
                  id,
                  label,
                  onPress: () => cards.ask.onPick(row.id, id),
                }))}
              />
            </fieldset>
          )}
          {state === "read" &&
            shown.map((field) => {
              const { key } = field;
              const value = row.values[key] ?? "";
              const doubt = row.unsure.includes(key);
              const open = key in typing || !value;
              const unit = cards.unit?.(key, row);
              const said = refused[key];
              const options = optionsOf(field, row.values);
              // A choice among a few (a weight's unit): chips, the one that stands pressed.
              if (options)
                return (
                  <div key={key} className="py-1" data-scan-row-field={key}>
                    {/* Off while a Save is on its way, like the boxes: a chip tapped then would show a unit that isn't the one written. */}
                    <fieldset disabled={disabled} className="min-w-0">
                      <ChipGroup
                        wrap
                        label={labelOf(field)}
                        actions={options.map((option) => ({
                          id: option.value,
                          label: option.label,
                          pressed: value === option.value,
                          onPress: () => onEdit(key, option.value),
                        }))}
                      />
                    </fieldset>
                    {doubt && (
                      <p
                        className="text-warning-ink flex items-center gap-1.5 py-1 text-sm"
                        data-scan-why={key}
                      >
                        <DoubtMark compact quiet className="size-5" data-scan-doubt={key} />
                        {cards.why(key, row)}
                      </p>
                    )}
                  </div>
                );
              return (
                <div key={key} className="py-1" data-scan-row-field={key}>
                  {/* A long name beside an open box on a narrow phone: the box goes under it, at the right. */}
                  <div className="flex min-h-11 flex-wrap items-center justify-end gap-x-2">
                    <span className="text-muted min-w-20 grow basis-0 text-sm">{labelOf(field)}</span>
                    <span className="flex items-center gap-2">
                      {doubt && <DoubtMark compact quiet className="size-5" data-scan-doubt={key} />}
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
                          className="rounded-field motion-colors hover:bg-base-300 min-h-11 px-1 text-end text-[1.625rem] font-semibold tabular-nums"
                          aria-label={`${t("review.editValue", { label: labelOf(field), value })}${
                            doubt ? `. ${t("review.inDoubt")}` : ""
                          }`}
                          disabled={disabled}
                          data-scan-value={key}
                          onClick={() => edit(key, value)}
                        >
                          {value}
                        </button>
                      )}
                      {unit && <span className="text-muted text-sm">{unit}</span>}
                    </span>
                  </div>
                  {said ? (
                    <p className="text-error-ink pb-1 text-sm" role="alert" data-scan-refused={key}>
                      {said}
                    </p>
                  ) : (
                    doubt && (
                      <p className="text-warning-ink pb-1 text-sm" data-scan-why={key}>
                        {cards.why(key, row)}
                      </p>
                    )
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
