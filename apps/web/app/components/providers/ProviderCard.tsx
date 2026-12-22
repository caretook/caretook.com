import type { ReactNode } from "react";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { labelWords, providerShell, shellText } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { Link } from "react-router";
import { ContactActions } from "./ContactActions";
import { ProviderTypeIcon } from "./ProviderTypeIcon";
import { QuickTags } from "~/components/tags";
import { Badge, ListRow, STATUS_TONE } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { quickActions } from "~/lib/providers/contactActions";
import { ROW_CHIPS } from "~/lib/tags/tagPicker";

type DataHooks = { [attr: `data-${string}`]: string | undefined };
type CardTag = { id: string; name: string; color?: string | null };

/** A row that opens: a quiet fill on hover, deeper while its name (stretched over it) is pressed. */
const OPENS = "hover:bg-base-200/50 has-[[data-provider-name]:active]:bg-base-300/60";
const STRETCHED =
  "outline-none before:absolute before:inset-0 focus-visible:before:outline-2 focus-visible:before:-outline-offset-2";
/**
 * Condensed: a 44px tap area (as the kit's `HIT_AREA`) around Add tag, each
 * contact action and the trailing control, without growing their looks; from
 * here because the first two are drawn by controls other screens share.
 */
const ROW_HIT_AREAS =
  "[&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:relative [&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:before:absolute [&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:before:top-1/2 [&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:before:left-1/2 [&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:before:size-11 [&_:is([data-quick-tag-add],[data-contact-actions]_a,[data-card-trailing]_button)]:before:-translate-1/2";
/** Room for those areas: between actions, between the last chip's × and Add tag, and between wrapped chip lines. */
const ROW_HIT_ROOM =
  "[&_[data-contact-actions]]:gap-3 [&_[data-tag-chips]]:gap-y-2.5 [&_[data-tag-chips]>li:has(+li>[data-quick-tag-add])]:pr-4";
const NO_TAGS: readonly CardTag[] = [];

export type ProviderCardProps = {
  provider: LocalProvider;
  /** Full: what they are, the contact line and the tags under the name. Condensed: the name and specialty, then a line of badges, tags and actions when there are any. */
  look: "full" | "condensed";
  /** Full's details line: its practice's name, after the type and specialty. */
  practiceName?: string | null;
  /** Full's details line in place of "type · specialty · practice" (search's, marked). */
  details?: ReactNode;
  /** The name as shown (search's, marked); the provider's name when left out. */
  title?: ReactNode;
  /** Left out, the name links to their page; a callback, it's a button (an easy role's sheet); null, plain text. */
  open?: (() => void) | null;
  /** Deleted since: greyed "Removed provider" (never its name or `title`), with no link, badges, tags, contact or actions. */
  removed?: boolean;
  /** A quiet line above the name ("Prescriber", "Pharmacy"). */
  label?: ReactNode;
  /** Full's contact line under the details (the directory's `ProviderRowContact`). */
  contact?: ReactNode;
  /** Contact actions: at full's row's end, at condensed's second line's; condensed's default is `quickActions`' first. */
  actions?: ReactNode;
  /** A control at the very end, above the stretched link (a todo link's Remove). */
  trailing?: ReactNode;
  /** Its tags, from the list's one `useGroupRecordTags` query. */
  tags?: readonly CardTag[];
  /** Chips only, whoever's looking (the easy roles' search). */
  tagsReadOnly?: boolean;
  /** Full's extra lines under the contact line (search's notes snippet). */
  children?: ReactNode;
} & DataHooks;

/**
 * One provider as a row of a list, the same in the directory, search and on
 * a medication's page: the type icon, the name stretched
 * over the row so the whole row opens them, the icon in its type's color with
 * a star on its corner for Primary (B-2510), the Past badge, and
 * their tags as `QuickTags` (two chips, then "+N"; × and Add tag for whoever
 * may tag it). Everything that acts (contact, tags, `trailing`) sits above
 * the stretched name. A past or removed provider is muted.
 *
 * Condensed: the icon, name and specialty, then under the name the badges
 * and tags; the contact actions in a column of their own on the right,
 * centred on the row, so they never add a line (B-2510). With no badges or
 * tags (a viewer's untagged provider, a removed one) it's one line: the
 * second is hidden when empty, so `QuickTags` alone decides whether it
 * shows anything. Under a `label` (a record's own page, not a long list) the
 * name is never cut: it wraps, and a specialty that doesn't fit goes under it.
 */
