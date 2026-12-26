import type { RefObject } from "react";

import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { useGroup } from "~/lib/app-shell/group";

// Its own file: every group page loads the sheet that holds it, the tips only with the box (`QuickEntrySheet`).

/**
 * Opening the tips on request (the ? button): whether they
 * were asked for, in the panel with this `id`. Whoever shows the ? holds it:
 * the quick entry sheet for its header, else the box. None for a reader.
 * Opening them focuses `field`, ready to type.
 */
export function useQuickEntryAsk(field: RefObject<HTMLTextAreaElement | null>) {
  const { canLog } = useGroup();
  const [asking, setAsking] = useState(false);
  const asked = asking && canLog;
  const id = useId();
  return {
    asked,
    id,
    /**
     * The ? button: open it, the field focused, or close it. The focus is in
     * the tap's own handler, for iOS's keyboard (`openQuickEntry`), and after
     * the render, so it never counts as one of the automatic tips' focuses.
     */
    toggle: () => {
      flushSync(() => setAsking(!asked));
      if (!asked) field.current?.focus();
    },
    /** The panel's X. Focus stays where it is, or goes back to ? if it was in the panel. */
    close: () => {
      // The ? is the button that names the open panel.
      if (document.getElementById(id)?.contains(document.activeElement))
        document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(id)}"]`)?.focus();
      setAsking(false);
    },
    /** Not asked for, as the sheet opens anew. */
    reset: () => setAsking(false),
  };
}
export type QuickEntryAsk = ReturnType<typeof useQuickEntryAsk>;
