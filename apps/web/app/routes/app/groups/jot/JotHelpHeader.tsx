import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { BackLink, PageHeader, TabNav } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";

/** The pages' heading, and the cheat sheet's document title. */
export const JOT_HELP_TITLE = `What you can tell ${JOT}`;

/**
 * The header of the cheat sheet and the words, the same on both: Back to the
 * timeline, the heading, then the tabs (links, so each page keeps its URL).
 */
export function JotHelpHeader() {
  const { id: groupId } = useGroup();
  const cheatSheet = appUrls.jotHelp(groupId);
  const tabs = [
    {
      label: "Cheat sheet",
      to: cheatSheet,
      // The words' path is under this one, so only the exact path counts.
      match: (pathname: string) => pathname.replace(/\/+$/, "") === cheatSheet,
    },
    { label: "Words", to: appUrls.jotWords(groupId) },
  ];
  return (
    <>
      <BackLink to={appUrls.timeline(groupId)} label="Timeline" />
      <PageHeader title={JOT_HELP_TITLE} />
      <TabNav label={`${JOT} help`} tabs={tabs} />
    </>
  );
}
