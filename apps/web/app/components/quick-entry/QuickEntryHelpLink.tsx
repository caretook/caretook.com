import { jot } from "@caretook/data/i18n";
import { ExternalLink } from "lucide-react";
import { Link } from "react-router";
import { ICON_SM, LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { hasTabs } from "~/lib/assistant/runCommand";
import { useText } from "~/lib/i18n/useText";

/** The link's words, in English. */
export const QUICK_ENTRY_HELP = jot.text.help.link;

/**
 * The tips' link to the cheat sheet, for anyone who can log (readers have no Jot,
 * so no link). It opens in a new tab, so the box, and the quick entry sheet
 * around it, stay open with what was typed (B-3033); screen readers hear so.
 * The native app has no tabs: there it opens in place and closes the sheet
 * itself (from the cheat sheet the path doesn't change, so it wouldn't close).
 */
export function QuickEntryHelpLink() {
  const group = useGroup();
  const t = useText(jot);
  if (!group.canLog) return null;
  const newTab = hasTabs();
  return (
    <Link
      to={appUrls.jotHelp(group.id)}
      target={newTab ? "_blank" : undefined}
      rel="noreferrer"
      onClick={newTab ? undefined : closeQuickEntry}
      className={`${LINK} inline-flex min-h-11 items-center gap-1 text-sm`}
      data-quick-help=""
    >
      {t("help.link")}
      {newTab && (
        <>
          <span className="sr-only"> {t("command.inNewTab")}</span>
          <ExternalLink aria-hidden="true" className={`${ICON_SM} shrink-0`} />
        </>
      )}
    </Link>
  );
}
