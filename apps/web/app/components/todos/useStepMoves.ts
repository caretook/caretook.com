import { type RefObject, useLayoutEffect, useRef } from "react";

/** How long a moved step takes to slide to its new place. */
export const STEP_MOVE_MS = 250;

type Seen = { order: Map<string, string[]>; tops: Map<string, number> };

const animates = () => window.matchMedia("(prefers-reduced-motion: no-preference)").matches;

/** A row's `<li>` and its todo's id: the `<li>` whose own row carries `data-todo`. */
const rowsIn = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>("li")].flatMap((li) => {
    const id = li.querySelector<HTMLElement>(":scope > [data-todo]")?.dataset.todo;
    return id ? [{ li, id }] : [];
  });

/** Which list a row sits in: its parent row's todo id, or "" at the top. */
const levelOf = (li: HTMLElement, root: HTMLElement) => {
  const up = li.parentElement?.closest("li");
  if (!up || !root.contains(up)) return "";
  return up.querySelector<HTMLElement>(":scope > [data-todo]")?.dataset.todo ?? "";
};

/**
 * Steps that swap places slide there (B-2471), in every tree (`TodoTree`):
 * after each render, a list whose rows are the same as before in another
 * order (Move up, Move down, or a step reordered on another device) has each
 * row that moved slide from where it was to where it is now (a FLIP: its old
 * offset in the tree, undone over `STEP_MOVE_MS`). A list that gained or lost
 * a row (an add, a tick folding away) doesn't slide. None under reduced motion.
 */
export function useStepMoves(root: RefObject<HTMLElement | null>) {
  const seen = useRef<Seen | null>(null);
  // Every commit: a few rows, read once each.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const origin = el.getBoundingClientRect().top;
    const order = new Map<string, string[]>();
    const tops = new Map<string, number>();
    const rows = rowsIn(el);
    for (const { li, id } of rows) {
      const level = levelOf(li, el);
      order.set(level, [...(order.get(level) ?? []), id]);
      tops.set(id, li.getBoundingClientRect().top - origin);
    }
    const before = seen.current;
    seen.current = { order, tops };
    if (!before || !animates()) return;
    for (const [level, ids] of order) {
      const was = before.order.get(level);
      if (!was || was.length !== ids.length || was.join() === ids.join()) continue;
      if ([...ids].sort().join() !== [...was].sort().join()) continue;
      for (const { li, id } of rows) {
        if (!ids.includes(id) || levelOf(li, el) !== level) continue;
        const from = before.tops.get(id);
        const to = tops.get(id);
        if (from === undefined || to === undefined || from === to) continue;
        li.animate([{ transform: `translateY(${from - to}px)` }, { transform: "none" }], {
          duration: STEP_MOVE_MS,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
        });
      }
    }
  });
}
