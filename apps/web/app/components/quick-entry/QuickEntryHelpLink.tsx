import { Link } from "react-router";
import { LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";

/** The link's words. */
export const QUICK_ENTRY_HELP = "What can I say?";

/**
 * The tips' link to the cheat sheet, for anyone who can log (readers have no Jot,
 * so no link). It closes the quick entry sheet itself: from the cheat sheet
 * the path doesn't change, so the sheet wouldn't close on its own.
 */
export function QuickEntryHelpLink() {
  const group = useGroup();
  if (!group.canLog) return null;
  return (
    <Link
      to={appUrls.jotHelp(group.id)}
      onClick={closeQuickEntry}
      className={`${LINK} inline-flex min-h-11 items-center text-sm`}
      data-quick-help=""
    >
      {QUICK_ENTRY_HELP}
    </Link>
  );
}
