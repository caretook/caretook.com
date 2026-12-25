import type { ScanRow } from "@caretook/data/domain";
import type { ReactNode } from "react";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";

import { scan as scanText } from "@caretook/data/i18n";
import { CircleQuestionMark, Pencil, Plus } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Badge, Button, Chevron, ConfirmDialog, Field, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { canTick, editRow, isTouched, reviewRows } from "~/lib/scan/reviewRows";
import { NamePicks } from "./NamePicks";
import { LINE, saidIn, TAP } from "./reviewParts";
import { ScanDialog } from "./ScanDialog";

import type {
  ReviewCompact,
  ReviewField,
  ReviewGroups,
  ReviewOne,
  ReviewSaved,
  ReviewWords,
} from "./ScanReview";

/**
 * One record's quick check (`ReviewOne`), and nothing of a page's rows: `found` is the one row, with no tick
 * (the button adds it once it has its name), a value a line, a tap on a value opens its box where it stood, the
 * doubts at their values, the lesser values folded, and the fields with no value behind "Add a detail".
 * `ScanReview` hands over to it when it is given `one`; a page's rows are `ScanReview`'s own.
 *
 * One of several checks walked in a row (Jot's): `step`, `kept`, `keep` and `onSkip` as `ScanReview` says them.
 */
