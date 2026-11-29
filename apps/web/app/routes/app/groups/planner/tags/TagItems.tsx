import type { ResultRows } from "../../search/loadSearch";
import type { SchedulePass, TagTarget, TagsView, UnitChoices } from "@caretook/data/schema";
import type { TagItem } from "~/lib/tags/tagItems.sync";
import type { GroupTagRow } from "~/lib/tags/tags.sync";
import type { ReactNode } from "react";

import { parseSearch } from "@caretook/data/domain";
import { EntryResultItem } from "../../search/EntryResultItem";
import { MedicationResultItem } from "../../search/MedicationResultItem";
import { ProviderResultItem } from "../../search/ProviderResultItem";
import { TodoResultItem } from "../../search/TodoResultItem";

/** What every tag's items share, read once by the tab. */
export type TagItemsContext = {
  groupId: string;
  rows: ResultRows;
  canWrite: boolean;
  units: UnitChoices;
  passes: readonly SchedulePass[];
  /** A record's tags (one live query per kind for the tab), A to Z. */
  tagsOf: (type: TagTarget, id: string) => readonly GroupTagRow[];
  nameOf: (userId: string) => string;
  imageOf: (userId: string) => string | null;
  now: Date;
  /** The recipient's zone: todos' due days are theirs. */
  timeZone: string;
  /** The tab's layout: Condensed (`rows`) or Full (`cards`) entry and provider rows; todos and medications have one look. */
  view: TagsView;
};

/** No search: nothing to mark. */
const NO_SEARCH = parseSearch("");

/**
 * One tag's items as search shows them (its result items: the shared
 * `TimelineEntryRow`, `TodoRow`, `ProviderCard` and `MedicationCard`, with
 * `QuickTags`), each opening its record. The items come by kind, and each
 * kind's run is its own list, as search's sections are (todo rows leave the
 * sides to their list). An item whose row isn't read (yet) is left out.
 */
export function TagItems({ items, context }: { items: readonly TagItem[]; context: TagItemsContext }) {
  const runs: { type: TagTarget; rows: ReactNode[] }[] = [];
  for (const item of items) {
    const row = itemRow(item, context);
    if (!row) continue;
    const last = runs.at(-1);
    if (last?.type === item.type) last.rows.push(row);
    else runs.push({ type: item.type, rows: [row] });
  }
  if (!runs.length) return null;
  return (
    <div className="space-y-2" data-tag-items="">
      {runs.map((run, i) => (
        <ul
          key={`${run.type}-${i}`}
          className={`divide-base-300 border-base-300 divide-y rounded-box border ${run.type === "todo" ? "px-3" : ""}`}
        >
          {run.rows}
        </ul>
      ))}
    </div>
  );
}

const itemRow = ({ id, type }: TagItem, c: TagItemsContext): ReactNode => {
  const look = c.view === "cards" ? "full" : "condensed";
  if (type === "entry") {
    const entry = c.rows.entries[id];
    return (
      entry && (
        <EntryResultItem
          key={id}
          entry={entry}
          groupId={c.groupId}
          canWrite={c.canWrite}
          units={c.units}
          search={NO_SEARCH}
          tags={c.tagsOf(type, id)}
          tagsReadOnly={false}
          nameOf={c.nameOf}
          imageOf={c.imageOf}
          look={look}
        />
      )
    );
  }
  if (type === "todo") {
    const todo = c.rows.todos[id];
    return (
      todo && (
        <TodoResultItem
          key={id}
          todo={todo}
          now={c.now}
          timeZone={c.timeZone}
          search={NO_SEARCH}
          tags={c.tagsOf(type, id)}
          tagsReadOnly={false}
          nameOf={c.nameOf}
        />
      )
    );
  }
  if (type === "provider") {
    const provider = c.rows.providers[id];
    return (
      provider && (
        <ProviderResultItem
          key={id}
          provider={provider}
          search={NO_SEARCH}
          tags={c.tagsOf(type, id)}
          tagsReadOnly={false}
          look={look}
        />
      )
    );
  }
  const medication = c.rows.medications[id];
  return (
    medication && (
      <MedicationResultItem
        key={id}
        medication={medication}
        passes={c.passes}
        search={NO_SEARCH}
        tags={c.tagsOf(type, id)}
        tagsReadOnly={false}
      />
    )
  );
};
