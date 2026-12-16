import type { LocalTodo } from "~/lib/todos/todos.sync";

import { timelineToday } from "@caretook/data/i18n";
import { ListChecks } from "lucide-react";
import { useMemo, useRef } from "react";
import { Link } from "react-router";
import { hasTicked, TodoTree, useFoldFrom, useTickHold, useTodoTick, withTicked } from "~/components/todos";
import { ICON_LG, LINK, Message, Skeleton } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { EASY_BLOCK, EASY_HEADING, STALE } from "./layout";
import { useEasyTodos } from "./useEasyTodos";

/**
 * Easy mode's "My todos" card: my open todos as trees in the
 * shared `TodoTree`'s easy look, overdue and today first,
 * trees until five of mine show (a tree is never cut), each with a big tick
 * (Undo in the toast for about 10 s) and its title opening its page, and "See all" to the
 * Todos list on Mine. A step of mine shows under its ancestors, dimmed
 * context rows; a parent reads "n of m done" (its tick waits on open
 * subtasks). The easy roles, who have no Todos list, get every one of theirs
 * and no "See all". Viewers get it too (they may complete what they were
 * given). Nothing when I have none. Not a tile: the tiles open entry forms.
 * No quick add: the card never added todos.
 *
 * It never pops in (the tile cache): todos remembered from earlier this
 * session paint at once, dimmed (`data-stale`, ticks off) until the device
 * confirms them; on a first visit a skeleton holds its place.
 */
export function EasyTodos({
  nameOf,
  className = "",
}: {
  /** A member's name, for a context row's assignee and a done step's line. */
  nameOf: (userId: string) => string;
  className?: string;
}) {
  const group = useGroup();
  const t = useText(timelineToday);
  const easy = useEasyTodos(group.id);
  const { count, total, ready, fresh, now, timeZone, progressOf } = easy;
  const { complete, reopen, busy, error } = useTodoTick(group.id);
  // A ticked tree holds, done, then folds away (B-2427); the card stays while it does.
  const live = useMemo(() => ({ trees: easy.trees, shown: easy.shown }), [easy.trees, easy.shown]);
  const tickHold = useTickHold(group.id, live);
  const { ticked } = tickHold;
  const { shown } = tickHold.shown;
  const trees = useMemo(
    () =>
      ticked.size
        ? tickHold.shown.trees.map((tree) => (hasTicked(tree, ticked) ? withTicked(tree, ticked) : tree))
        : tickHold.shown.trees,
    [tickHold.shown.trees, ticked],
  );
  const card = useRef<HTMLElement>(null);
  useFoldFrom(card, tickHold.leaving);
  if (!ready)
    return (
      <div className={`h-32 ${className}`} aria-hidden="true" data-easy-skeleton="todos">
        <Skeleton lines={5} />
      </div>
    );
  if (!shown) return null;

  const tick = (todo: LocalTodo, done: boolean) =>
    tickHold.hold(todo.id, done, () => (done ? complete(todo) : reopen(todo)));
  return (
    <section
      ref={card}
      data-todos-leaving={tickHold.leaving ? "" : undefined}
      aria-label={t("todos.heading")}
      className={`space-y-3 ${EASY_BLOCK} ${fresh ? "" : STALE} ${className}`}
      data-easy-todos=""
      data-stale={fresh ? undefined : ""}
    >
      <h2 className={EASY_HEADING}>
        <ListChecks aria-hidden="true" className={`text-primary-ink ${ICON_LG}`} />
        {t("todos.heading")}
      </h2>
      {trees.length > 0 && (
        <TodoTree
          trees={trees}
          look="easy"
          ticksLeave
          className="space-y-1"
          nameOf={nameOf}
          now={now}
          timeZone={timeZone}
          onTick={tick}
          busy={busy || !fresh}
          progressOf={progressOf}
        />
      )}
      <Message tone="error" className="text-base!">
        {error}
      </Message>
      {!group.easyRole && (
        <p className="text-xl">
          <Link to={appUrls.todos(group.id, "?who=mine")} className={LINK} data-easy-todos-all="">
            {total > count ? t("todos.seeAllCount", { count: total }) : t("todos.seeAll")}
          </Link>
        </p>
      )}
    </section>
  );
}
