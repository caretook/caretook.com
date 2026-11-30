import { QUICK_ENTRY_CHEAT_SHEET } from "@caretook/data/schema";
import { Card, Page } from "~/components/ui";
import { JOT_HELP_TITLE, JotHelpHeader } from "./JotHelpHeader";

// Shared by web + native. `…/jot`: the cheat sheet, example lines for quick
// entry by kind, for every member. The guide beside the parser is the list;
// there is no loader and no device read, so it works offline.

export const meta = () => [{ title: `${JOT_HELP_TITLE} · Caretook` }];

export default function JotHelp() {
  return (
    <Page data-jot-help="">
      <JotHelpHeader />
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
