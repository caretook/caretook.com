import { useLocation } from "react-router";
import { groupHome } from "../core/urls";
import { listSearch } from "./todoSheets";
import { todoUrls } from "./urls";

// Where a todo's page was opened from, for its Back link (B-2471), as a
// medication's page does (medicationOrigin.ts): every link that opens the
// page (a row, a "Part of" link) carries the screen it was on, with its
// search, and its history index, in history state (`todoPageState`). The
// page reads it back (`todoOriginFromState`) and names that screen; without
// it (a direct load, a reload with no state, a shared link) Back is the
// Todos list (easy roles: the Timeline). The screen is worked out again from
// the URL, never trusted from the state. Right after its opener in history,
// Back is a step back (`backIsHistoryStep`), so that screen's scroll, and
// its own way back, come back too.

/** The screens a todo's page goes back to; `entry` is a note's or an event's page (its kind names it). */
export type TodoOriginWhere =
  "todos" | "todo" | "timeline" | "planner" | "search" | "provider" | "medication" | "entry";

/** Where the page's Back goes: the URL, which screen it is (its label), its history index when known, and an entry's id. */
export type TodoOrigin = { url: string; where: TodoOriginWhere; idx: number | null; entryId?: string };

const KEY = "todoFrom";

/** History state on a link to a todo's page: the screen it's on (`pathname` and `search`) and its history index. */
export const todoPageState = (from: string, idx: number | null = null) => ({ [KEY]: { from, idx } });

/** The screen a path inside the group is (its path after the group's home), or null for one that opens no todo. */
const whereOf = (path: string): { where: TodoOriginWhere; entryId?: string } | null => {
  const parts = path.split("/").filter(Boolean);
  const [first, second] = parts;
  if (first === "todos") {
    if (parts.length === 1) return { where: "todos" };
    if (parts.length === 2 && second !== "new") return { where: "todo" };
    return null;
  }
  if (first === "timeline" && parts.length === 1) return { where: "timeline" };
  if (first === "planner" && (parts.length === 1 || second === "past")) return { where: "planner" };
  if (first === "search" && parts.length === 1) return { where: "search" };
  if (first === "people" && parts.length === 2) return { where: "provider" };
  if (first === "providers" && parts.length === 2 && second !== "new" && second !== "import")
    return { where: "provider" };
  if (first === "medications" && parts.length === 2 && second !== "print") {
    // The Medications tabs (schedule, list, passes, allergies) open no todo; a medication's page does.
    if (["schedule", "list", "passes", "allergies"].includes(second!)) return null;
    return { where: "medication" };
  }
  if (first === "entries" && parts.length === 2) return { where: "entry", entryId: second };
  return null;
};

/** The page's fallback: the Todos list, or the Timeline for the easy roles (no Todos list there). */
const fallbackOf = (groupId: string, easy: boolean): TodoOrigin =>
  easy
    ? { url: `${groupHome(groupId)}/timeline`, where: "timeline", idx: null }
    : { url: todoUrls.todos(groupId), where: "todos", idx: null };

/**
 * The screen a todo's page was opened from (`todoPageState`), when it's one
 * of this group's screens that opens todos; else the fallback. The Todos list
 * keeps only its own filters (`listSearch`). An easy role's opener counts only
 * when it's the Timeline or another todo (all they reach).
 */
export const todoOriginFromState = (groupId: string, state: unknown, easy = false): TodoOrigin => {
  const fallback = fallbackOf(groupId, easy);
  if (typeof state !== "object" || state === null || !(KEY in state)) return fallback;
  const opener = (state as Record<string, unknown>)[KEY];
  if (!opener || typeof opener !== "object") return fallback;
  const { from, idx } = opener as Record<string, unknown>;
  // Only a path in this app: never another origin.
  if (typeof from !== "string" || !from.startsWith("/") || from.startsWith("//")) return fallback;
  let url: URL;
  try {
    url = new URL(from, "http://caretook.invalid");
  } catch {
    return fallback;
  }
  if (url.origin !== "http://caretook.invalid") return fallback;
  const home = `${groupHome(groupId)}/`;
  if (!url.pathname.startsWith(home)) return fallback;
  const found = whereOf(url.pathname.slice(home.length));
  if (!found || (easy && found.where !== "timeline" && found.where !== "todo")) return fallback;
  const search = found.where === "todos" ? listSearch(url.search) : url.search;
  return { url: `${url.pathname}${search}`, idx: typeof idx === "number" ? idx : null, ...found };
};

/** The history state for a link to a todo's page from the screen this renders on. */
export function useTodoLinkState() {
  const { pathname, search } = useLocation();
  const idx: unknown =
    typeof window === "undefined" ? null : (window.history.state as { idx?: unknown } | null)?.idx;
  return todoPageState(`${pathname}${search}`, typeof idx === "number" ? idx : null);
}
