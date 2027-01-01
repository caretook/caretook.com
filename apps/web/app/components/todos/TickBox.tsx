import { type ComponentProps, type CSSProperties, useEffect, useId, useState } from "react";

import { MARK_CHECK, MARK_HEART } from "~/components/brand/LogoMark";

import { GREYED_TICK } from "./todoGuides";

export type TickBoxProps = Omit<ComponentProps<"input">, "type" | "checked" | "className"> & {
  checked: boolean;
  /** A box that can't be ticked here (`GREYED_TICK`): a context row's, Add step's new step. */
  greyed?: boolean;
  /** Easy mode's size. */
  large?: boolean;
  /** A write is out: the box is disabled but keeps its look (a disabled box fades, and every box on the page blinked). */
  busy?: boolean;
  /** When ticked with others (a parent's steps), how long this one waits to draw in: the tick runs down the tree. */
  delayMs?: number;
};

/** How long a tap shows before the box goes back to its prop (a write that never lands). */
const TAP_SETTLES_MS = 2000;

/**
 * The todo tick's box (B-2427): daisyUI's checkbox, whose check is the logo's
 * mark, its heart and brush check (`MARK_HEART`, `MARK_CHECK`), on the box's own
 * fill. Ticked while on screen, the heart draws in and the check sweeps across
 * it (`[data-tick-box][data-drawing]` in app.css; none under reduced motion);
 * a box that mounts ticked just shows it. Every todo tick is one: `TodoTick`
 * and the greyed boxes. Pressed, by itself or its label, it fills at once.
 */
export function TickBox({
  checked,
  greyed = false,
  large = false,
  busy = false,
  delayMs = 0,
  disabled,
  onChange,
  ...input
}: TickBoxProps) {
  const id = useId();
  // A tap shows at once, before the write comes back through the local database
  // (its round trip is slow on a phone); the prop takes over when it changes, or
  // after `TAP_SETTLES_MS` if it never does (a refused tick).
  const [tapped, setTapped] = useState<boolean | null>(null);
  const [prop, setProp] = useState(checked);
  if (prop !== checked) {
    setProp(checked);
    setTapped(null);
  }
  useEffect(() => {
    if (tapped === null) return;
    const settle = setTimeout(() => setTapped(null), TAP_SETTLES_MS);
    return () => clearTimeout(settle);
  }, [tapped]);
  const shown = tapped ?? checked;
  // Draws only on a change to ticked, never on mount (a list of done todos stays still).
  const [was, setWas] = useState(shown);
  const [drawing, setDrawing] = useState(false);
  if (was !== shown) {
    setWas(shown);
    setDrawing(shown);
  }
  const cut = `${id}-cut`;
  const sweep = `${id}-sweep`;
  return (
    <span
      className="relative inline-flex shrink-0"
      style={delayMs ? ({ "--tick-delay": `${delayMs}ms` } as CSSProperties) : undefined}
      data-tick-box=""
      data-drawing={drawing ? "" : undefined}
    >
      <input
        {...input}
        type="checkbox"
        // The mark replaces daisyUI's check.
        className={`${greyed ? GREYED_TICK : "checkbox checkbox-primary enabled:active:bg-primary/25 enabled:checked:active:bg-primary/75"} ${large ? "checkbox-xl" : ""} ${busy && !disabled ? "disabled:cursor-pointer disabled:opacity-100" : ""} checked:before:hidden`}
        checked={shown}
        disabled={disabled || busy}
        onChange={(e) => {
          setTapped(e.currentTarget.checked);
          onChange?.(e);
        }}
      />
      {shown && (
        <svg
          viewBox="0 0 64 64"
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 size-full ${greyed ? "text-base-content" : "text-primary-content"} ${disabled && !greyed ? "opacity-20" : ""}`}
          data-tick-mark=""
        >
          <defs>
            {/* The check's sweep, left to right. */}
            <mask id={sweep} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
              <rect x="16" y="8" width="46" height="40" fill="white" data-tick-sweep="" />
            </mask>
            {/* The gap the check cuts in the heart (the logo's knockout), swept in with it. */}
            <mask id={cut} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
              <rect width="64" height="64" fill="white" />
              <path
                d={MARK_CHECK}
                strokeWidth="6"
                strokeLinejoin="round"
                fill="black"
                stroke="black"
                mask={`url(#${sweep})`}
              />
            </mask>
          </defs>
          <path
            d={MARK_HEART}
            pathLength={1}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinejoin="round"
            mask={`url(#${cut})`}
            data-tick-heart=""
          />
          <path
            d={MARK_CHECK}
            fill="currentColor"
            stroke="currentColor"
            strokeWidth=".6"
            strokeLinejoin="round"
            mask={`url(#${sweep})`}
          />
        </svg>
      )}
    </span>
  );
}
