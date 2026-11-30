import { QUICK_ENTRY_CHEAT_SHEET } from "@caretook/data/schema";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { BackLink, Card, Page, PageHeader } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";

// Shared by web + native. `…/jot`: the cheat sheet, example lines for quick
// entry by kind, for every member. The guide beside the parser is the list;
// there is no loader and no device read, so it works offline.

const TITLE = `What you can tell ${JOT}`;

export const meta = () => [{ title: `${TITLE} · Caretook` }];

export default function JotHelp() {
  const group = useGroup();
  return (
    <Page data-jot-help="">
      <BackLink to={appUrls.timeline(group.id)} label="Timeline" />
      <PageHeader title={TITLE} />
      {QUICK_ENTRY_CHEAT_SHEET.map(({ id, title, examples }) => (
        <Card key={id} id={id} title={title}>
          <ul className="space-y-3">
            {examples.map(({ line, says }) => (
              <li key={line} data-jot-example={line}>
                <p className="font-mono text-sm break-words" data-jot-line="">
                  {line}
                </p>
                <p className="text-muted text-sm" data-jot-says="">
                  {says}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </Page>
  );
}
