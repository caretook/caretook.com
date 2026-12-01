/**
 * A todo's row is going from its list (a filter no longer shows it) with the
 * focus in it: called while it's still there, it puts focus, once it has gone,
 * on the row if the list shows it elsewhere, else on the next row's link, else
 * the one before, and on the page's `main` when no row is left.
 */
export function focusNearTodo(from: HTMLElement, todoId: string) {
  const main = from.closest<HTMLElement>("main");
  if (!main) return;
  const ids = [...main.querySelectorAll<HTMLElement>("[data-todo]")].map((row) => row.dataset.todo);
  const at = ids.indexOf(todoId);
  const nearest = [todoId, ...ids.slice(at + 1), ...ids.slice(0, Math.max(at, 0)).reverse()];
  queueMicrotask(() => {
    const focused = document.activeElement;
    if (!main.isConnected || (focused && focused !== document.body)) return;
    for (const id of nearest) {
      const link = main.querySelector<HTMLElement>(
        `[data-todo="${id}"] :is(a[data-todo-title], a[data-planner-todo-open])`,
      );
      if (link) return link.focus({ preventScroll: true });
    }
    main.tabIndex = -1;
    main.style.outline = "none";
    main.focus({ preventScroll: true });
  });
}
