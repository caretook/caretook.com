import { useEffect, useLayoutEffect, useRef } from "react";
import { holdSheets } from "~/components/ui";

/**
 * Whether focus is free to follow a move out of `region`: on nothing, in the
 * region, in a toast (the Undo that made the move, or the toast focus went on
 * to as that one closed), or still where that closing toast gave it back to
 * (`handedBack`). Anywhere else on the page it's the user's.
 */
const isFree = (region: HTMLElement, handedBack: Element | null = null) => {
  const at = document.activeElement;
  return (
    !at ||
    at === document.body ||
    at === handedBack ||
    region.contains(at) ||
    at.closest("[data-toast-region]") !== null
  );
};

/** A write of this device's user taking what `key` names (`claimed`) or giving it back. */
type Move<Key extends string> = { key: Key; claimed: boolean };

/**
 * The moves and focus of taking something and giving it back. The control
 * that was pressed goes with the write, so focus moves to the one that takes
 * its place: the first of `targets` there is, else the `region` itself. Focus
 * the user has since moved elsewhere stays there.
 *
 * A write shows in a later render, and Undo may be pressed before that. The
 * rows then already look as Undo leaves them, yet are from before either
 * write. So each write waits in `moves` until rows show it, in order: a key's
 * second is shown only once its first has been.
 */
export function useClaimMoves<Key extends string>({
  shows,
  targets,
  scope,
  onGone,
}: {
  /** Whether the rendered rows look as this write leaves them. */
  shows: (key: Key, claimed: boolean) => boolean;
  /** Where focus goes after a write, by selector in the region (or `scope`), the first choice first. */
  targets: (key: Key) => readonly string[];
  /**
   * The region's ancestor (a selector for `closest`) whose controls the
   * targets are looked for in: a write that moves the control to another
   * region (a claim from the entry page's Needs someone to its Caretakers).
   */
  scope?: string;
  /**
   * The region is about to go (still in the page) before its rows showed a
   * write, and focus goes with it: a list whose filter drops the row moves
   * focus on from here. `key` is the last write's.
   */
  onGone?: (region: HTMLElement, key: Key) => void;
}) {
  const region = useRef<HTMLDivElement>(null);
  const moves = useRef<Move<Key>[]>([]);
  /**
   * Where the toast whose Undo made the last move gave focus back as it
   * closed (what had it before: `leaveToast`), which may be before or after
   * the write answers. The toast moved it there, not the user.
   */
  const handedBack = useRef<Element | null>(null);

  const isShown = ({ key, claimed }: Move<Key>) => shows(key, claimed);

  /** Drop the writes the rows show; whether there were any. A write shown shows every one before it. */
  const settle = () => {
    let any = false;
    for (;;) {
      const left = moves.current;
      const isNext = ({ key }: Move<Key>, i: number) => left.findIndex((move) => move.key === key) === i;
      const last = left.reduce((at, move, i) => (isShown(move) && isNext(move, i) ? i : at), -1);
      if (last < 0) return any;
      moves.current = left.slice(last + 1);
      any = true;
    }
  };

  /** Focus what stands for the move now, unless the user has moved focus elsewhere. */
  const focus = ({ key }: Move<Key>) => {
    const within = region.current;
    const free = within && isFree(within, handedBack.current);
    handedBack.current = null;
    if (!within || !free) {
      moves.current = [];
      return;
    }
    const root = (scope && within.closest(scope)) || within;
    // A target in a closed section is out of reach.
    const next = targets(key)
      .map((selector) => root.querySelector<HTMLElement>(selector))
      .find((el) => el !== null && !el.closest("[inert]"));
    const to = next ?? within;
    to.focus({ preventScroll: true });
    if (!moves.current.length) return;
    // Rows still to come may take `to` away (focus then goes to nothing). To another control, it's the user's.
    const left = ({ relatedTarget }: FocusEvent) => {
      if (relatedTarget) moves.current = [];
    };
    to.addEventListener("focusout", left, { once: true });
  };

  // The write shows in a later render, so each one looks.
  const look = useRef<(stored?: Move<Key>) => void>(() => undefined);
  useEffect(() => {
    look.current = (stored) => {
      const last = moves.current.at(-1);
      const shown = settle();
      // `stored` on rows that show no write yet, and may never (both in one render): they look right already.
      if (last && isShown(last) && (shown || last === stored)) focus(last);
    };
    look.current();
  });

  const gone = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    gone.current = () => {
      const within = region.current;
      const last = moves.current.at(-1);
      if (!within || !isFree(within) || !last || !onGone) return;
      // Focus in a toast is let go of, so `onGone` finds it free. Queued first, this
      // runs before what `onGone` queues, and after the toasts' own moves in this commit.
      if (document.activeElement?.closest("[data-toast-region]")) {
        queueMicrotask(() => {
          const at = document.activeElement;
          if (at instanceof HTMLElement && at.closest("[data-toast-region]")) at.blur();
        });
      }
      onGone(within, last.key);
    };
  });
  useLayoutEffect(() => () => gone.current(), []);

  /** Run `write`, a claim or a release of `key`, and see to focus; whether it was stored. */
  const move = async (key: Key, claimed: boolean, write: () => Promise<{ ok: boolean }>) => {
    const made = { key, claimed };
    moves.current.push(made);
    handedBack.current = null;
    const toast = document.activeElement?.closest<HTMLElement>("[data-toast]");
    toast?.addEventListener(
      "focusout",
      ({ relatedTarget }) => {
        if (toast.matches("[data-exiting]") && moves.current.at(-1) === made)
          handedBack.current = relatedTarget instanceof Element ? relatedTarget : null;
      },
      { once: true },
    );
    const res = await holdSheets(write());
    if (res.ok) look.current(made);
    else moves.current = moves.current.filter((m) => m !== made);
    return res.ok;
  };
  return { region, move };
}
