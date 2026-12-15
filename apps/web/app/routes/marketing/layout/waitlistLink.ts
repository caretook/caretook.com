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
 * Shift or Alt, or a middle click, is the browser's. The link takes focus
 * before the dialog opens, as Safari gives a pressed link none and the dialog
 * gives focus back to whatever had it.
 */
export function useWaitlistLink(to: string) {
  const open = useContext(WaitlistLinkContext);
  if (!open) return { to };
  return {
    to,
    "aria-haspopup": "dialog" as const,
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      open();
    },
  };
}
