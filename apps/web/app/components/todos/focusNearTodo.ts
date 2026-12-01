/** A row's link, by selector: a todo's, or a Planner event card's. */
const todoLink = (id: string) => `[data-todo="${id}"] :is(a[data-todo-title], a[data-planner-todo-open])`;
const eventLink = (id: string) => `[data-upcoming-item="${id}"] > a`;

/**
 * A row is going from its list (a filter no longer shows it) with the focus
 * in it: called while it's still there, it puts focus, once it has gone, on
 * the row if the list shows it elsewhere, else on the next row's link (a
 * todo's or an event's), else the one before, and on the page's `main` when no
 * row is left.
 */
function focusNear(from: HTMLElement, going: string) {
  const main = from.closest<HTMLElement>("main");
  if (!main) return;
  const links = [...main.querySelectorAll<HTMLElement>("[data-todo], [data-upcoming-item]")].map(
    ({ dataset: { todo, upcomingItem } }) => (todo ? todoLink(todo) : eventLink(upcomingItem ?? "")),
  );
  const at = links.indexOf(going);
  const nearest = [going, ...links.slice(at + 1), ...links.slice(0, Math.max(at, 0)).reverse()];
  queueMicrotask(() => {
    const focused = document.activeElement;
    if (!main.isConnected || (focused && focused !== document.body)) return;
    for (const selector of nearest) {
      const link = main.querySelector<HTMLElement>(selector);
      if (link) return link.focus({ preventScroll: true });
    }
    main.tabIndex = -1;
    main.style.outline = "none";
    main.focus({ preventScroll: true });
  });
}

/** `focusNear` for a todo's row. */
export const focusNearTodo = (from: HTMLElement, todoId: string) => focusNear(from, todoLink(todoId));

/** `focusNear` for an event's row on the Planner. */
export const focusNearRow = (from: HTMLElement, entryId: string) => focusNear(from, eventLink(entryId));