export function ScanReviewOne<Key extends string>({
  found,
  fields,
  rules,
  words,
  accept,
  one,
  step,
  kept,
  keep,
  save,
  onSaved,
  onSkip,
  onCancel,
}: {
  found: readonly ScanRow<Key>[];
  fields: readonly ReviewField<Key>[];
  rules: ReviewRules<Key>;
  words: ReviewWords<Key>;
  /** A typed value as it is kept: cut to its field's limit. */
  accept?: (key: Key, value: string) => string;
  one: ReviewOne<Key>;
  /** A page's rows only: `ScanReview` passes on what it was given, and one record's check has no use for them. */
  pages?: { read: number; pages: number };
  compact?: ReviewCompact<Key>;
  groups?: ReviewGroups<Key>;
  step?: { at: number; of: number };
  /** The row as an earlier look at this record left it: it opens with this. */
  kept?: readonly ReviewRow<Key>[];
  /** Left unsaved: the row as it stands, for the caller to hold. */
  keep?: (rows: readonly ReviewRow<Key>[]) => void;
  /** `left`: always 0 here (the record is added as it stands, its doubts marked at its values). */
  /** `all`: the row as it stands, as a page's review gives every row of the page. */
  save: (
    rows: readonly ReviewRow<Key>[],
    left: number,
    all: readonly ReviewRow<Key>[],
  ) => Promise<ReviewSaved>;
  onSaved: (count: number) => void;
  /** On to the next check, this one left as it stands. */
  onSkip?: () => void;
  onCancel: () => void;
}) {
  const t = useText(scanText);
  const [opened] = useState(() => (kept ? [...kept] : reviewRows(found, rules)));
  const [rows, setRows] = useState(opened);
  /** The one value being typed over, and the row whose empty fields are open, with which they were. */
  const [editing, setEditing] = useState<{ row: number; key: Key } | null>(null);
  const [adding, setAdding] = useState<{ row: number; keys: readonly Key[] } | null>(null);
  const [refused, setRefused] = useState<{ message: string; row?: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const out = useRef(false);
  const titleId = useId();
  // One record is chosen by being there: its button adds it, once it has its name.
  const chosenOf = (now: readonly ReviewRow<Key>[]) => now.filter((row) => canTick(row, rules));
  const chosen = chosenOf(rows);
  const latest = useRef(rows);
  useLayoutEffect(() => {
    latest.current = rows;
  }, [rows]);
  const press = usePressEnd();

  // Never while a save is on its way: Escape and the phone's Back reach this too, and the write would finish.
  const cancel = () => {
    if (out.current) return;
    // What a box still open holds counts as touched: it is kept first, and then asked about.
    flushSync(press.settle);
    // Kept by the caller, nothing is lost by leaving: no question.
    if (keep) {
      keep(latest.current);
      return onCancel();
    }
    if (isTouched(latest.current, opened)) setLeaving(true);
    else onCancel();
  };
  const skip = () => {
    if (out.current) return;
    flushSync(press.settle);
    keep?.(latest.current);
    onSkip?.();
  };
  const submit = async () => {
    // A box still open keeps what it holds first, and at once.
    flushSync(press.settle);
    const chosen = chosenOf(latest.current);
    if (out.current || !chosen.length) return;
    out.current = true;
    setSaving(true);
    setRefused(null);
    // The record is added as it stands, its doubts marked at its values: none is left behind.
    const saved = await save(chosen, 0, latest.current).catch((): ReviewSaved => ({
      failed: t("review.refused"),
    }));
    out.current = false;
    setSaving(false);
    if ("ok" in saved) return onSaved(chosen.length);
    setRefused({ message: saved.failed, row: saved.row === undefined ? undefined : chosen[saved.row]?.id });
  };

  return (
    <ScanDialog titleId={titleId} data-scan-review="" onCancel={cancel}>
      <div className="mx-auto flex h-full max-w-2xl flex-col">
        <div className="space-y-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2">
          <h2 id={titleId} className="text-lg font-semibold">
            {words.title}
            {step && (
              <span className="text-muted ms-2 text-sm font-normal" data-scan-step="">
                {t("review.step", step)}
              </span>
            )}
          </h2>
          <p className="text-muted text-sm" data-scan-lead="">
            {one.line}
          </p>
        </div>
        <div className="min-h-0 grow overflow-y-auto px-4">
          <section>
            <ul className="divide-base-300 divide-y">
              {rows.map((row) => (
                <OneItem
                  key={row.id}
                  row={row}
                  fields={fields}
                  rules={rules}
                  words={words}
                  one={one}
                  editing={editing?.row === row.id ? editing.key : null}
                  adding={adding?.row === row.id ? adding.keys : null}
                  afterPress={press.after}
                  error={refused?.row === row.id ? refused.message : undefined}
                  onEditing={(key) => setEditing({ row: row.id, key })}
                  onClosed={(key) =>
                    setEditing((now) => (now?.row === row.id && now.key === key ? null : now))
                  }
                  onAdding={(keys) =>
                    setAdding((now) => (keys ? { row: row.id, keys } : now?.row === row.id ? null : now))
                  }
                  onEdit={(key, value, was) =>
                    setRows((now) =>
                      // What a box kept as it was left gives way to a value set since (a picked name).
                      was !== undefined && (now.find((one) => one.id === row.id)?.values[key] ?? "") !== was
                        ? now
                        : editRow(now, row.id, key, value, rules, accept),
                    )
                  }
                />
              ))}
            </ul>
          </section>
        </div>
        <div className="space-y-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Message tone="error">{refused && refused.row === undefined ? refused.message : ""}</Message>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {one.more && (
              <Button
                variant="ghost"
                disabled={saving}
                className="me-auto"
                data-scan-more=""
                onClick={() => {
                  flushSync(press.settle);
                  const [row] = latest.current;
                  if (row && !out.current) one.more?.onPress(row);
                }}
              >
                {one.more.label}
              </Button>
            )}
            <Button disabled={saving} onClick={cancel}>
              {t("cancel")}
            </Button>
            {onSkip && (
              <Button disabled={saving} data-scan-skip="" onClick={skip}>
                {t("review.skip")}
              </Button>
            )}
            <Button
              variant="primary"
              disabled={!chosen.length}
              busy={saving}
              data-scan-save=""
              onClick={() => void submit()}
            >
              {chosen.length ? words.add(chosen.length) : t("review.save")}
            </Button>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={leaving}
        title={t("review.leaveTitle")}
        message={t("review.leaveMessage")}
        confirmLabel={t("review.leave")}
        cancelLabel={t("review.stay")}
        onConfirm={onCancel}
        onClose={() => setLeaving(false)}
      />
    </ScanDialog>
  );
}

/** How long a box left by a press waits for that press's click before it settles anyway. */
const PRESS_LIMIT_MS = 500;

