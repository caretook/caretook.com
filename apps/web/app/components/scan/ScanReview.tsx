import type { ScanRow } from "@caretook/data/domain";
import type { ReactNode } from "react";
import type { Here, ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";

import { scan as scanText } from "@caretook/data/i18n";
import { CheckCheck, CircleQuestionMark, Pencil, Plus } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Badge, Button, Chevron, ConfirmDialog, Field, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import type { Waved } from "~/lib/scan/asideRows";
import {
  asideLines,
  heldForOrder,
  heldLines,
  touchedSince,
  unwaveAside,
  waveAside,
} from "~/lib/scan/asideRows";
import {
  canTick,
  editRow,
  isTouched,
  reviewRows,
  settleRow,
  tickAllOf,
  tickedRows,
  tickRow,
  tickRows,
} from "~/lib/scan/reviewRows";
import { NamePicks } from "./NamePicks";
import { ReviewAside, ReviewHeld } from "./ReviewAside";
import { ScanDialog } from "./ScanDialog";

/** One of a row's fields, as the review shows it to fix. */
export type ReviewField<Key extends string> = {
  key: Key;
  /** What the field is called; by the row's values, where a kind of row calls it something else. */
  label: string | ((values: Partial<Record<Key, string>>) => string);
  /** A choice among these, in place of typed words. */
  options?: readonly { value: string; label: string }[];
  /** Room for a sentence. */
  long?: boolean;
  maxLength?: number;
  /** Whether a row with these values has this field at all. */
  shows?: (values: Partial<Record<Key, string>>) => boolean;
  /** A day or a count: its box is the phone's own for one. */
  input?: "date" | "number";
  /** How a value is said on its line, when not as it is kept (a day, in the reader's order). */
  say?: (value: string) => string;
  /** With a value, it stands under one folded line with the others like it ("Also read: …"), not among the first. */
  folded?: boolean;
};

/**
 * One record's quick check, in place of a page's rows: no tick (the button adds the one thing), `line` under the
 * title, the row's name picks while its name is typed, and `more` as a plain way on to the record's full form.
 */
export type ReviewOne<Key extends string> = {
  line: string;
  /** What heads the folded values: it is given their labels, joined. */
  also: (labels: string) => string;
  /** Over the name, when the group has it already: said as a sentence, with what adding does. */
  here: (values: Partial<Record<Key, string>>, here: "here" | "other") => string;
  /** Before the printed lines, in place of the page's "From the page:". */
  source?: string;
  more?: { label: string; onPress: (row: ReviewRow<Key>) => void };
};

/** The words a kind of row gives the review. */
export type ReviewWords<Key extends string> = {
  title: string;
  /** The button, for this many ticked rows: it says what it adds ("Add 2 contacts"). */
  add: (count: number) => string;
  /** What a row is, in a line: its tick is named by it ("Add Lisinopril 10 mg"). */
  summary: (values: Partial<Record<Key, string>>) => string;
  /** A line under one of a row's values: what follows from it, said so it is checked with it. */
  under?: (key: Key, values: Partial<Record<Key, string>>) => string | null;
  /** The badge on a row the group has under the same name, with something else said. */
  hereOther?: string;
  /** Under a row's name field while it is empty: what was read, and names to pick from. */
  picks?: (row: ReviewRow<Key>) => { said: string; label: string; names: readonly string[] } | null;
  /** Under a row: what saving it will do beyond its fields. */
  note?: (row: ReviewRow<Key>) => string | null;
  /** A warning on a row as its values stand, right under its name (an allergy it matches). It blocks nothing. */
  warn?: (values: Partial<Record<Key, string>>) => string | null;
  /** The line under the title, in place of how many were found: what these rows are and where they go. */
  lead?: string;
  /**
   * What a value in doubt is asked (`ReviewCompact`): what was read, and with `yes` the answer that takes it as
   * it stands, or as `value` where what was read can't be kept as it is. Without `yes` it can only be set right.
   * `picks`: what was read may be one of several (a number whose mark may be a decimal's or part thousands):
   * an answer each, which sets the values it names, in place of a yes.
   */
  ask?: (
    key: Key,
    values: Partial<Record<Key, string>>,
  ) => {
    said: string;
    yes?: string;
    value?: string;
    picks?: readonly { label: string; values: Partial<Record<Key, string>> }[];
  } | null;
  /** With it, the rows the group has already are folded into this one line at the list's foot. */
  hereMore?: (count: number) => string;
};

/**
 * The short form of a row, for rows that are a name and a number and come by the dozen: the tick, the name,
 * the value at the right as its record shows it, and one line under the name for the rest. A tap on the name or
 * the value opens its box in place; a tap on the rest opens the row's other values as the full form's lines.
 * The printed line shows only on a row in doubt or opened. A value in doubt carries a "?" and is asked about
 * (`ReviewWords.ask`).
 */
export type ReviewCompact<Key extends string> = {
  /** The value at the right. */
  value: Key;
  /** What stands beside the value as read: its unit. */
  beside: (values: Partial<Record<Key, string>>) => string;
  /** The word a reader looks for after it, in the value's weight: its flag's. */
  mark?: (values: Partial<Record<Key, string>>) => string;
  /** The row's other values in one line under the name ("Range 135 to 145"). */
  under: (values: Partial<Record<Key, string>>) => string | null;
};

/**
 * Rows under headings, as they will be saved: `of` is a row's heading's key, and the headings stand with the
 * greatest key first (days: the newest). One key on the page: no heading.
 */
export type ReviewGroups<Key extends string> = {
  of: (values: Partial<Record<Key, string>>) => string;
  title: (key: string) => string;
  count: (count: number) => string;
  /** A heading's "Tick all" is there from this many rows to tick. */
  tickFrom?: number;
};

/** What a save answers: done, or why not, and for which of the rows it was given. */
export type ReviewSaved = { ok: true } | { failed: string; row?: number };

/**
 * What a scanned page held, a row an entry, before anything is saved: a tick, each value read on a line of its
 * own, the printed lines it came from, and why a row isn't ticked. A tap on a value edits it right there, one
 * at a time; a row's fields with no value open together ("Add a detail", under its values). Save hands the ticked rows to
 * `save`, all or none; a refusal keeps every row as it stands. It knows no medication and no contact: `rules`
 * and `words` say what a row is.
 *
 * One of several checks walked in a row (Jot's "Check 3"): `step` says which in the title ("1 of 3"), `onSkip`
 * gives a Skip beside Cancel, and `keep` takes the rows as they stand when it is left unsaved (Cancel, Skip),
 * to open with again as `kept`; nothing is lost then, so leaving asks nothing.
 */
export function ScanReview<Key extends string>({
  found,
  fields,
  rules,
  words,
  accept,
  pages,
  one,
  compact,
  groups,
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
  pages?: { read: number; pages: number };
  /** The quick check of one record (`ReviewOne`): `found` is that one row. */
  one?: ReviewOne<Key>;
  compact?: ReviewCompact<Key>;
  groups?: ReviewGroups<Key>;
  step?: { at: number; of: number };
  /** The rows as an earlier look at this page left them: it opens with these. */
  kept?: readonly ReviewRow<Key>[];
  /** Left unsaved: the rows as they stand, for the caller to hold. */
  keep?: (rows: readonly ReviewRow<Key>[]) => void;
  /** `left`: the rows in doubt that stay unticked, so what is said after can say they weren't added. */
  /** `all`: every row of the page as it stands, the unticked too, for what a save needs to know of the page. */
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
  /** The short row whose other values are open. */
  const [detail, setDetail] = useState<number | null>(null);
  const [refused, setRefused] = useState<{ message: string; row?: number } | null>(null);
  /** The page's aside as the person waved it off, for its Undo. */
  const [waved, setWaved] = useState<Waved | null>(null);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const out = useRef(false);
  const titleId = useId();
  // One record is chosen by being there: its button adds it, once it has its name.
  const chosenOf = (now: readonly ReviewRow<Key>[]) =>
    one ? now.filter((row) => canTick(row, rules)) : tickedRows(now);
  const chosen = chosenOf(rows);
  // Rows nobody settled: a value or the name in doubt, or no name; unticked, and not here already. A row the
  // page lists as a past result, or one the person unticked, is nobody's question.
  const unsettled = (all: readonly ReviewRow<Key>[]) =>
    all.filter(
      (row) =>
        !row.ticked &&
        !row.unticked &&
        !row.here &&
        !row.twice &&
        (!row.values[rules.name] || row.unsure.length > 0 || row.doubt === "unsure"),
    ).length;
  // One record is added as it stands, its doubts marked at its values: none is left behind.
  const toCheck = one ? 0 : unsettled(rows);
  // What the group had as the review opened stays folded: a row doesn't jump as it is typed in.
  const folds = (row: ReviewRow<Key>) => !!words.hereMore && !!opened[row.id]?.here;
  const folded = rows.filter(folds);
  const allHere = rows.length > 0 && folded.length === rows.length;
  const keys = groups
    ? [...new Set(rows.filter((row) => !folds(row)).map((row) => groups.of(row.values)))]
    : [];
  const sections =
    groups && keys.length > 1
      ? keys
          .sort()
          .reverse()
          .map((key) => ({ key, rows: rows.filter((row) => !folds(row) && groups.of(row.values) === key) }))
      : [{ key: "", rows: rows.filter((row) => !folds(row)) }];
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
    const saved = await save(chosen, one ? 0 : unsettled(latest.current), latest.current).catch(
      (): ReviewSaved => ({
        failed: t("review.refused"),
      }),
    );
    out.current = false;
    setSaving(false);
    if ("ok" in saved) return onSaved(chosen.length);
    setRefused({ message: saved.failed, row: saved.row === undefined ? undefined : chosen[saved.row]?.id });
  };

  const item = (row: ReviewRow<Key>) => {
    const Item = compact ? CompactItem : ReviewItem;
    return (
      <Item
        key={row.id}
        row={row}
        fields={fields}
        rules={rules}
        words={words}
        one={one}
        compact={compact!}
        open={detail === row.id}
        onOpen={(open) => setDetail((now) => (open ? row.id : now === row.id ? null : now))}
        onSettle={(key) => setRows((now) => settleRow(now, row.id, key, rules))}
        editing={editing?.row === row.id ? editing.key : null}
        adding={adding?.row === row.id ? adding.keys : null}
        afterPress={press.after}
        error={refused?.row === row.id ? refused.message : undefined}
        onEditing={(key) => setEditing({ row: row.id, key })}
        onClosed={(key) => setEditing((now) => (now?.row === row.id && now.key === key ? null : now))}
        onAdding={(keys) =>
          setAdding((now) => (keys ? { row: row.id, keys } : now?.row === row.id ? null : now))
        }
        onTick={() => {
          // A tick given or taken by hand is the person's: the aside's Undo leaves it.
          setWaved((now) => touchedSince(now, [row.id]));
          setRows((now) => tickRow(now, row.id, rules));
        }}
        onEdit={(key, value, was) =>
          setRows((now) =>
            // What a box kept as it was left gives way to a value set since (a picked name).
            was !== undefined && (now.find((one) => one.id === row.id)?.values[key] ?? "") !== was
              ? now
              : editRow(now, row.id, key, value, rules, accept),
          )
        }
      />
    );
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
            {one?.line ?? words.lead ?? t("review.found", { count: rows.length })}
            {pages && ` ${t("firstPages", pages)}`}
          </p>
        </div>
        <div className="min-h-0 grow overflow-y-auto px-4">
          {!one && <ReviewHeld kind="state" lines={heldLines(found, "state")} />}
          {!one && <ReviewHeld kind="unread" lines={heldLines(found, "unread")} />}
          {!one && heldForOrder(found) && <ReviewHeld kind="order" />}
          {!one && (
            <ReviewAside
              lines={waved?.lines ?? asideLines(found, rows)}
              waved={!!waved}
              disabled={saving}
              onNone={() => {
                // A box still open keeps what it holds first.
                flushSync(press.settle);
                const next = waveAside(found, latest.current, rules);
                setRows(next.rows);
                setWaved(next.waved);
              }}
              onUndo={() => {
                flushSync(press.settle);
                if (waved) setRows((now) => unwaveAside(now, waved));
                setWaved(null);
              }}
            />
          )}
          {sections.map((section) => (
            <section key={section.key} data-scan-group={sections.length > 1 ? section.key : undefined}>
              {groups && sections.length > 1 && (
                <h3 className="bg-base-200 -mx-4 flex items-baseline justify-between gap-2 px-4 py-2 font-semibold">
                  {groups.title(section.key)}
                  <span className="text-muted text-sm font-normal">{groups.count(section.rows.length)}</span>
                </h3>
              )}
              <ul className="divide-base-300 divide-y">
                {section.rows.map(item)}
                {/* The last thing under the rows it takes: reaching it means having passed every one of them. */}
                {!one && (
                  <TickAll
                    rows={section.rows}
                    rules={rules}
                    // Under a heading the rows are few.
                    from={sections.length > 1 ? groups?.tickFrom : undefined}
                    disabled={saving}
                    onTick={(ids, on) => {
                      // The box in hand keeps its value first. The button was drawn before that: of the rows it
                      // named, only those still clear are ticked (one left nameless, or now a twin, is not).
                      flushSync(press.settle);
                      const named = latest.current.filter((row) => ids.includes(row.id));
                      const taken = on ? (tickAllOf(named, rules, 1)?.ids ?? []) : ids;
                      setWaved((now) => touchedSince(now, taken));
                      setRows((now) => tickRows(now, taken, on));
                      return taken;
                    }}
                  />
                )}
              </ul>
            </section>
          ))}
          {folded.length > 0 && words.hereMore && (
            <details className="border-base-300 border-t py-2" open={allHere || undefined} data-scan-here="">
              <summary className="text-muted min-h-11 cursor-pointer py-2.5 text-sm">
                {words.hereMore(folded.length)}
              </summary>
              <ul className="divide-base-300 divide-y">{folded.map(item)}</ul>
            </details>
          )}
        </div>
        <div className="space-y-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Message tone="error">{refused && refused.row === undefined ? refused.message : ""}</Message>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {one?.more && (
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
            {toCheck > 0 && (
              <Badge tone="warning" className="me-auto" data-scan-to-check={String(toCheck)}>
                {t("review.toCheck", { count: toCheck })}
              </Badge>
            )}
            {/* Every row here already: there is nothing to add, and the one button says so. */}
            {!(allHere && !chosen.length) && (
              <Button disabled={saving} onClick={cancel}>
                {t("cancel")}
              </Button>
            )}
            {onSkip && (
              <Button disabled={saving} data-scan-skip="" onClick={skip}>
                {t("review.skip")}
              </Button>
            )}
            <Button
              variant="primary"
              disabled={!chosen.length && !allHere}
              busy={saving}
              data-scan-save=""
              onClick={() => (chosen.length ? void submit() : cancel())}
            >
              {chosen.length ? words.add(chosen.length) : t(allHere ? "review.done" : "review.save")}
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

/**
 * "Tick all", under the rows it takes: plain, for the one primary is Add. A long run of right rows is one tap,
 * not one each; it says how many it leaves for a look, and becomes "Untick all" for the rows it ticked, while
 * they all still are.
 */
function TickAll<Key extends string>({
  rows,
  rules,
  from,
  disabled,
  onTick,
}: {
  rows: readonly ReviewRow<Key>[];
  rules: ReviewRules<Key>;
  from?: number;
  disabled: boolean;
  /** Ticks or unticks these rows, and gives back the ones it did: fewer, where a box still open changed one. */
  onTick: (ids: readonly number[], on: boolean) => readonly number[];
}) {
  const t = useText(scanText);
  const all = tickAllOf(rows, rules, from);
  const [tickedAll, setTickedAll] = useState<readonly number[] | null>(null);
  const undo = tickedAll?.every((id) => rows.find((row) => row.id === id)?.ticked) ? tickedAll : null;
  if (!undo && !all) return null;
  return (
    <li className="py-3">
      <Button
        icon={CheckCheck}
        disabled={disabled}
        className="w-full"
        data-scan-tick-all={undo ? "off" : "on"}
        onClick={() => {
          const ids = undo ?? all?.ids ?? [];
          const taken = onTick(ids, !undo);
          setTickedAll(undo ? null : taken);
        }}
      >
        {undo
          ? t("review.untickAll")
          : all &&
            `${t("review.tickAll", { n: all.ids.length })}${
              all.look ? ` · ${t("review.needLook", { count: all.look })}` : ""
            }`}
      </Button>
    </li>
  );
}

const HERE_BADGE = (here: Here, t: (key: "review.here") => string, other?: string) =>
  here === "other" && other ? other : t("review.here");

/** A label's column and its value's: one width down a row, so the values line up. */
const LINE = "grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2";
/** A value as a line to tap: the whole line is the button, the pencil its sign. */
const TAP =
  "rounded-field motion-colors hover:bg-base-200 active:bg-base-300 -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start gap-2 px-2 py-2.5 text-start";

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

/** What either form of a row is given. */
type ItemProps<Key extends string> = {
  row: ReviewRow<Key>;
  fields: readonly ReviewField<Key>[];
  rules: ReviewRules<Key>;
  words: ReviewWords<Key>;
  one?: ReviewOne<Key>;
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
  onTick: () => void;
  /** `was`: the value a left box started from; its keeping counts only while the row still holds that. */
  onEdit: (key: Key, value: string, was?: string) => void;
  /** The short form's: what it shows, whether its other values are open, and a value in doubt taken as read. */
  compact: ReviewCompact<Key>;
  open: boolean;
  onOpen: (open: boolean) => void;
  onSettle: (key: Key) => void;
};

function ReviewItem<Key extends string>({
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
  onTick,
  onEdit,
}: ItemProps<Key>) {
  const t = useText(scanText);
  const name = words.summary(row.values);
  const tickable = canTick(row, rules);
  // A page's row offers names only while it has none; one record's also while its name is typed over.
  const picks = !tickable || one ? words.picks?.(row) : null;
  const badges: { id: string; tone: "neutral" | "warning"; text: ReactNode }[] = [
    ...(row.here && !one
      ? [{ id: "here", tone: "neutral" as const, text: HERE_BADGE(row.here, t, words.hereOther) }]
      : []),
    ...(row.twice ? [{ id: "twice", tone: "neutral" as const, text: t("review.twice") }] : []),
    ...(row.doubt === "stopped"
      ? [{ id: "stopped", tone: "neutral" as const, text: t("review.stopped") }]
      : []),
    ...(!tickable ? [{ id: "noName", tone: "warning" as const, text: t("review.noName") }] : []),
    // One record's doubts stand at their values, each with its "?".
    ...(tickable && !one && (row.unsure.length || row.doubt === "unsure")
      ? [{ id: "check", tone: "warning" as const, text: t("review.check") }]
      : []),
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
  // One record's values in two sections, sorted once as it opens: what was read clearly, then what to check
  // (a value in doubt, a name on no list or not read). An answered value stays where it is: nothing moves
  // under the thumb.
  const [asks] = useState(
    () =>
      new Set<Key>(
        one
          ? [...row.unsure.filter((key) => row.values[key]), ...(!tickable || picks ? [rules.name] : [])]
          : [],
      ),
  );
  const [unfolded, setUnfolded] = useState(false);
  const nameAsked = !tickable || !!picks || row.unsure.includes(rules.name);
  // Folded: one record's lesser values that nothing asks of.
  const tucked = (field: ReviewField<Key>) =>
    !!one && !!field.folded && !asks.has(field.key) && !adding?.includes(field.key);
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
  const headed = !!one && right > 0 && checks > 0;
  const nameLine =
    named &&
    // A row with no name is set right without a tap: its name is a box already.
    // One record's name on no list is a box too, with the names to pick under it.
    (editing === named.key || !tickable || (one && picks) ? (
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
          {words.under?.(named.key, row.values) && (
            <span className="text-muted block text-sm wrap-anywhere" data-scan-under="">
              {words.under(named.key, row.values)}
            </span>
          )}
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
      {/* The tick is its own target, apart from the values: a tap on a name edits it and ticks nothing. */}
      {!one && (
        <label className="-ms-2.5 -mt-0.5 grid size-11 shrink-0 place-items-center">
          <input
            type="checkbox"
            className="checkbox"
            aria-label={t("review.tick", { name: name || t("review.unnamed") })}
            checked={row.ticked}
            disabled={!tickable}
            onChange={onTick}
          />
        </label>
      )}
      <div className="min-w-0 grow space-y-2">
        {one && row.here && (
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
          {folded.length > 0 && one && (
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
          <span>{one?.source ?? t("review.source")}</span>{" "}
          <span className="whitespace-pre-line">{row.source}</span>
        </p>
        <Message tone="error">{error ?? ""}</Message>
      </div>
    </li>
  );
}

/** A value as a word to tap, in the short row: as tall as a touch needs, no wider than what it says. */
const WORD =
  "rounded-field motion-colors hover:bg-base-200 active:bg-base-300 flex min-h-11 items-center gap-1 px-1.5 text-start";

/** The mark of a value read but not surely: on the value itself, never a tick's green. */
const Doubt = () => <CircleQuestionMark aria-hidden="true" className="text-warning size-4 shrink-0" />;

/** The short form of a row (`ReviewCompact`). */
function CompactItem<Key extends string>({
  row,
  fields,
  rules,
  words,
  compact,
  open,
  editing,
  adding,
  afterPress,
  error,
  onOpen,
  onSettle,
  onEditing,
  onClosed,
  onAdding,
  onTick,
  onEdit,
}: ItemProps<Key>) {
  const t = useText(scanText);
  const tickable = canTick(row, rules);
  const picks = !tickable ? words.picks?.(row) : null;
  const shown = fields.filter((field) => field.shows?.(row.values) ?? true);
  const labelOf = (field: ReviewField<Key>) =>
    typeof field.label === "string" ? field.label : field.label(row.values);
  const named = shown.find((field) => field.key === rules.name);
  const valued = shown.find((field) => field.key === compact.value);
  const rest = shown.filter((field) => field.key !== rules.name && field.key !== compact.value);
  const inRest = (key: Key | null | undefined) => rest.some((field) => field.key === key);
  // The first value in doubt is the one asked about; answered, the next is.
  const asked = shown.find((field) => row.unsure.includes(field.key));
  const ask = asked ? words.ask?.(asked.key, row.values) : null;
  const doubted = (field: ReviewField<Key>) => row.unsure.includes(field.key);
  const lines = open || inRest(editing) || !!adding;
  const inDoubt = !tickable || row.unsure.length > 0 || row.doubt === "unsure";
  const badges: { id: string; tone: "neutral" | "warning"; text: ReactNode }[] = [
    ...(row.here
      ? [{ id: "here", tone: "neutral" as const, text: HERE_BADGE(row.here, t, words.hereOther) }]
      : []),
    ...(row.twice ? [{ id: "twice", tone: "neutral" as const, text: t("review.twice") }] : []),
    ...(row.doubt === "stopped"
      ? [{ id: "stopped", tone: "neutral" as const, text: t("review.stopped") }]
      : []),
    ...(!tickable ? [{ id: "noName", tone: "warning" as const, text: t("review.noName") }] : []),
    // Where a "?" stands on a value, it says what to check: the badge is for a doubt with no value to point at.
    ...(tickable && row.doubt === "unsure" && !asked
      ? [{ id: "check", tone: "warning" as const, text: t("review.check") }]
      : []),
  ];
  const note = words.note?.(row);
  const beside = compact.beside(row.values);
  const mark = compact.mark?.(row.values) ?? "";
  const under = compact.under(row.values);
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
  /** A value's words for a screen reader: what a tap does, and that it is in doubt. */
  const called = (field: ReviewField<Key>) =>
    `${t("review.editValue", { label: labelOf(field), value: saidIn(field, row.values) })}${
      doubted(field) ? `. ${labelOf(field)}: ${t("review.inDoubt")}` : ""
    }`;
  const fix = (key: Key) => {
    if (inRest(key)) onOpen(true);
    onEditing(key);
  };
  return (
    <li
      className="flex items-start gap-1 py-1"
      data-scan-row={row.ticked ? "ticked" : "unticked"}
      data-scan-form="compact"
    >
      <label className="-ms-2.5 grid size-11 shrink-0 place-items-center">
        <input
          type="checkbox"
          className="checkbox"
          aria-label={t("review.tick", { name: words.summary(row.values) || t("review.unnamed") })}
          checked={row.ticked}
          disabled={!tickable}
          onChange={onTick}
        />
      </label>
      <div className="min-w-0 grow">
        <div className="flex items-start gap-x-1">
          <div className="min-w-0 grow">
            {named &&
              (editing === named.key || !tickable ? (
                <div className="space-y-2 py-1">
                  {box(named, tickable, true)}
                  {picks && <NamePicks {...picks} onPick={(near) => onEdit(named.key, near)} />}
                </div>
              ) : (
                <button
                  type="button"
                  className={`${WORD} -ms-1.5 max-w-full`}
                  aria-label={called(named)}
                  data-scan-value={named.key}
                  onClick={() => onEditing(named.key)}
                >
                  {doubted(named) && <Doubt />}
                  <span className="min-w-0 font-medium wrap-break-word">{saidIn(named, row.values)}</span>
                </button>
              ))}
          </div>
          {valued &&
            (editing === valued.key || !row.values[valued.key] ? (
              <div className="w-20 shrink-0 py-1" data-scan-row-field={valued.key}>
                {box(valued, editing === valued.key, true)}
              </div>
            ) : (
              <button
                type="button"
                className={`${WORD} max-w-[55%] shrink-0`}
                aria-label={called(valued)}
                data-scan-value={valued.key}
                onClick={() => onEditing(valued.key)}
              >
                {doubted(valued) && <Doubt />}
                <span className="min-w-0 text-lg font-semibold wrap-anywhere">
                  {saidIn(valued, row.values)}
                </span>
              </button>
            ))}
          {(beside || mark) && (
            <button
              type="button"
              className={`${WORD} -me-1.5 max-w-[40%] shrink-0`}
              aria-expanded={lines}
              data-scan-beside=""
              onClick={() => onOpen(!open)}
            >
              <span className="min-w-0 wrap-anywhere">
                {beside}
                {mark && <span className={`font-semibold ${beside ? "ms-2" : ""}`}>{mark}</span>}
              </span>
            </button>
          )}
        </div>
        {/* The rest in a line: a tap opens each of them on a line of its own, to fix. */}
        {!lines && (
          <button
            type="button"
            className="text-muted hover:text-base-content motion-colors -mt-3 flex min-h-7 w-full items-center gap-1 text-start text-sm"
            aria-expanded={false}
            data-scan-rest=""
            onClick={() => onOpen(true)}
          >
            {rest.some(doubted) && <Doubt />}
            <span className="min-w-0 wrap-anywhere">{under ?? t("review.addDetail")}</span>
          </button>
        )}
        {lines && (
          <div className="pb-1">
            <ValueLines
              row={row}
              fields={rest}
              words={words}
              editing={editing}
              adding={adding}
              afterPress={afterPress}
              box={box}
              onEditing={onEditing}
              onAdding={onAdding}
            />
            <AddDetail row={row} fields={rest} adding={adding} onAdding={onAdding} />
          </div>
        )}
        {asked && ask && editing !== asked.key && (
          <div className="space-y-1 pb-2 text-sm" data-scan-ask={asked.key}>
            <p>{ask.said}</p>
            {/* The answers start on a line of their own, whatever the question's length. */}
            <p className="flex flex-wrap gap-2">
              {ask.picks?.map((pick) => (
                <Button
                  key={pick.label}
                  size="sm"
                  variant="outlined"
                  data-scan-pick=""
                  onClick={() => {
                    for (const [key, value] of Object.entries(pick.values) as [Key, string][])
                      onEdit(key, value);
                  }}
                >
                  {pick.label}
                </Button>
              ))}
              {ask.yes && !ask.picks?.length && (
                <Button
                  size="sm"
                  variant="outlined"
                  data-scan-yes=""
                  onClick={() =>
                    ask.value === undefined ? onSettle(asked.key) : onEdit(asked.key, ask.value)
                  }
                >
                  {ask.yes}
                </Button>
              )}
              <Button size="sm" variant="outlined" data-scan-fix="" onClick={() => fix(asked.key)}>
                {t("review.fix")}
              </Button>
            </p>
          </div>
        )}
        {badges.length > 0 && (
          <p className="flex flex-wrap gap-1.5 pb-2">
            {badges.map(({ id, tone, text }) => (
              <Badge key={id} tone={tone} data-scan-badge={id}>
                {text}
              </Badge>
            ))}
          </p>
        )}
        {note && (
          <p className="pb-1 text-sm" data-scan-note="">
            {note}
          </p>
        )}
        {(inDoubt || lines) && (
          <p className="text-muted pb-2 text-sm" data-scan-source="">
            <span>{t("review.source")}</span> <span className="whitespace-pre-line">{row.source}</span>
          </p>
        )}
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
  ItemProps<Key>,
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
}: Pick<ItemProps<Key>, "row" | "fields" | "adding" | "onAdding">) {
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

/** A field's value as it is said: a choice by its label. */
const saidIn = <Key extends string>(field: ReviewField<Key>, values: Partial<Record<Key, string>>) => {
  const value = values[field.key] ?? "";
  return field.options?.find((option) => option.value === value)?.label ?? field.say?.(value) ?? value;
};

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
