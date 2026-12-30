import { jotHelp } from "@caretook/data/i18n";
import { ExternalLink } from "lucide-react";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { PageBack } from "~/components/shell";
import { ICON_SM, LINK, PageHeader, TabNav } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { helpLink } from "~/lib/app-shell/helpLink";
import { jotMode } from "~/lib/assistant/jotMode";
import { useLanguage, useText } from "~/lib/i18n/useText";

/**
 * The header of the cheat sheet and the words, the same on both: Back to the
 * timeline, the heading, then the tabs (links, so each page keeps its URL)
 * and a link to the help site's Jot pages.
 * Where Jot is a plain box there is one page's worth, so no tabs, and no link:
 * the help site describes the full Jot.
 */
export function JotHelpHeader() {
  const t = useText(jotHelp);
  const plain = jotMode(useLanguage()) === "plain";
  const { id: groupId } = useGroup();
  const cheatSheet = appUrls.jotHelp(groupId);
  const tabs = [
    {
      label: t("tabs.cheatSheet"),
      to: cheatSheet,
      // The words' path is under this one, so only the exact path counts.
      match: (pathname: string) => pathname.replace(/\/+$/, "") === cheatSheet,
    },
    { label: t("tabs.words"), to: appUrls.jotWords(groupId) },
  ];
  return (
    <>
      <PageBack to={appUrls.timeline(groupId)} label={t("back")} />
      <PageHeader title={t("title", { jot: JOT })} />
      {!plain && (
        <>
          <TabNav label={t("tabsLabel", { jot: JOT })} tabs={tabs} />
          <a
            {...helpLink("jot")}
            data-jot-help-site=""
            className={`${LINK} inline-flex min-h-11 items-center gap-1 text-sm`}
          >
            {t("helpSite", { jot: JOT })}
            <ExternalLink aria-hidden="true" className={`${ICON_SM} shrink-0`} />
          </a>
        </>
      )}
    </>
  );
}