/**
 * Holds what leaving a box changes until the press that left it is over. A box that kept its value or closed
 * the moment it was left would move what is under the finger before the click is aimed, and the tap would land
 * on nothing, or on something else. A mouse leaves the box at its press and a finger only after it has lifted,
 * so neither is waited for: `after` runs at the click, once what was clicked has heard of it, or after a moment
 * when the press makes none. A box left by a key settles at once. `settle` does it now: it leaves the box in
 * hand, for a phone that leaves none when a button is tapped.
 */
function usePressEnd(): { after: (run: () => void) => void; settle: () => void } {
  const [held] = useState(() => {
    const waiting: (() => void)[] = [];
    let byKey = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      clearTimeout(timer);
      timer = undefined;
      for (const run of waiting.splice(0)) run();
    };
    const leave = (clicked?: EventTarget | null) => {
      const box = document.activeElement;
      if (
        box instanceof HTMLElement &&
        box.closest("[data-scan-row] :is(input:not([type=checkbox]), textarea, select)")
      ) {
        if (!(clicked instanceof Node && box.contains(clicked))) box.blur();
      }
    };
    return {
      key: () => (byKey = true),
      press: () => (byKey = false),
      /** Before what was clicked hears of it, the box in hand is left; after it has, what that left is done. */
      leave: (e: MouseEvent) => leave(e.target),
      settle: () => (leave(), flush()),
      after: (run: () => void) => {
        if (byKey) return run();
        waiting.push(run);
        timer ??= setTimeout(flush, PRESS_LIMIT_MS);
      },
      flush,
    };
  });
  useEffect(() => {
    window.addEventListener("keydown", held.key, true);
    window.addEventListener("pointerdown", held.press, true);
    window.addEventListener("click", held.leave, true);
    window.addEventListener("click", held.flush);
    return () => {
      window.removeEventListener("keydown", held.key, true);
      window.removeEventListener("pointerdown", held.press, true);
      window.removeEventListener("click", held.leave, true);
      window.removeEventListener("click", held.flush);
      held.flush();
    };
  }, [held]);
  return held;
}

/** What the record's row is given. */
type OneItemProps<Key extends string> = {
  row: ReviewRow<Key>;
  fields: readonly ReviewField<Key>[];
  rules: ReviewRules<Key>;
  words: ReviewWords<Key>;
  one: ReviewOne<Key>;
  /** The field whose value is open as a box. */
  editing: Key | null;
  /** The fields that had no value, open as boxes until the last of them is left. */
  adding: readonly Key[] | null;
  afterPress: (run: () => void) => void;
  error?: string;
  onEditing: (key: Key) => void;
  /** A value's box was left: it closes, unless another has opened since. */
  onClosed: (key: Key) => void;
  onAdding: (keys: readonly Key[] | null) => void;
  /** `was`: the value a left box started from; its keeping counts only while the row still holds that. */
  onEdit: (key: Key, value: string, was?: string) => void;
};

