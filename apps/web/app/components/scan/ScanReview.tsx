import type { ScanRow } from "@caretook/data/domain";
import type { ReactNode } from "react";
import type { Here, ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";

import { scan as scanText } from "@caretook/data/i18n";
import { Pencil } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Badge, Button, CheckField, ConfirmDialog, Field, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { canTick, editRow, isTouched, reviewRows, tickedRows, tickRow } from "~/lib/scan/reviewRows";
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
  /** A row's first line: what it is. */
  summary: (values: Partial<Record<Key, string>>) => string;
  /** Its second line, when it has more to say. */
  detail?: (values: Partial<Record<Key, string>>) => string | null;
  /** The badge on a row the group has under the same name, with something else said. */
  hereOther?: string;
  /** Under a row's name field while it is empty: what was read, and names to pick from. */
  picks?: (row: ReviewRow<Key>) => { said: string; label: string; names: readonly string[] } | null;
  /** Under a row: what saving it will do beyond its fields. */
  note?: (row: ReviewRow<Key>) => string | null;
};

/** What a save answers: done, or why not, and for which of the rows it was given. */
export type ReviewSaved = { ok: true } | { failed: string; row?: number };

/**
 * What a scanned page held, a row an entry, before anything is saved: a tick, what was read, the printed lines
 * it came from, and why a row isn't ticked. A row opens in place to its fields. Save hands the ticked rows to
 * `save`, all or none; a refusal keeps every row as it stands. It knows no medication and no contact: `rules`
 * and `words` say what a row is.
 */