export function ProviderCard({
  provider,
  look,
  practiceName,
  details,
  title,
  open,
  removed = false,
  label,
  contact,
  actions,
  trailing,
  tags,
  tagsReadOnly = true,
  children,
  ...data
}: ProviderCardProps) {
  const words = useWords();
  const past = provider.status === "past";
  const muted = past || removed;
  const name = (
    <Name
      provider={provider}
      title={title}
      open={open}
      removed={removed}
      muted={muted}
      whole={look === "condensed" && !!label}
    />
  );
  const badges = !removed && <Badges past={past} />;
  const rowTags = !removed && (
    <QuickTags
      target="provider"
      recordId={provider.id}
      label={provider.name}
      createdBy={provider.createdBy}
      max={ROW_CHIPS}
      tags={tags ?? NO_TAGS}
      readOnly={tagsReadOnly}
      className={look === "full" ? "mt-0.5" : "min-w-0"}
    />
  );
  const labelLine = label && <p className="text-muted text-sm">{label}</p>;
  if (look === "condensed") {
    const main = quickActions(provider, words)[0];
    // `has-[>*>*]`: the badges and tags hold something.
    return (
      <ListRow
        className={`${OPENS} relative isolate grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center ${ROW_HIT_AREAS}`}
        data-provider-id={provider.id}
        data-condensed=""
        {...data}
      >
        <span className="mr-2 flex">
          <ProviderTypeIcon
            type={provider.type}
            past={past}
            removed={removed}
            primary={provider.isPrimary}
            className="size-8"
          />
        </span>
        <div className="min-w-0">
          {labelLine}
          <p className={`flex min-w-0 items-baseline gap-x-1.5 ${label ? "flex-wrap" : ""}`}>
            {name}
            {!removed && provider.specialty && (
              <span className="text-muted min-w-0 shrink-[2] truncate text-sm">{provider.specialty}</span>
            )}
          </p>
        </div>
        {!removed && (
          <div
            className={`col-start-2 row-start-2 hidden flex-wrap items-center gap-x-4 gap-y-3 has-[>*>*]:flex ${labelLine ? "mt-1.5" : "mt-0.5"} ${ROW_HIT_ROOM}`}
            data-provider-extras=""
          >
            <div className="flex min-w-0 flex-1 basis-24 items-start gap-1.5 empty:hidden has-[[data-quick-tag-add]]:py-1 [&_[data-tag-chips]]:min-h-6 [&>[data-marker]]:my-0.5">
              {badges}
              {rowTags}
            </div>
          </div>
        )}
        {!removed && (
          <div
            className={`relative z-10 col-start-3 row-span-2 row-start-1 ml-3 flex shrink-0 items-center self-center empty:hidden ${ROW_HIT_ROOM}`}
            data-provider-actions=""
          >
            {actions === undefined && main ? <ContactActions actions={[main]} /> : actions}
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

  const typeLabel = labelWords({ providerType }, provider.type, words);
  const detailText = [typeLabel, provider.specialty, practiceName].filter(Boolean).join(" · ");
  return (
    <ListRow
      className={`${OPENS} relative isolate flex items-start gap-3`}
      data-provider-id={provider.id}
      {...data}
    >
      <ProviderTypeIcon type={provider.type} past={past} removed={removed} primary={provider.isPrimary} />
      <div className="min-w-0 flex-1">
        {labelLine}
        <p className="flex min-w-0 items-center gap-1.5">
          {name}
          {badges}
        </p>
        <p className="text-muted truncate text-sm">{removed ? typeLabel : (details ?? detailText)}</p>
        {!removed && contact}
        {children}
        {rowTags}
      </div>
      {!removed && actions}
      {trailing && <div className="relative z-10 flex shrink-0 items-center gap-1">{trailing}</div>}
    </ListRow>
  );
}

function Name({
  provider,
  title,
  open,
  removed,
  muted,
  whole,
}: {
  provider: LocalProvider;
  title: ReactNode;
  open: (() => void) | null | undefined;
  removed: boolean;
  muted: boolean;
  /** Wraps rather than being cut short. */
  whole: boolean;
}) {
  const t = useText(shellText);
  const text = title ?? provider.name;
  const className = `min-w-0 shrink font-medium ${whole ? "break-words" : "truncate"} ${muted ? "text-muted" : ""}`;
  if (removed)
    return (
      <span className="text-faint min-w-0 shrink truncate" data-provider-name>
        {t("removedProvider")}
      </span>
    );
  if (open === null)
    return (
      <span className={className} data-provider-name>
        {text}
      </span>
    );
  if (open)
    return (
      <button
        type="button"
        onClick={open}
        className={`cursor-pointer text-left ${STRETCHED} ${className}`}
        data-provider-name
        data-opens-sheet
      >
        {text}
      </button>
    );
  return (
    <Link
      to={appUrls.provider(provider.groupId, provider.id)}
      className={`${STRETCHED} ${className}`}
      data-provider-name
    >
      {text}
    </Link>
  );
}

function Badges({ past }: { past: boolean }) {
  const shell = useText(providerShell);
  return (
    <>
      {past && (
        <Badge tone={STATUS_TONE.past} className="shrink-0" data-marker="">
          {shell("past")}
        </Badge>
      )}
    </>
  );
}
