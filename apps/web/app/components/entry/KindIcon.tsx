import type { TimelineEntryKind } from "@caretook/data/schema";
import type { MouseEvent, ReactElement } from "react";
import type { EntryMedication } from "~/lib/medications/medicationEntries";

import { entries, labelWords } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { createContext, useContext } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { MedicationTypeIcon } from "~/components/medications/MedicationTypePill";
import { MemberAvatar } from "~/components/members";
import { PageSearchContext } from "~/components/shell";
import { IconChip, toast, useLatestSearchFrom } from "~/components/ui";
import { Tooltip } from "~/components/ui/tooltip";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { KIND_SECTION, LOGGED_BY_SECTION, showOnlyLinks } from "~/lib/timeline/timelineFilterSet";
import { sheetlessSearch } from "~/lib/timeline/urls";

/**
 * A round icon for an entry's kind. Decorative: the kind is also given as
 * text. A dose whose live `medication` is known shows that medication's own
 * icon (`MedicationTypeIcon`, B-2510); otherwise the kind's.
 */
export function KindIcon({
  kind,
  size = "md",
  title,
  medication,
}: {
  kind: TimelineEntryKind;
  size?: "sm" | "md";
  medication?: EntryMedication | null;
  /** The hover text, when the icon is inside a control that does something. Default: the kind. */
  title?: string;
}) {
  const label = labelWords({ entryKind }, kind, useWords());
  if (kind === "dose" && medication && !medication.deletedAt)
    return (
      <span aria-hidden="true" title={title ?? label} className="inline-flex shrink-0" data-dose-icon="">
        <MedicationTypeIcon decorative type={medication.type} size={size === "sm" ? "size-6" : "size-8"} />
      </span>
    );
  const { Icon, accent, look } = KIND_META[kind];
  return <IconChip icon={Icon} accent={accent} look={look} size={size} title={title ?? label} />;
}

/**
 * Where a row's kind icon and author lead: the search showing only that kind
 * or person, its other choices kept. The Planner provides its own; the
 * timeline adds `restore`, which puts back the choices of an earlier search
 * (the Undo of a "Showing only" toast).
 */
export type ShowOnlyLinks = {
  kind: (search: string, kind: TimelineEntryKind) => string;
  author: (search: string, userId: string) => string;
  restore?: (before: string) => void;
};

/** The timeline's links: the page's search is read once for all its rows (`showOnlyLinks`). */
export const timelineShowOnly = (): ShowOnlyLinks => {
  const only = showOnlyLinks();
  return {
    kind: (search, kind) => only(search, KIND_SECTION, kind),
    author: (search, userId) => only(search, LOGGED_BY_SECTION, userId.toLowerCase()),
  };
};

export const ShowOnlyContext = createContext<ShowOnlyLinks>(timelineShowOnly());

/** Reads the page's search from the location: a filter link outside the /app frame (component tests). */
function LocatedSearch({ children }: { children: (search: string) => ReactElement }) {
  return children(sheetlessSearch(useLocation().search));
}

/**
 * Renders `children` with the page's search (a sheet's own parameters left
 * out): the frame's (`PageSearchContext`), which a sheet opening leaves the
 * same, so the link renders again only when the search changes; outside the
 * frame, the location's.
 */
function WithPageSearch({ children }: { children: (search: string) => ReactElement }) {
  const search = useContext(PageSearchContext);
  return search === null ? <LocatedSearch>{children}</LocatedSearch> : children(search);
}

/**
 * A show-only link's target and its click: where it leads (where you are,
 * when that already shows), and on a tap that changes what shows, a toast
 * saying so with Undo (where the screen gives one). `lead` makes the target
 * from a search string. The `href` is made from the rendered one; a plain tap
 * while a newer one is on its way (a day jump still loading) goes by that one
 * instead, so it keeps the day.
 */
function useShowOnly(search: string, lead: (search: string) => string, message: string) {
  const latestSearch = useLatestSearchFrom(search);
  const navigate = useNavigate();
  const { restore } = useContext(ShowOnlyContext);
  return {
    to: { search: lead(search) },
    onClick: (event: MouseEvent) => {
      const before = latestSearch();
      const after = lead(before);
      const changes = after !== before;
      if (changes && restore) toast({ message, undo: () => restore(before) });
      const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (newTab || sheetlessSearch(before) === search) return;
      event.preventDefault();
      // Already showing: let what's on its way arrive.
      if (changes) void navigate({ search: after }, { replace: true, preventScrollReset: true });
    },
  };
}

