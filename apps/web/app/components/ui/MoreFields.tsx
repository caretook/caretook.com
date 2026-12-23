import type { ReactNode } from "react";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Chevron, Collapse, ICON_LG, REVEAL } from "@caretook/ui";

const TOGGLE = "flex min-h-11 w-full cursor-pointer items-center gap-2 text-start font-medium";

/**
 * A form's less-used fields behind one toggle ("More details"): folded, but
 * still in the form, so they post as they are. `startOpen` when one came
 * filled in, and it opens on each new `refusal` (a save's answer that is about
 * one of them) and for a field in it that is to take focus (`revealField`).
 */
export function MoreFields({
  label,
  startOpen,
  refusal,
  size = "md",
  children,
}: {
  label: string;
  startOpen: boolean;
  refusal: object | undefined;
  /** `lg`: easy mode's large type. */
  size?: "md" | "lg";
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(startOpen);
  const [seen, setSeen] = useState(refusal);
  // Adjusted during render, not in an effect.
  if (refusal !== seen) {
    setSeen(refusal);
    if (refusal) setOpen(true);
  }
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    // At once: a folded field can't take focus.
    const show = () => flushSync(() => setOpen(true));
    el?.addEventListener(REVEAL, show);
    return () => el?.removeEventListener(REVEAL, show);
  }, []);
  const large = size === "lg";
  return (
    <div ref={root}>
      <button
        type="button"
        className={`${TOGGLE} ${large ? "text-lg" : "text-muted"}`}
        aria-expanded={open}
        aria-controls={id}
        data-more-fields=""
        onClick={() => setOpen(!open)}
      >
        {!large && <Chevron open={open} closed="down" />}
        {label}
        {large && <Chevron open={open} closed="down" className={ICON_LG} />}
      </button>
      <Collapse open={open} id={id}>
        <div className="space-y-1">{children}</div>
      </Collapse>
    </div>
  );
}
