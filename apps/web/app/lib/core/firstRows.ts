import { startTransition, useEffect, useState } from "react";
import { NavigationType, useNavigationType } from "react-router";

/** What a page has above its list at the least, px: the header, its title, its tabs or search. */
const ABOVE = 240;

/**
 * How many of a long list's rows to draw: at first only what fills a screen,
 * so a tap on the tab bar shows it at once, then, once that has been drawn,
 * every row (`Infinity`), in a transition, so a tap meanwhile still answers.
 * A list draws its rows from the top, and what comes after the last one only
 * with all of them, so nothing on the screen moves.
 *
 * `least` is the least a row takes, in px: a row that takes more only draws
 * some below the screen.
 *
 * Every row from the start on a Back or Forward (the scroll comes back to a
 * place far down), for `all` (a list with a place of its own to land on), and
 * on the server.
 */
export function useFirstRows(least: number, { all = false } = {}) {
  const back = useNavigationType() === NavigationType.Pop;
  const [first, setFirst] = useState(() =>
    all || back || typeof window === "undefined"
      ? Infinity
      : Math.max(1, Math.ceil((window.innerHeight - ABOVE) / least)),
  );
  const drawn = first === Infinity;
  useEffect(() => {
    if (drawn) return;
    let task: ReturnType<typeof setTimeout>;
    // The frame that draws the first rows, then the task after it.
    const frame = requestAnimationFrame(() => {
      task = setTimeout(() => startTransition(() => setFirst(Infinity)));
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(task);
    };
  }, [drawn]);
  // A place to land on that came later (a jump) needs every row too.
  return all ? Infinity : first;
}

/** The groups (days, times) with their first `count` items in all; a group left with none is dropped, but not one that had none. */
export function firstOf<G>(
  groups: readonly G[],
  count: number,
  size: (group: G) => number,
  cut: (group: G, count: number) => G,
): readonly G[] {
  if (count === Infinity) return groups;
  const shown: G[] = [];
  let left = count;
  for (const group of groups) {
    if (left <= 0) break;
    const own = size(group);
    shown.push(own > left ? cut(group, left) : group);
    left -= own;
  }
  return shown;
}