/** The filter links' focus ring, and their layer above the row's open target. */
const FILTER_FOCUS =
  "focus-visible:outline-primary relative z-10 focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * The filter links' button feel (B-617), on a real link: a `base-300` ring
 * on hover and press around the circle, or a `base-300` fill behind the name,
 * fading on the kit's fast duration and sinking a little on press
 * (`motion-press`; nothing moves under reduced motion). The accent stays the chip's.
 */
const CIRCLE_PRESS =
  "motion-press rounded-full hover:ring-2 hover:ring-base-300 active:ring-2 active:ring-base-300";
const NAME_PRESS = "motion-press -mx-1 rounded-sm px-1 hover:bg-base-300 active:bg-base-300";

/**
 * An entry's kind icon as a filter: a link that shows only that kind
 * (`ShowOnlyContext`; on the timeline the other filters stay, with an Undo
 * toast). It sits above the row's open target (`relative z-10`), so a tap
 * on it filters and a tap anywhere else opens the entry. When that kind is
 * already showing, the link goes where you already are.
 */
export function KindFilterLink(props: KindFilterLinkProps) {
  return <WithPageSearch>{(search) => <KindFilterLinkAt {...props} search={search} />}</WithPageSearch>;
}

type KindFilterLinkProps = {
  kind: TimelineEntryKind;
  size?: "sm" | "md";
  medication?: EntryMedication | null;
};

function KindFilterLinkAt({
  kind,
  size = "md",
  medication,
  search,
}: KindFilterLinkProps & { search: string }) {
  const t = useText(entries);
  const label = t(`showOnly.${kind}`);
  const links = useContext(ShowOnlyContext);
  const link = useShowOnly(search, (from) => links.kind(from, kind), t(`showingOnly.${kind}`));
  return (
    <Link
      {...link}
      replace
      preventScrollReset
      aria-label={label}
      className={`${FILTER_FOCUS} inline-flex shrink-0 ${CIRCLE_PRESS}`}
    >
      <KindIcon kind={kind} size={size} title={label} medication={medication} />
    </Link>
  );
}

/**
 * An entry's author as a filter: a link that shows only that person's
 * entries (`?author=`, as the kind icon's: `ShowOnlyContext`), named "Show only Alex Rivera's entries". Like the
 * kind icon it sits above the row's open target (`relative z-10`), and goes
 * where you already are when that author is already showing. With `circle`
 * it's the small avatar a row shows, with a tooltip (their avatar and full
 * name) on hover and keyboard focus; without, the name as text (a card's
 * footer), which needs no tooltip.
 */
export function AuthorFilterLink(props: AuthorFilterLinkProps) {
  return <WithPageSearch>{(search) => <AuthorFilterLinkAt {...props} search={search} />}</WithPageSearch>;
}

type AuthorFilterLinkProps = {
  userId: string;
  name: string;
  circle?: boolean;
  /** Their picture, for the circle and the tooltip. */
  image?: string | null;
};

function AuthorFilterLinkAt({
  userId,
  name,
  circle,
  image,
  search,
}: AuthorFilterLinkProps & { search: string }) {
  const t = useText(entries);
  const links = useContext(ShowOnlyContext);
  const link = {
    ...useShowOnly(search, (from) => links.author(from, userId), t("showingOnly.author", { name })),
    replace: true,
    preventScrollReset: true,
    "aria-label": t("showOnly.author", { name }),
    "data-author": userId,
  };
  if (!circle) {
    return (
      <Link {...link} className={`${FILTER_FOCUS} ${NAME_PRESS}`}>
        {name}
      </Link>
    );
  }
  return (
    <Tooltip
      content={
        <span className="flex items-center gap-2" data-author-tooltip={userId}>
          <MemberAvatar userId={userId} name={name} image={image} size="sm" />
          <span className="font-medium">{name}</span>
        </span>
      }
    >
      <Link {...link} className={`${FILTER_FOCUS} inline-flex shrink-0 ${CIRCLE_PRESS}`}>
        <MemberAvatar userId={userId} name={name} image={image} size="row" />
      </Link>
    </Tooltip>
  );
}

/**
 * An entry's author where they aren't a filter (easy mode, the easy roles):
 * the same avatar with no link, so a tap on it opens the row. `label` is what
 * a screen reader hears.
 */
export function AuthorCircle({
  userId,
  name,
  image,
  label,
  title,
}: {
  userId: string;
  name: string;
  image?: string | null;
  label: string;
  title?: string;
}) {
  return (
    <span className="inline-flex shrink-0" title={title} data-author={userId}>
      <MemberAvatar userId={userId} name={name} image={image} size="row" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
