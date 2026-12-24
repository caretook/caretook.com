import type { ScanRow } from "@caretook/data/domain";
import type { ReactNode } from "react";
import type { Here, ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";

import { scan as scanText } from "@caretook/data/i18n";
import { CheckCheck, CircleQuestionMark, Pencil, Plus } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Badge, Button, ConfirmDialog, Field, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import {
  canTick,
  editRow,
  isTouched,
  lookOrder,
  reviewRows,
  settleRow,
  tickAllOf,
  tickedRows,
  tickRow,
  tickRows,
} from "~/lib/scan/reviewRows";
import { NamePicks } from "./NamePicks";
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
  /** The line under the title, in place of how many were found: what these rows are and where they go. */
  lead?: string;
  /**
   * What a value in doubt is asked (`ReviewCompact`): what was read, and with `yes` the answer that takes it as
   * it stands, or as `value` where what was read can't be kept as it is. Without `yes` it can only be set right.
   */
  ask?: (
    key: Key,
    values: Partial<Record<Key, string>>,
  ) => { said: string; yes?: string; value?: string } | null;
  /** Why rows with no doubt of their own open unticked, said once over them ("From a list of past results…"). */
  reason?: string;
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
  compact?: ReviewCompact<Key>;
  groups?: ReviewGroups<Key>;
  step?: { at: number; of: number };
  /** The rows as an earlier look at this page left them: it opens with these. */
  kept?: readonly ReviewRow<Key>[];
  /** Left unsaved: the rows as they stand, for the caller to hold. */
  keep?: (rows: readonly ReviewRow<Key>[]) => void;
  /** `left`: the rows in doubt that stay unticked, so what is said after can say they weren't added. */
  save: (rows: readonly ReviewRow<Key>[], left: number) => Promise<ReviewSaved>;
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
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const out = useRef(false);
  const titleId = useId();
  const chosen = tickedRows(rows);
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
  const toCheck = unsettled(rows);
  // What the group had as the review opened stays folded: a row doesn't jump as it is typed in.
  const folds = (row: ReviewRow<Key>) => !!words.hereMore && !!opened[row.id]?.here;
  const folded = rows.filter(folds);
  const allHere = rows.length > 0 && folded.length === rows.length;
  // The order of looking is fixed as the review opens: what opens ticked first, then what opens unticked,
  // those with no doubt of their own before those with one. An answered row stays where it is.
  const [order] = useState(() => {
    const shown = opened.filter((row) => !folds(row));
    return lookOrder(shown, rules);
  });
  const byId = (ids: readonly number[]) => ids.flatMap((id) => rows.find((row) => row.id === id) ?? []);
  const [sure, plain, doubted] = [byId(order.ticked), byId(order.plain), byId(order.doubted)];
  const keys = groups
    ? [...new Set(rows.filter((row) => !folds(row)).map((row) => groups.of(row.values)))]
    : [];
  // What opens ticked stands as it will be saved: under its headings, the greatest key first.
  const sections =
    groups && keys.length > 1
      ? keys
          .sort()
          .reverse()
          .map((key) => ({ key, rows: sure.filter((row) => groups.of(row.values) === key) }))
          .filter((section) => section.rows.length > 0)
      : [{ key: "", rows: sure }];
  const unticked = [...plain, ...doubted];
  /** A row away from its heading says which it is under. */
  const tagOf = (row: ReviewRow<Key>) =>
    groups && keys.length > 1 ? groups.title(groups.of(row.values)) : null;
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
    const chosen = tickedRows(latest.current);
    if (out.current || !chosen.length) return;
    out.current = true;
    setSaving(true);
    setRefused(null);
    const saved = await save(chosen, unsettled(latest.current)).catch((): ReviewSaved => ({
      failed: t("review.refused"),
    }));
    out.current = false;
    setSaving(false);
    if ("ok" in saved) return onSaved(chosen.length);
    setRefused({ message: saved.failed, row: saved.row === undefined ? undefined : chosen[saved.row]?.id });
  };

  const item = (row: ReviewRow<Key>, tag: string | null = null) => {
    const Item = compact ? CompactItem : ReviewItem;
    return (
      <Item
        key={row.id}
        row={row}
        fields={fields}
        rules={rules}
        words={words}
        compact={compact!}
        tag={tag}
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
        onTick={() => setRows((now) => tickRow(now, row.id, rules))}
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
            {words.lead ?? t("review.found", { count: rows.length })}
            {pages && ` ${t("firstPages", pages)}`}
          </p>
        </div>
        <div className="min-h-0 grow overflow-y-auto px-4">
          {sure.length > 0 && unticked.length > 0 && (
            <h3 className="pt-2 pb-1 font-semibold" data-scan-part="ticked">
              {t("review.ticked", { count: sure.filter((row) => row.ticked).length })}
            </h3>
          )}
          {sections.map((section) => (
            <section key={section.key} data-scan-group={groups && keys.length > 1 ? section.key : undefined}>
              {groups && keys.length > 1 && (
                <h4 className="bg-base-200 -mx-4 flex items-baseline justify-between gap-2 px-4 py-2 font-semibold">
                  {groups.title(section.key)}
                  <span className="text-muted text-sm font-normal">{groups.count(section.rows.length)}</span>
                </h4>
              )}
              <ul className="divide-base-300 divide-y">{section.rows.map((row) => item(row))}</ul>
            </section>
          ))}
          {unticked.length > 0 && (
            <section data-scan-part="unticked">
              <h3
                className={`pb-1 font-semibold ${sure.length ? "border-base-300 mt-2 border-t pt-4" : "pt-2"}`}
              >
                {t("review.unticked", { count: unticked.filter((row) => !row.ticked).length })}
              </h3>
              {plain.length > 0 && words.reason && (
                <p className="text-muted pb-1 text-sm" data-scan-reason="">
                  {words.reason}
                </p>
              )}
              <ul className="divide-base-300 divide-y">
                {plain.map((row) => item(row, tagOf(row)))}
                {/* The last thing under the rows it takes: reaching it means having passed every one of them.
                    It never takes a row with a doubt of its own. */}
                <TickAll
                  rows={plain}
                  rules={rules}
                  disabled={saving}
                  onTick={(ids, on) => {
                    flushSync(press.settle);
                    setRows((now) => tickRows(now, ids, on));
                  }}
                />
                {doubted.map((row) => item(row, tagOf(row)))}
              </ul>
            </section>
          )}
          {folded.length > 0 && words.hereMore && (
            <details className="border-base-300 border-t py-2" open={allHere || undefined} data-scan-here="">
              <summary className="text-muted min-h-11 cursor-pointer py-2.5 text-sm">
                {words.hereMore(folded.length)}
              </summary>
              <ul className="divide-base-300 divide-y">{folded.map((row) => item(row))}</ul>
            </details>
          )}
        </div>
        <div className="space-y-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Message tone="error">{refused && refused.row === undefined ? refused.message : ""}</Message>
          <div className="flex flex-wrap items-center justify-end gap-2">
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
  disabled,
  onTick,
}: {
  rows: readonly ReviewRow<Key>[];
  rules: ReviewRules<Key>;
  disabled: boolean;
  onTick: (ids: readonly number[], on: boolean) => void;
}) {
  const t = useText(scanText);
  const all = tickAllOf(rows, rules);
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
          onTick(ids, !undo);
          setTickedAll(undo ? null : ids);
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
  /** The heading a row stands away from (its date), said on the row. */
  tag: string | null;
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
  editing,
  adding,
  afterPress,
  error,
  tag,
  onEditing,
  onClosed,
  onAdding,
  onTick,
  onEdit,
}: ItemProps<Key>) {
  const t = useText(scanText);
  const name = words.summary(row.values);
  const tickable = canTick(row, rules);
  const picks = !tickable ? words.picks?.(row) : null;
  const badges: { id: string; tone: "neutral" | "warning"; text: ReactNode }[] = [
    ...(row.here
      ? [{ id: "here", tone: "neutral" as const, text: HERE_BADGE(row.here, t, words.hereOther) }]
      : []),
    ...(row.twice ? [{ id: "twice", tone: "neutral" as const, text: t("review.twice") }] : []),
    ...(row.doubt === "stopped"
      ? [{ id: "stopped", tone: "neutral" as const, text: t("review.stopped") }]
      : []),
    ...(!tickable ? [{ id: "noName", tone: "warning" as const, text: t("review.noName") }] : []),
    ...(tickable && (row.unsure.length || row.doubt === "unsure")
      ? [{ id: "check", tone: "warning" as const, text: t("review.check") }]
      : []),
  ];
  const note = words.note?.(row);
  const shown = fields.filter((field) => field.shows?.(row.values) ?? true);
  const labelOf = (field: ReviewField<Key>) =>
    typeof field.label === "string" ? field.label : field.label(row.values);
  const saidOf = (field: ReviewField<Key>) => saidIn(field, row.values);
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
  return (
    <li className="flex items-start gap-2 py-3" data-scan-row={row.ticked ? "ticked" : "unticked"}>
      {/* The tick is its own target, apart from the values: a tap on a name edits it and ticks nothing. */}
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
      <div className="min-w-0 grow space-y-2">
        {/* The value lines stand one on the other, each as tall as a touch needs and no taller. */}
        <div>
          {named &&
            // A row with no name is set right without a tap: its name is a box already.
            (editing === named.key || !tickable ? (
              <div className="space-y-2 pb-2">
                {box(named, tickable, true)}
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
                <span className="min-w-0 grow font-medium wrap-anywhere">{saidOf(named)}</span>
                <Pencil aria-hidden="true" className="text-muted mt-1 size-3.5 shrink-0" />
              </button>
            ))}
          <RowLines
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
        {tag && (
          <p className="text-muted text-sm" data-scan-tag="">
            {tag}
          </p>
        )}
        {note && (
          <p className="text-sm" data-scan-note="">
            {note}
          </p>
        )}
        <p className="text-muted text-sm" data-scan-source="">
          <span>{t("review.source")}</span> <span className="whitespace-pre-line">{row.source}</span>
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
  tag,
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
  const resting = !!tag || !!under;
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
        {/* The rest in a line, a row's day first where it stands away from its heading: a tap opens each of them
            on a line of its own, to fix. With nothing to say the line isn't there, and the unit opens them. */}
        {!lines && (resting || !(beside || mark)) && (
          <button
            type="button"
            className="text-muted hover:text-base-content motion-colors -mt-3 flex min-h-7 w-full items-center gap-1 text-start text-sm"
            aria-expanded={false}
            data-scan-rest=""
            onClick={() => onOpen(true)}
          >
            {/* The "?" stands right before what is in doubt, never before the row's day. */}
            {tag && (
              <span className="shrink-0" data-scan-tag="">
                {tag}
                {under ? " ·" : ""}
              </span>
            )}
            {rest.some(doubted) && <Doubt />}
            {(under || !tag) && (
              <span className="min-w-0 wrap-anywhere">{under || t("review.addDetail")}</span>
            )}
          </button>
        )}
        {lines && (
          <div className="pb-1">
            {tag && (
              <p className="text-muted -mt-2 pb-1 text-sm" data-scan-tag="">
                {tag}
              </p>
            )}
            <RowLines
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
          </div>
        )}
        {asked && ask && editing !== asked.key && (
          <div className="space-y-1 pb-2 text-sm" data-scan-ask={asked.key}>
            <p>{ask.said}</p>
            {/* The answers start on a line of their own, whatever the question's length. */}
            <p className="flex flex-wrap gap-2">
              {ask.yes && (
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

/** A row's values other than its name, one on a line: a tap opens a value's box where it stood. */
function RowLines<Key extends string>({
  row,
  fields,
  words,
  editing,
  adding,
  afterPress,
  box,
  onEditing,
  onAdding,
}: Pick<
  ItemProps<Key>,
  "row" | "fields" | "words" | "editing" | "adding" | "afterPress" | "onEditing" | "onAdding"
> & {
  box: (field: ReviewField<Key>, typing: boolean) => ReactNode;
}) {
  const t = useText(scanText);
  const labelOf = (field: ReviewField<Key>) =>
    typeof field.label === "string" ? field.label : field.label(row.values);
  const saidOf = (field: ReviewField<Key>) => saidIn(field, row.values);
  const missing = fields.filter((field) => !row.values[field.key] && !adding?.includes(field.key));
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
                    <span className="wrap-anywhere whitespace-pre-line">{saidOf(field)}</span>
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
      {/* Each value the page didn't give is offered by its own name: a tap opens that one's box, with the cursor
          in it. Tapping another keeps the boxes already open. */}
      {missing.length > 0 && (
        <p className="-ms-2 flex flex-wrap gap-x-1" data-scan-blank="">
          {missing.map((field) => (
            <Button
              key={field.key}
              variant="ghost"
              size="sm"
              icon={Plus}
              aria-label={t("review.addField", { label: labelOf(field) })}
              data-scan-add={field.key}
              onClick={() => onAdding([field.key, ...(adding ?? [])])}
            >
              {labelOf(field)}
            </Button>
          ))}
        </p>
      )}
    </>
  );
}

/** A field's value as it is said: a choice by its label. */
const saidIn = <Key extends string>(field: ReviewField<Key>, values: Partial<Record<Key, string>>) => {
  const value = values[field.key] ?? "";
  return field.options?.find((option) => option.value === value)?.label ?? value;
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
  /** A choice's last change came by a key. */
  const keyed = useRef(false);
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
              // A pick by tap or click is the answer. One by a key may be on its way to another: the box stays
              // until it is left, or Enter.
              if (!keyed.current) after(onClose);
            }}
            onBlur={() => after(onClose)}
            onPointerDown={() => (keyed.current = false)}
            onKeyDown={(e) => {
              keyed.current = true;
              if (e.key === "Enter") e.currentTarget.blur();
              keys(e);
            }}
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
