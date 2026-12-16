import type { TimelineEntryKind } from "@caretook/data/schema";
import type { ReactNode, Ref } from "react";

import { entryPage } from "@caretook/data/i18n";
import { useState } from "react";
import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { scheduleText } from "~/lib/appointments/entrySchedule";
import { KindIcon } from "~/components/entry";
import { Field } from "~/components/ui";
import { useLanguage, useText } from "~/lib/i18n/useText";

/**
 * The entry page's header, in regions so each feature fills only its own:
 *
 *   [icon] [title ............] [editors] [actions]
 *   [time] [via] ............. [tags]
 *   [repeat ..........................]
 *   [place ...........................]
 *   [suggestion ......................]
 *   [sections ........................]
 *
 * - `title`: `EntryTitle` (editable for writers) or plain text.
 * - `editors`: who is typing now (avatars).
 * - `actions`: Share, the ⋯ menu.
 * - `time`: when it happened (`EntryTimeChip` for writers, `EntryTime` otherwise).
 * - `via`: the member's AI assistant it was added through (`ViaTag`), after the time.
 * - `repeat`: how it repeats (`EntryRepeat`: a series visit's rule, a new entry's Repeat button).
 * - `place`: where an event is (an appointment's address).
 * - `tags`: its tags (chips, every role), beside the time, to the right edge: they wrap within what's left of the line, each row right-aligned, the first on the time's baseline.
 * - `suggestion`: an offer drawn from the entry (an event's care period).
 * - `sections`: who's on it, each under its heading (Providers, Caretakers, Needs someone).
 *
 * Empty regions take no space.
 */
export function EntryHeader({
  kind,
  title,
  time,
  editors,
  actions,
  suggestion,
  place,
  via,
  repeat,
  tags,
  sections,
}: {
  kind: TimelineEntryKind;
  title: ReactNode;
  time: ReactNode;
  via?: ReactNode;
  editors?: ReactNode;
  actions?: ReactNode;
  suggestion?: ReactNode;
  place?: ReactNode;
  /** How it repeats (a series visit's rule, or a new entry's Repeat button). */
  repeat?: ReactNode;
  /** Its tags' chips. */
  tags?: ReactNode;
  /** Who's on it, a section each. */
  sections?: ReactNode;
}) {
  return (
    <header className="space-y-3">
      <div className="flex items-start gap-3">
        <KindIcon kind={kind} />
        <div data-region="title" className="min-w-0 flex-1">
          {title}
        </div>
        {editors && (
          <div data-region="editors" className="flex shrink-0 items-center -space-x-1.5 pt-1">
            {editors}
          </div>
        )}
        {actions && (
          <div data-region="actions" className="flex shrink-0 items-center gap-1">
            {actions}
          </div>
        )}
      </div>
      <div className="space-y-1">
        {/* The tags beside the time: they take what's left of the line and wrap within it, every
            row to the right edge, the first on the time's baseline; with under 6rem left (a long
            time on a phone), they drop under it, still to the right. */}
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <div data-region="time" className="text-muted max-w-full text-sm">
            {time}
            {via && (
              <span data-region="via" className="ml-2">
                {via}
              </span>
            )}
          </div>
          {tags && (
            <div data-region="tags" className="flex min-w-24 flex-1 justify-end empty:hidden">
              {tags}
            </div>
          )}
        </div>
        {repeat && (
          <div data-region="repeat" className="empty:hidden">
            {repeat}
          </div>
        )}
        {place && (
          <div data-region="place" className="empty:hidden">
            {place}
          </div>
        )}
        {suggestion && (
          <div data-region="suggestion" className="pt-0.5 empty:hidden">
            {suggestion}
          </div>
        )}
      </div>
      {sections && (
        <div data-region="sections" className="space-y-0.5 empty:hidden">
          {sections}
        </div>
      )}
    </header>
  );
}

/**
 * When the entry is, read-only: "Today, 2:15 PM", a range ("Tomorrow, 10:30
 * AM–11:15 AM") or "Friday, Nov 20 · All day". `dateTime` is the start.
 */
export function EntryTime({
  occurredAt,
  endsAt = null,
  allDay = false,
  timeZone,
}: {
  occurredAt: string;
  endsAt?: string | null;
  allDay?: boolean;
  timeZone: string;
}) {
  const language = useLanguage();
  return (
    <time dateTime={occurredAt} data-all-day={allDay || undefined}>
      {scheduleText({ id: "", occurredAt, endsAt, allDay, timeZone }, new Date(), {}, language)}
    </time>
  );
}

/**
 * The title, as an input that saves on blur or Enter (no Save button).
 * `value` is the stored title; while the field isn't being edited it
 * follows changes from other members.
 */
export function EntryTitle({
  value,
  placeholder,
  required,
  inputRef,
  onCommit,
  onTextChange,
}: {
  value: string | null;
  placeholder: string;
  /** It must be filled (a draft event's): `aria-required` (the label is hidden, so no `*`). */
  required?: boolean;
  /** The input, for the page to focus. */
  inputRef?: Ref<HTMLInputElement>;
  /** Called with the trimmed text when it differs from `value`. */
  onCommit: (title: string) => void;
  /** Called with the field's text as it's typed (before it's committed). */
  onTextChange?: (text: string) => void;
}) {
  const t = useText(entryPage);
  const stored = value ?? "";
  const [text, setText] = useState(stored);
  const [editing, setEditing] = useState(false);
  // Someone else renamed it: show theirs unless we're mid-edit.
  const [lastStored, setLastStored] = useState(stored);
  if (stored !== lastStored) {
    setLastStored(stored);
    if (!editing) setText(stored);
  }

  const commit = () => {
    setEditing(false);
    const next = text.trim();
    setText(next);
    if (next !== stored) onCommit(next);
  };

  return (
    <Field label={t("titleLabel")} labelHidden required={required}>
      {(control) => (
        <input
          {...control}
          ref={inputRef}
          type="text"
          value={text}
          maxLength={TIMELINE_LIMITS.title}
          placeholder={placeholder}
          autoComplete="off"
          enterKeyHint="done"
          onFocus={() => setEditing(true)}
          onChange={(e) => {
            setText(e.target.value);
            onTextChange?.(e.target.value);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          className="input input-ghost h-auto w-full px-1 -ml-1 py-0.5 text-xl font-semibold"
        />
      )}
    </Field>
  );
}
