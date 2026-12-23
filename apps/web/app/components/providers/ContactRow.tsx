import type { ReactNode } from "react";

import { Link } from "react-router";
import { ListRow } from "~/components/ui";

type DataHooks = { [attr: `data-${string}`]: string | undefined };

/** A row that opens: a quiet fill on hover, deeper while its name (stretched over it) is pressed. */
const OPENS = "hover:bg-base-200/50 has-[[data-provider-name]:active]:bg-base-300/60";
const STRETCHED =
  "outline-none before:absolute before:inset-0 focus-visible:before:outline-2 focus-visible:before:-outline-offset-2";
/**
 * Condensed: a 44px tap area (as the kit's `HIT_AREA`) around Add tag, each
 * contact action and the trailing control, without growing their looks; from
 * here because the first two are drawn by controls other screens share.
 */
export const ROW_HIT_AREAS =
  "[&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:relative [&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:before:absolute [&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:before:top-1/2 [&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:before:left-1/2 [&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:before:size-11 [&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:before:-translate-1/2";
/** Room for those areas: between actions, between the last chip's × and Add tag, and between wrapped chip lines. */
export const ROW_HIT_ROOM =
  "[&_[data-contact-actions]]:gap-3 [&_[data-tag-chips]]:gap-y-2.5 [&_[data-tag-chips]>li:has(+li>[data-quick-tag-add])]:pr-4";

export type ContactRowProps = {
  /** Full: the details line, the contact line and the tags under the name. Condensed: the name and its quiet word, then a line of badges and tags when there are any. */
  look: "full" | "condensed";
  /** The round mark: a kind's icon, the home's house. */
  mark: ReactNode;
  /** The name (`ContactName`). */
  name: ReactNode;
  /** Condensed: the quiet word beside the name, under it when both don't fit. */
  quiet?: ReactNode;
  /** Full: the line under the name. */
  details?: ReactNode;
  /** A quiet line above the name ("Prescriber"). */
  label?: ReactNode;
  badges?: ReactNode;
  tags?: ReactNode;
  /** Contact actions: a column of their own on the right. */
  actions?: ReactNode;
  /** A control at the very end (a todo link's Remove). */
  trailing?: ReactNode;
  /** Full: the contact line, and any lines after it. */
  children?: ReactNode;
} & DataHooks;

/**
 * The frame of every contact in a list, whatever it is (a person, a place,
 * the home): its mark, its name stretched over the row so the whole row opens
 * it, and what acts above that. What goes in it is the caller's
 * (`ProviderCard`, `HomeRow`).
 *
 * Condensed: the badges and tags go under the name, and the contact actions
 * in a column of their own on the right, centered on the row, so they never
 * add a line (B-2510). With no badges or tags it's one line: the second is
 * hidden when empty, so the tags' own control decides whether it shows.
 */
export function ContactRow({
  look,
  mark,
  name,
  quiet,
  details,
  label,
  badges,
  tags,
  actions,
  trailing,
  children,
  ...data
}: ContactRowProps) {
  const labelLine = label && <p className="text-muted text-sm">{label}</p>;
  if (look === "full")
    return (
      <ListRow className={`${OPENS} relative isolate flex items-start gap-3`} {...data}>
        {mark}
        <div className="min-w-0 flex-1">
          {labelLine}
          <p className="flex min-w-0 items-center gap-1.5">
            {name}
            {badges}
          </p>
          <p className="text-muted truncate text-sm">{details}</p>
          {children}
          {tags}
        </div>
        {actions}
        {trailing && <div className="relative z-10 flex shrink-0 items-center gap-1">{trailing}</div>}
      </ListRow>
    );
  return (
    <ListRow
      className={`${OPENS} relative isolate grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center ${ROW_HIT_AREAS}`}
      data-condensed=""
      {...data}
    >
      <span className="mr-2 flex">{mark}</span>
      <div className="min-w-0">
        {labelLine}
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
          {name}
          {quiet && <span className="text-muted min-w-0 truncate text-sm">{quiet}</span>}
        </p>
      </div>
      {/* `has-[>*>*]`: the badges and tags hold something. */}
      {(badges || tags) && (
        <div
          className={`col-start-2 row-start-2 hidden flex-wrap items-center gap-x-4 gap-y-3 has-[>*>*]:flex ${labelLine ? "mt-1.5" : "mt-0.5"} ${ROW_HIT_ROOM}`}
          data-provider-extras=""
        >
          <div className="flex min-w-0 flex-1 basis-24 items-start gap-1.5 empty:hidden has-[[data-quick-tag-add]]:py-1 [&_[data-tag-chips]]:min-h-6 [&>[data-marker]]:my-0.5">
            {badges}
            {tags}
          </div>
        </div>
      )}
      {actions && (
        <div
          className={`relative z-10 col-start-3 row-span-2 row-start-1 ml-3 flex shrink-0 items-center self-center empty:hidden ${ROW_HIT_ROOM}`}
          data-provider-actions=""
        >
          {actions}
        </div>
      )}
      {trailing && (
        <div
          className="relative z-10 col-start-4 row-span-2 row-start-1 ml-3 flex shrink-0 items-center gap-1"
          data-card-trailing=""
        >
          {trailing}
        </div>
      )}
    </ListRow>
  );
}

/**
 * A row's name, stretched over it: a link (`to`), a button that opens a sheet
 * (`open`, an easy role's), or plain text with neither.
 */
export function ContactName({
  children,
  to,
  open,
  muted = false,
  whole = false,
}: {
  children: ReactNode;
  to?: string;
  open?: () => void;
  muted?: boolean;
  /** Wraps rather than being cut short. */
  whole?: boolean;
}) {
  const className = `min-w-0 shrink font-medium ${whole ? "break-words" : "truncate"} ${muted ? "text-muted" : ""}`;
  if (open)
    return (
      <button
        type="button"
        onClick={open}
        className={`cursor-pointer text-left ${STRETCHED} ${className}`}
        data-provider-name
        data-opens-sheet
      >
        {children}
      </button>
    );
  if (to)
    return (
      <Link to={to} className={`${STRETCHED} ${className}`} data-provider-name>
        {children}
      </Link>
    );
  return (
    <span className={className} data-provider-name>
      {children}
    </span>
  );
}
