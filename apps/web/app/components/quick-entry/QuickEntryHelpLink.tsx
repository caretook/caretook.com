import { jot } from "@caretook/data/i18n";
import { Link } from "react-router";
import { LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { useText } from "~/lib/i18n/useText";

/** The link's words, in English. */
export const QUICK_ENTRY_HELP = jot.text.help.link;

/**
 * The tips' link to the cheat sheet, for anyone who can log (readers have no Jot,
 * so no link). It closes the quick entry sheet itself: from the cheat sheet
 * the path doesn't change, so the sheet wouldn't close on its own.
 */
export function QuickEntryHelpLink() {
  const group = useGroup();
  const t = useText(jot);
  if (!group.canLog) return null;
  return (
    <Link
      to={appUrls.jotHelp(group.id)}
      onClick={closeQuickEntry}
      className={`${LINK} inline-flex min-h-11 items-center text-sm`}
      data-quick-help=""
    >
      {t("help.link")}
    </Link>
  );
}