/** The one record: its values in two sections, what was read clearly and what to check. */
function OneItem<Key extends string>({
  row,
  fields,
  rules,
  words,
  one,
  editing,
  adding,
  afterPress,
  error,
  onEditing,
  onClosed,
  onAdding,
  onEdit,
}: OneItemProps<Key>) {
  const t = useText(scanText);
  const tickable = canTick(row, rules);
  // Names are offered also while the record's name is typed over.
  const picks = words.picks?.(row);
  // The record's doubts stand at their values, each with its "?": no badge for them.
  const badges: { id: string; tone: "neutral" | "warning"; text: ReactNode }[] = [
    ...(row.twice ? [{ id: "twice", tone: "neutral" as const, text: t("review.twice") }] : []),
    ...(row.doubt === "stopped"
      ? [{ id: "stopped", tone: "neutral" as const, text: t("review.stopped") }]
      : []),
    ...(!tickable ? [{ id: "noName", tone: "warning" as const, text: t("review.noName") }] : []),
  ];
  const note = words.note?.(row);
  const warning = words.warn?.(row.values);
  const shown = fields.filter((field) => field.shows?.(row.values) ?? true);
  const labelOf = (field: ReviewField<Key>) =>
    typeof field.label === "string" ? field.label : field.label(row.values);
  const saidOf = (field: ReviewField<Key>) => saidIn(field, row.values);
  /** A value read but maybe not right: its "?", until it is typed over. */
  const asked = (field: ReviewField<Key>) => !!row.values[field.key] && row.unsure.includes(field.key);
  const doubtMark = (field: ReviewField<Key>) =>
    asked(field) && (
      // The one doubt mark, as a form's scanned field has it (`ScannedMark`).
      <Badge tone="warning" className="mt-1 gap-1" data-scan-doubt={field.key}>
        <CircleQuestionMark aria-hidden="true" className="size-3.5" />
        {t("mark.doubt")}
      </Badge>
    );
  const named = shown.find((field) => field.key === rules.name);
  const rest = shown.filter((field) => field.key !== rules.name);
  /** A field's box: one being typed over closes as it is left; an empty one stays for the next. */
  const box = (field: ReviewField<Key>, typing: boolean, named = false) => (
    <ValueBox
      field={field}
      label={labelOf(field)}
      placeholder={named ? labelOf(field) : undefined}
      value={row.values[field.key] ?? ""}
      typing={typing}
      onKeep={(value, was) => onEdit(field.key, value, was)}
      after={afterPress}
      onClose={() => typing && onClosed(field.key)}
    />
  );
  const lined = (fields: readonly ReviewField<Key>[]) => (
    <ValueLines
      row={row}
      fields={fields}
      words={words}
      editing={editing}
      adding={adding}
      afterPress={afterPress}
      box={box}
      mark={doubtMark}
      onEditing={onEditing}
      onAdding={onAdding}
    />
  );
  const filled = rest.filter((field) => row.values[field.key] || adding?.includes(field.key));
  // The values in two sections, sorted once as it opens: what was read clearly, then what to check
  // (a value in doubt, a name on no list or not read). An answered value stays where it is: nothing moves
  // under the thumb.
  const [asks] = useState(
    () =>
      new Set<Key>([
        ...row.unsure.filter((key) => row.values[key]),
        ...(!tickable || picks ? [rules.name] : []),
      ]),
  );
  const [unfolded, setUnfolded] = useState(false);
  const nameAsked = !tickable || !!picks || row.unsure.includes(rules.name);
  // Folded: the lesser values that nothing asks of.
  const tucked = (field: ReviewField<Key>) =>
    !!field.folded && !asks.has(field.key) && !adding?.includes(field.key);
  const lines = filled.filter((field) => !tucked(field));
  const folded = filled.filter(tucked);
  const [first, check] = [
    lines.filter((field) => !asks.has(field.key)),
    lines.filter((field) => asks.has(field.key)),
  ];
  const nameFirst = !!named && !asks.has(rules.name);
  const right = first.length + folded.length + (nameFirst ? 1 : 0);
  const checks = check.length + (named && !nameFirst ? 1 : 0);
  const open = check.filter(asked).length + (named && !nameFirst && nameAsked ? 1 : 0);
  const headed = right > 0 && checks > 0;
  const nameLine =
    named &&
    // A row with no name is set right without a tap: its name is a box already.
    // A name on no list is a box too, with the names to pick under it.
    (editing === named.key || !tickable || picks ? (
      <div className="space-y-2 pb-2">
        {box(named, editing === named.key, true)}
        {picks && <NamePicks {...picks} onPick={(near) => onEdit(named.key, near)} />}
      </div>
    ) : (
      <button
        type="button"
        className={TAP}
        aria-label={t("review.editValue", { label: labelOf(named), value: saidOf(named) })}
        data-scan-value={named.key}
        onClick={() => onEditing(named.key)}
      >
        <span className="min-w-0 grow">
          <span className="block font-medium wrap-anywhere">{saidOf(named)}</span>
          {doubtMark(named)}
        </span>
        <Pencil aria-hidden="true" className="text-muted mt-1 size-3.5 shrink-0" />
      </button>
    ));
  // Said as it comes, also over a name just typed or picked.
  const warned = (
    <Message tone="warning" data-scan-warning="">
      {warning}
    </Message>
  );
  return (
    <li className="flex items-start gap-2 py-3" data-scan-row={row.ticked ? "ticked" : "unticked"}>
      <div className="min-w-0 grow space-y-2">
        {row.here && (
          <p className="text-sm" data-scan-here-line={row.here}>
            {one.here(row.values, row.here)}
          </p>
        )}
        {/* The value lines stand one on the other, each as tall as a touch needs and no taller. */}
        <div>
          {headed && (
            <h3 className="pb-1 text-sm font-medium" data-scan-section="right">
              {t("review.looksRight", { n: right })}
            </h3>
          )}
          {nameFirst && nameLine}
          {nameFirst && warned}
          {lined(first)}
          {folded.length > 0 && (
            <details data-scan-also="" onToggle={(e) => setUnfolded(e.currentTarget.open)}>
              <summary className="text-muted flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 grow">{one.also(folded.map(labelOf).join(", "))}</span>
                <Chevron open={unfolded} closed="down" />
              </summary>
              {lined(folded)}
            </details>
          )}
          {headed && (
            <h3 className="pt-3 pb-1 text-sm font-medium" data-scan-section="check">
              {t("review.checkThese", { n: open })}
            </h3>
          )}
          {!nameFirst && nameLine}
          {!nameFirst && warned}
          {lined(check)}
          <AddDetail row={row} fields={rest} adding={adding} onAdding={onAdding} />
        </div>
        {badges.length > 0 && (
          <p className="flex flex-wrap gap-1.5">
            {badges.map(({ id, tone, text }) => (
              <Badge key={id} tone={tone} data-scan-badge={id}>
                {text}
              </Badge>
            ))}
          </p>
        )}
        {note && (
          <p className="text-sm" data-scan-note="">
            {note}
          </p>
        )}
        <p className="text-muted text-sm" data-scan-source="">
          <span>{one.source ?? t("review.source")}</span>{" "}
          <span className="whitespace-pre-line">{row.source}</span>
        </p>
        <Message tone="error">{error ?? ""}</Message>
      </div>
    </li>
  );
}

