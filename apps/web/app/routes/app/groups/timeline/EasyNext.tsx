import type { TimelineData } from "./useTimelineData";

import { timelineToday } from "@caretook/data/i18n";
import { useId, useState } from "react";
import { Link } from "react-router";
import { Chevron, Collapse, ICON_LG, LINK, PRESS_OVER, Skeleton } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { cancelledLabel, upcomingTitle, upcomingWhen } from "~/lib/appointments/upcomingLabels";
import { TodoTree } from "~/components/todos";
import { useText } from "~/lib/i18n/useText";
import { isPlannerTree } from "~/lib/todos/plannerTodos";
import { useEasyUpcoming } from "./useEasyUpcoming";

/** The next appointment's button and each item of the list it opens: one look, a name over its time. */
const ITEM = `${PRESS_OVER} hover:bg-base-content/5 rounded-box -mx-2 px-2 py-2`;
const ITEM_NAME = "block text-xl font-medium break-words";
const ITEM_WHEN = "text-muted block text-base";

/**
 * The next appointment, the Upcoming block's last line (B-191):
 * a button with its name over its time, which opens the next five upcoming
 * items under it, each a link to its page, then "See all" to the Planner
 * (with the count, "See all 12 upcoming", when there are more than the
 * five); another tap closes it. Closed on
 * every visit. The list mounts on the first open (its query waits until then)
 * and stays mounted, so closing can slide. Nothing when nothing is ahead.
 * A todo is its day's tree in the shared `TodoTree`'s easy
 * look with no ticks: the list only shows what's next.
 */
export function EasyNext({
  next,
  now,
  nameOf,
}: {
  next: TimelineData["next"];
  now: Date;
  /** A member's name, for a context row's assignee and a done step's line. */
  nameOf: (userId: string) => string;
}) {
  const group = useGroup();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const listId = useId();
  if (!next.next) return null;
  return (
    <div>
      <button
        type="button"
        className={`${ITEM} flex w-[calc(100%+1rem)] cursor-pointer items-center gap-2 text-left`}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setOpen((was) => !was);
          setOpened(true);
        }}
        data-easy-next=""
      >
        <span className="min-w-0">
          <span className={ITEM_NAME}>{upcomingTitle(next.next)}</span>
          <span className={ITEM_WHEN}>{upcomingWhen(next.next, now)}</span>
        </span>
        <Chevron open={open} closed="down" className={ICON_LG} />
      </button>
      <Collapse open={open} id={listId} data-easy-upcoming="">
        <div className="mt-2 space-y-2">
          {opened && <EasyUpcomingList groupId={group.id} nameOf={nameOf} />}
        </div>
      </Collapse>
    </div>
  );
}

/** The opened list: the next five, then See all. A skeleton until the device answers. */
function EasyUpcomingList({ groupId, nameOf }: { groupId: string; nameOf: (userId: string) => string }) {
  const t = useText(timelineToday);
  const { items, total, ready, now, todoZone } = useEasyUpcoming(groupId);
  if (!ready)
    return (
      <div className="h-24">
        <Skeleton lines={4} />
      </div>
    );
  return (
    <>
      <ul aria-label={t("next.list")}>
        {items.map((item) =>
          isPlannerTree(item) ? (
            <li key={item.key} data-easy-upcoming-item={item.key}>
              <TodoTree
                trees={[item.tree]}
                look="easy"
                nameOf={nameOf}
                now={now.getTime()}
                timeZone={todoZone}
                busy={false}
              />
            </li>
          ) : (
            <li key={item.id} data-easy-upcoming-item={item.id}>
              <Link to={appUrls.entry(groupId, item.id)} className={`${ITEM} block`}>
                <span
                  className={`${ITEM_NAME} ${item.cancelledAt ? "line-through" : ""}`}
                  data-easy-upcoming-title
                >
                  {upcomingTitle(item)}
                </span>
                <span className={ITEM_WHEN}>
                  {[upcomingWhen(item, now), cancelledLabel(item)].filter(Boolean).join(" · ")}
                </span>
              </Link>
            </li>
          ),
        )}
      </ul>
      <p className="text-xl">
        <Link to={appUrls.planner(groupId)} className={LINK} data-easy-upcoming-all="">
          {total > items.length ? t("next.seeAllCount", { count: total }) : t("next.seeAll")}
        </Link>
      </p>
    </>
  );
}