export function ScanReview<Key extends string>({
  found,
  unread = [],
  fields,
  rules,
  words,
  accept,
  pages,
  save,
  onSaved,
  onCancel,
}: {
  found: readonly ScanRow<Key>[];
  /** Printed lines that went into no row: said once over the rows, so none is dropped unseen. */
  unread?: readonly string[];
  fields: readonly ReviewField<Key>[];
  rules: ReviewRules<Key>;
  words: ReviewWords<Key>;
  /** A typed value as it is kept: cut to its field's limit. */
  accept?: (key: Key, value: string) => string;
  pages?: { read: number; pages: number };
  save: (rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>;
  onSaved: (count: number) => void;
  onCancel: () => void;
}) {
  const t = useText(scanText);
  const [opened] = useState(() => reviewRows(found, rules));
  const [rows, setRows] = useState(opened);
  const [open, setOpen] = useState<number | null>(null);
  const [refused, setRefused] = useState<{ message: string; row?: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const out = useRef(false);
  const titleId = useId();
  const chosen = tickedRows(rows);

  // Never while a save is on its way: Escape and the phone's Back reach this too, and the write would finish.
  const cancel = () => {
    if (out.current) return;
    if (isTouched(rows, opened)) setLeaving(true);
    else onCancel();
  };
  const submit = async () => {
    if (out.current || !chosen.length) return;
    out.current = true;
    setSaving(true);
    setRefused(null);
    const saved = await save(chosen).catch((): ReviewSaved => ({ failed: t("review.refused") }));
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
          </h2>
          <p className="text-muted text-sm">
            {t("review.found", { count: rows.length })}
            {pages && ` ${t("firstPages", pages)}`}
          </p>
        </div>
        {unread.length > 0 && (
          <div className="text-muted px-4 pb-2 text-sm" data-scan-unread="">
            <p>{t("review.unread", { count: unread.length })}</p>
            <ul className="mt-1 max-h-24 list-inside list-disc overflow-y-auto">
              {unread.map((line, at) => (
                <li key={at}>{line}</li>
              ))}
            </ul>
          </div>
        )}
        <ul className="divide-base-300 min-h-0 grow divide-y overflow-y-auto px-4">
          {rows.map((row) => (
            <ReviewItem
              key={row.id}
              row={row}
              fields={fields}
              rules={rules}
              words={words}
              open={open === row.id}
              error={refused?.row === row.id ? refused.message : undefined}
              onOpen={(yes) => setOpen(yes ? row.id : null)}
              onTick={() => setRows((now) => tickRow(now, row.id, rules))}
              onEdit={(key, value) => setRows((now) => editRow(now, row.id, key, value, rules, accept))}
            />
          ))}
        </ul>
        <div className="space-y-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Message tone="error">{refused && refused.row === undefined ? refused.message : ""}</Message>
          <div className="flex justify-end gap-2">
            <Button disabled={saving} onClick={cancel}>
              {t("cancel")}
            </Button>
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

const HERE_BADGE = (here: Here, t: (key: "review.here") => string, other?: string) =>
  here === "other" && other ? other : t("review.here");

function ReviewItem<Key extends string>({
  row,
  fields,
  rules,
  words,
  open,
  error,
  onOpen,
  onTick,
  onEdit,
}: {
  row: ReviewRow<Key>;
  fields: readonly ReviewField<Key>[];
  rules: ReviewRules<Key>;
  words: ReviewWords<Key>;
  open: boolean;
  error?: string;
  onOpen: (open: boolean) => void;
  onTick: () => void;
  onEdit: (key: Key, value: string) => void;
}) {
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
  return (
    <li className="space-y-2 py-3" data-scan-row={row.ticked ? "ticked" : "unticked"}>
      <div className="flex items-start gap-2">
        <CheckField
          className="min-w-0 grow"
          label={<span className="font-medium wrap-anywhere">{name || t("review.unnamed")}</span>}
          help={words.detail?.(row.values) ?? undefined}
          checked={row.ticked}
          disabled={!tickable}
          onChange={onTick}
        />
        <Button
          size="sm"
          icon={Pencil}
          expanded={open}
          aria-label={name ? t("review.editNamed", { name }) : t("review.edit")}
          onClick={() => onOpen(!open)}
        >
          {open ? t("review.editDone") : t("review.edit")}
        </Button>
      </div>
      {badges.length > 0 && (
        <p className="flex flex-wrap gap-1.5 ps-9">
          {badges.map(({ id, tone, text }) => (
            <Badge key={id} tone={tone} data-scan-badge={id}>
              {text}
            </Badge>
          ))}
        </p>
      )}
      {note && (
        <p className="ps-9 text-sm" data-scan-note="">
          {note}
        </p>
      )}
      <p className="text-muted ps-9 text-sm" data-scan-source="">
        <span>{t("review.source")}</span> <span className="whitespace-pre-line">{row.source}</span>
      </p>
      {open && (
        <div className="space-y-3 ps-9" data-scan-row-fields="">
          {fields
            .filter((field) => field.shows?.(row.values) ?? true)
            .map((field) => (
              <div key={field.key} className="space-y-2">
                <Field
                  label={typeof field.label === "string" ? field.label : field.label(row.values)}
                  kind={field.options ? "select" : field.long ? "textarea" : "input"}
                >
                  {(control) =>
                    field.options ? (
                      <select
                        {...control}
                        value={row.values[field.key] ?? ""}
                        onChange={(e) => onEdit(field.key, e.target.value)}
                      >
                        <option value="" />
                        {field.options.map(({ value, label }) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    ) : field.long ? (
                      <textarea
                        {...control}
                        // A new value from outside (a picked name) starts the box afresh; typing commits on leaving it.
                        key={row.values[field.key] ?? ""}
                        rows={2}
                        maxLength={field.maxLength}
                        defaultValue={row.values[field.key] ?? ""}
                        onBlur={(e) =>
                          e.target.value.trim() !== (row.values[field.key] ?? "") &&
                          onEdit(field.key, e.target.value)
                        }
                      />
                    ) : (
                      <input
                        {...control}
                        key={row.values[field.key] ?? ""}
                        maxLength={field.maxLength}
                        defaultValue={row.values[field.key] ?? ""}
                        onBlur={(e) =>
                          e.target.value.trim() !== (row.values[field.key] ?? "") &&
                          onEdit(field.key, e.target.value)
                        }
                      />
                    )
                  }
                </Field>
                {field.key === rules.name && picks && (
                  <NamePicks {...picks} onPick={(near) => onEdit(field.key, near)} />
                )}
              </div>
            ))}
        </div>
      )}
      <Message tone="error" className="ps-9">
        {error ?? ""}
      </Message>
    </li>
  );
}