/** These of a row's values, one on a line: a tap opens a value's box where it stood. */
function ValueLines<Key extends string>({
  row,
  fields,
  words,
  editing,
  adding,
  afterPress,
  box,
  mark,
  onEditing,
  onAdding,
}: Pick<
  OneItemProps<Key>,
  "row" | "fields" | "words" | "editing" | "adding" | "afterPress" | "onEditing" | "onAdding"
> & {
  box: (field: ReviewField<Key>, typing: boolean) => ReactNode;
  /** Under a value in doubt: its mark. */
  mark?: (field: ReviewField<Key>) => ReactNode;
}) {
  const t = useText(scanText);
  const labelOf = (field: ReviewField<Key>) =>
    typeof field.label === "string" ? field.label : field.label(row.values);
  const saidOf = (field: ReviewField<Key>) => saidIn(field, row.values);
  return (
    <>
      {fields
        .filter((field) => row.values[field.key] || adding?.includes(field.key))
        .map((field) => {
          const under = words.under?.(field.key, row.values);
          // Filled, a box opened empty stays a box until they close together: nothing moves under a tap.
          const blank = !!adding?.includes(field.key);
          return (
            <div key={field.key} data-scan-row-field={field.key}>
              {editing === field.key || blank ? (
                <div
                  className={`${LINE} items-start py-1`}
                  data-scan-blank={blank ? "" : undefined}
                  // The empty boxes close together, once the last of them is left.
                  onBlur={(e) => {
                    const next = e.relatedTarget instanceof Element ? e.relatedTarget : null;
                    if (blank && !next?.closest("[data-scan-blank]")) afterPress(() => onAdding(null));
                  }}
                >
                  <span aria-hidden="true" className="text-muted pt-2.5 text-sm wrap-anywhere">
                    {labelOf(field)}
                  </span>
                  {box(
                    field,
                    // The cursor goes to the first empty box as they open, and never back to it once it holds a
                    // value: the next box tapped keeps it.
                    editing === field.key || (field.key === adding?.[0] && !row.values[field.key]),
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className={TAP}
                  aria-label={t("review.editValue", { label: labelOf(field), value: saidOf(field) })}
                  data-scan-value={field.key}
                  onClick={() => onEditing(field.key)}
                >
                  <span className={`${LINE} min-w-0 grow items-start`}>
                    <span className="text-muted text-sm wrap-anywhere">{labelOf(field)}</span>
                    <span className="min-w-0">
                      <span className="block wrap-anywhere whitespace-pre-line">{saidOf(field)}</span>
                      {mark?.(field)}
                    </span>
                  </span>
                  <Pencil aria-hidden="true" className="text-muted mt-1 size-3.5 shrink-0" />
                </button>
              )}
              {under && (
                <p className={`${LINE} text-muted pb-1 text-sm`} data-scan-under="">
                  <span className="col-start-2">{under}</span>
                </p>
              )}
            </div>
          );
        })}
    </>
  );
}

/** Under the values, where the labels start: pressed, the boxes of the fields with no value stand in its place. */
function AddDetail<Key extends string>({
  row,
  fields,
  adding,
  onAdding,
}: Pick<OneItemProps<Key>, "row" | "fields" | "adding" | "onAdding">) {
  const t = useText(scanText);
  const empty = fields.filter((field) => !row.values[field.key]);
  if (!empty.length || adding) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      icon={Plus}
      className="-ms-2"
      data-scan-add-detail=""
      onClick={() => onAdding(empty.map((field) => field.key))}
    >
      {t("review.addDetail")}
    </Button>
  );
}

/**
 * One value's box, where the value stood. Leaving it keeps what it holds, and so does Enter in a box of one
 * line; Escape puts back what was there. `typing`: it was opened by a tap, so it takes the cursor.
 */
function ValueBox<Key extends string>({
  field,
  label,
  placeholder,
  value,
  typing,
  after,
  onKeep,
  onClose,
}: {
  field: ReviewField<Key>;
  label: string;
  /** Said in an empty box that has no label beside it. */
  placeholder?: string;
  value: string;
  typing: boolean;
  /** Runs what leaving changes once the press that left the box is over (`usePressEnd`). */
  after: (run: () => void) => void;
  onKeep: (value: string, was?: string) => void;
  onClose: () => void;
}) {
  const dropped = useRef(false);
  const now = useRef({ value, onKeep, onClose });
  useEffect(() => {
    now.current = { value, onKeep, onClose };
  });
  /** Leaving keeps and closes once the press that left it is over. */
  const leave = (typed: string) => {
    const keeps = !dropped.current && typed.trim() !== value;
    dropped.current = false;
    after(() => {
      if (keeps) now.current.onKeep(typed, value);
      now.current.onClose();
    });
  };
  const keys = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const box = e.currentTarget;
    if (e.key === "Enter" && !field.long && !field.options) box.blur();
    // In a box nobody opened, with nothing typed, Escape is the review's.
    if (e.key !== "Escape" || (!typing && box.value.trim() === value)) return;
    // The key is this box's: the review under it stays open, and the box says again what it said.
    e.preventDefault();
    e.stopPropagation();
    dropped.current = true;
    box.value = value;
    box.blur();
  };
  return (
    <Field
      label={label}
      labelHidden
      kind={field.options ? "select" : field.long ? "textarea" : "input"}
      className="min-w-0"
    >
      {(control) =>
        field.options ? (
          <select
            {...control}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the person tapped this value to change it
            autoFocus={typing}
            value={value}
            onChange={(e) => {
              onKeep(e.target.value);
              after(onClose);
            }}
            onBlur={() => after(onClose)}
            onKeyDown={keys}
          >
            <option value="" />
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : field.long ? (
          <textarea
            {...control}
            // A new value from outside (a picked name) starts the box afresh; typing is kept on leaving it.
            key={value}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the person tapped this value to change it
            autoFocus={typing}
            rows={2}
            maxLength={field.maxLength}
            placeholder={placeholder}
            defaultValue={value}
            onBlur={(e) => leave(e.target.value)}
            onKeyDown={keys}
          />
        ) : (
          <input
            {...control}
            key={value}
            type={field.input === "date" ? "date" : undefined}
            inputMode={field.input === "number" ? "numeric" : undefined}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the person tapped this value to change it
            autoFocus={typing}
            maxLength={field.maxLength}
            placeholder={placeholder}
            defaultValue={value}
            onBlur={(e) => leave(e.target.value)}
            onKeyDown={keys}
          />
        )
      }
    </Field>
  );
}
