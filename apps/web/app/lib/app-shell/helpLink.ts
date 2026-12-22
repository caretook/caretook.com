import type { MouseEvent } from "react";

import { frame } from "@caretook/data/i18n";
import { toast } from "~/components/ui";
import { textOf } from "~/lib/i18n/text";
import { openExternal } from "~/lib/native/platform";
import { HELP_PAGES, HELP_SITE } from "./helpSite";

// The app's way to the help site, for every place that links to it. It opens
// outside the app, which stays open behind it: a new tab, or from a
// home-screen app the phone's own browser, or from the store app its in-app
// browser (a link by `installNativeLinks`, a menu item by `openExternal`). The site isn't kept on the device,
// so with no connection a toast says so and nothing opens. The browser's own
// signal answers that, not sync's: the help site needs no sync.

/** Whether the help site can open now; if not, says it needs a connection. */
function helpReachable() {
  if (navigator.onLine) return true;
  toast({ message: textOf(frame)("helpOffline"), data: { "data-help-offline": "" } });
  return false;
}

/** An `<a>`'s props for a page of the help site (its home by default). */
export const helpLink = (page: keyof typeof HELP_PAGES = "home") => ({
  href: `${HELP_SITE}${HELP_PAGES[page]}`,
  target: "_blank",
  rel: "noreferrer",
  onClick: (event: MouseEvent) => {
    if (!helpReachable()) event.preventDefault();
  },
});

/** Open the help site from a control that isn't a link (a menu item). */
export function openHelp() {
  if (helpReachable()) void openExternal(helpLink().href);
}
