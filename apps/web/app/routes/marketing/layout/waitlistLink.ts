import type { MouseEvent } from "react";

import { createContext, useContext } from "react";

/**
 * The frame's way to open the waitlist dialog where the visitor is: null
 * outside the frame (the sign-in pages), where a waitlist link stays a link.
 */
export const WaitlistLinkContext = createContext<(() => void) | null>(null);

/**
 * The props of a waitlist link (`/#waitlist`, `/es#waitlist`). It stays a real
 * link to that address, so it works before the page's script loads, in a new
 * tab and outside the frame; inside the frame a plain primary click opens the
 * dialog in place instead, the address unchanged. A click with Ctrl, Cmd,
 * Shift or Alt, or a middle click, is the browser's.
 */
export function useWaitlistLink(to: string) {
  const open = useContext(WaitlistLinkContext);
  if (!open) return { to };
  return {
    to,
    "aria-haspopup": "dialog" as const,
    onClick: (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open();
    },
  };
}
