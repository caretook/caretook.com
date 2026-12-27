import type { EntryRow, MemberRow } from "~/lib/timeline/timeline.sync";

import { labelWords, medicationPrint } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { DEFAULT_UNITS } from "@caretook/data/schema";
import { useMemo } from "react";
import { TimelineEntryRow } from "~/components/entry";
import { useGroupRecordTags } from "~/components/tags";
import { List, Section } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { entryOpen } from "~/lib/timeline/entryOpen";
import { medicationPapersQuery } from "~/lib/timeline/entryMedications.sync";
import { membersQuery, toMember, toTimelineEntries } from "~/lib/timeline/timeline.sync";

const NO_ROWS: EntryRow[] = [];
const NO_MEMBERS: MemberRow[] = [];

/**
 * The papers that name this medication ("Paperwork"), newest first, live:
 * each as the timeline's row (its title, its summary, its files' count, its
 * tags), opening its page (whose Back is the Timeline's: a medication's page is no
 * opener an entry's page knows, `entryOrigin`). Nothing shows for a
 * medication no paper names. Links are made and removed on the paper's page.
 */
export function MedicationPapers({ medicationId }: { medicationId: string }) {
  const t = useText(medicationPrint);
  const words = useWords();
  const group = useGroup();
  const query = medicationPapersQuery(medicationId);
  const { rows } = useLiveRows<EntryRow>(query.sql, query.params, NO_ROWS);
  const papers = useMemo(() => toTimelineEntries(rows), [rows]);
  const membersSql = membersQuery(group.id);
  const members = useLiveRows<MemberRow>(membersSql.sql, membersSql.params, NO_MEMBERS);
  const tags = useGroupRecordTags(group.id, "entry");
  if (papers.length === 0 || !members.fresh) return null;
  const people = members.rows.map(toMember);

  return (
    <Section title={labelWords({ entryKind }, "paperwork", words)} id="paperwork" data-medication-papers="">
      <List>
        {papers.map((paper) => (
          <TimelineEntryRow
            key={paper.id}
            entry={paper}
            authorName={people.find((m) => m.userId === paper.createdBy)?.name ?? t("page.history.former")}
            authorImage={people.find((m) => m.userId === paper.createdBy)?.image ?? null}
            // A paper has no readings to show in anyone's units.
            units={DEFAULT_UNITS}
            open={entryOpen({ groupId: group.id, entry: paper, canWrite: group.canWrite, search: "" })}
            tags={tags.get(paper.id)}
            elsewhere
            data-medication-paper={paper.id}
          />
        ))}
      </List>
    </Section>
  );
}
