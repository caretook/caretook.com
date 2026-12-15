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
