import type { TimelineEntryKind } from "@caretook/data/schema";
import type { MouseEvent } from "react";

import { entries, labelWords } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { createContext, useContext } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { MemberAvatar } from "~/components/members";
import { IconChip, toast, useLatestSearch } from "~/components/ui";
import { Tooltip } from "~/components/ui/tooltip";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { setAuthor, setKind } from "~/lib/timeline/timelineFilters";

/** A round icon for an entry's kind. Decorative: the kind is also given as text. */
export function KindIcon({
  kind,
  size = "md",
  title,
}: {
  kind: TimelineEntryKind;
  size?: "sm" | "md";
  /** The hover text, when the icon is inside a control that does something. Default: the kind. */
  title?: string;
}) {
  const label = labelWords({ entryKind }, kind, useWords());
  const { Icon, accent, look } = KIND_META[kind];
  return <IconChip icon={Icon} accent={accent} look={look} size={size} title={title ?? label} />;
}

/**
 * Where a row's kind icon and author lead: the search showing only that kind
 * or person. The default is the Planner's (one kind, one author, no Undo);
 * the timeline provides its own (`showOnlyChoice`), with `restore`, which
 * puts back the choices of an earlier search (the Undo of a "Showing only" toast).
 */
export type ShowOnlyLinks = {
  kind: (search: string, kind: TimelineEntryKind) => string;
  author: (search: string, userId: string) => string;
  restore?: (before: string) => void;
};

export const ShowOnlyContext = createContext<ShowOnlyLinks>({ kind: setKind, author: setAuthor });

/**
 * A show-only link's target and its click: where it leads (where you are,
 * when that already shows), and on a tap that changes what shows, a toast
 * saying so with Undo (where the screen gives one). `lead` makes the target
 * from a search string. The `href` is made from the rendered one; a plain tap
 * while a newer one is on its way (a day jump still loading) goes by that one
 * instead, so it keeps the day.
 */
function useShowOnly(lead: (search: string) => string, message: string) {
  const { search } = useLocation();
  const latestSearch = useLatestSearch();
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
      if (newTab || before === search) return;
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
export function KindFilterLink({ kind, size = "md" }: { kind: TimelineEntryKind; size?: "sm" | "md" }) {
  const t = useText(entries);
  const label = t(`showOnly.${kind}`);
  const links = useContext(ShowOnlyContext);
  const link = useShowOnly((search) => links.kind(search, kind), t(`showingOnly.${kind}`));
  return (
    <Link
      {...link}
      replace
      preventScrollReset
      aria-label={label}
      className={`${FILTER_FOCUS} inline-flex shrink-0 ${CIRCLE_PRESS}`}
    >
      <KindIcon kind={kind} size={size} title={label} />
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
export function AuthorFilterLink({
  userId,
  name,
  circle,
  image,
}: {
  userId: string;
  name: string;
  circle?: boolean;
  /** Their picture, for the circle and the tooltip. */
  image?: string | null;
}) {
  const t = useText(entries);
  const links = useContext(ShowOnlyContext);
  const link = {
    ...useShowOnly((search) => links.author(search, userId), t("showingOnly.author", { name })),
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
