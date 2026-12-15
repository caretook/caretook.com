// The todo lists' view option (pure, web:unit tests it):
// subtasks in their tree (the default, no parameter) or on their own
// (`?subtasks=own`: each open todo its own row, placed by its own due). The
// choice rides in the URL like the filter sheet's other sections, so a reload
// keeps it and the Planner's tabs carry it. No screen reads the parameter
// itself: they go through `todoViewOf`.

/** The view's URL param. */
export const SUBTASKS_PARAM = "subtasks";

/** `tree`: subtasks in their tree (the default). `own`: every todo its own row. */
export type TodoView = "tree" | "own";

/** The view a search string asks for: `own` for `?subtasks=own`, anything else `tree`. */
export const todoViewOf = (search: string): TodoView =>
  new URLSearchParams(search).get(SUBTASKS_PARAM) === "own" ? "own" : "tree";

/**
 * The Todos tab's status choice, in the URL like the view: nothing is the open
 * todos with Done below them; `?status=done` is the done ones only, so past
 * completions are a tap away however long the open list is.
 */
export const STATUS_PARAM = "status";

/** `open`: the open todos, then Done (the default). `done`: only the done ones. */
export type TodoStatus = "open" | "done";

/** The status a search string asks for: `done` for `?status=done`, anything else `open`. */
export const todoStatusOf = (search: string): TodoStatus =>
  new URLSearchParams(search).get(STATUS_PARAM) === "done" ? "done" : "open";
