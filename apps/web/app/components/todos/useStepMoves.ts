import { type RefObject, useLayoutEffect, useRef } from "react";

/** How long a moved step takes to slide to its new place. */
export const STEP_MOVE_MS = 250;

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
 * offset in its list, undone over `STEP_MOVE_MS`). A list that gained or lost
 * a row (an add, a tick folding away) doesn't slide. None under reduced motion.
 *
 * Layout is read only for such a list: the old places come from the rows'
 * heights in their old order. Read on every render instead, they made a page
 * of trees lay itself out once more for each, even as it was being left.
 */
export function useStepMoves(root: RefObject<HTMLElement | null>) {
  const seen = useRef(new Map<string, string[]>());
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const levels = new Map<string, { li: HTMLElement; id: string }[]>();
    for (const row of rowsIn(el)) {
      const level = levelOf(row.li, el);
      levels.set(level, [...(levels.get(level) ?? []), row]);
    }
    const before = seen.current;
    seen.current = new Map([...levels].map(([level, rows]) => [level, rows.map((row) => row.id)]));
    for (const [level, rows] of levels) {
      const was = before.get(level);
      const ids = seen.current.get(level)!;
      if (!was || was.length !== ids.length || was.join() === ids.join()) continue;
      if ([...ids].sort().join() !== [...was].sort().join() || !animates()) continue;
      const boxes = new Map(rows.map(({ li, id }) => [id, li.getBoundingClientRect()]));
      const [top, next] = ids.map((id) => boxes.get(id)!);
      const gap = next!.top - top!.bottom;
      let from = top!.top;
      const tops = new Map<string, number>();
      for (const id of was) {
        tops.set(id, from);
        from += boxes.get(id)!.height + gap;
      }
      for (const { li, id } of rows) {
        const moved = tops.get(id)! - boxes.get(id)!.top;
        // A divider's width, not a move.
        if (Math.abs(moved) < 2) continue;
        li.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], {
          duration: STEP_MOVE_MS,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
        });
      }
    }
  });
}
