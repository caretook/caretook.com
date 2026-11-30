import type { GuideWordGroup } from "@caretook/data/schema";

import { QUICK_ENTRY_WORDS } from "@caretook/data/schema";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { Badge, Card, Page, TITLE_SUB } from "~/components/ui";
import { JotHelpHeader } from "../JotHelpHeader";
import { wordClusters } from "./wordClusters";

// Shared by web + native. `…/jot/words`: every word quick entry knows, by what
// it does, for every member. Like the cheat sheet it only shows the guide
// beside the parser (no loader, no device read), so it works offline.

export const meta = () => [{ title: `Words ${JOT} knows · Caretook` }];

const CLUSTERS = wordClusters(QUICK_ENTRY_WORDS);

/** One group: its title (unless it is its card's), then its words, wrapping. */
function WordGroup({ group: { id, title, words }, titled }: { group: GuideWordGroup; titled: boolean }) {
  return (
    <div data-jot-words={id}>
      {titled && <h3 className={`${TITLE_SUB} mb-1`}>{title}</h3>}
      <ul className="flex flex-wrap gap-1.5">
        {words.map((word) => (
          <li key={word} data-jot-word="">
            <Badge>{word}</Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function JotWords() {
  return (
    <Page data-jot-words-page="">
      <JotHelpHeader />
      {CLUSTERS.map(({ id, title, groups }) => (
        <Card key={id} id={id} title={title}>
          {groups.map((group) => (
            <WordGroup key={group.id} group={group} titled={group.title !== title} />
          ))}
        </Card>
      ))}
    </Page>
  );
}
