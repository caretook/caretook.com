import type { ReactNode } from "react";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { timelineForms } from "@caretook/data/i18n";
import { Chevron, Collapse, ICON_LG, REVEAL } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * The easy Dose form's "More": the amount, when and note, folded but still in
 * the form, so they post as they are. `startOpen` when one came filled in, and
 * it opens on each new `refusal` (a save's answer that is about one of them)
 * and for a field in it that is to take focus (`revealField`).
 */
export function DoseMore({
  startOpen,
  refusal,
  children,
}: {
  startOpen: boolean;
  refusal: object | undefined;
  children: ReactNode;
}) {
  const t = useText(timelineForms);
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
  return (
    <div ref={root}>
      <button
        type="button"
        className="flex min-h-11 w-full cursor-pointer items-center gap-2 text-start text-lg font-medium"
        aria-expanded={open}
        aria-controls={id}
        data-dose-more=""
        onClick={() => setOpen(!open)}
      >
        {t("dose.more")}
        <Chevron open={open} closed="down" className={ICON_LG} />
      </button>
      <Collapse open={open} id={id}>
        <div className="space-y-1">{children}</div>
      </Collapse>
    </div>
  );
}
