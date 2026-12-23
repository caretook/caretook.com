import type { EntryPeopleRead, EntryRole } from "@caretook/data/domain";
import type { EveryVisitRoles } from "~/components/members/people/PeopleSummary";
import type { SeriesRoleRow } from "~/lib/appointments/seriesRoles.sync";
import type { EntryPeopleProps } from "./people/usePeopleSheet";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useMemo } from "react";
import { PeopleStack } from "~/components/members/people/PeopleStack";
import { PeopleSummary, strayRoles } from "~/components/members/people/PeopleSummary";
import { useEntryPeople } from "~/components/members/people/useEntryPeople";
import { isSeriesNeed, seriesRolesQuery, standingHolders } from "~/lib/appointments/seriesRoles.sync";
import { useText } from "~/lib/i18n/useText";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { EntrySection } from "./EntrySection";

/** The entry header's sections: a claim's focus moves between Needs someone and Assigned to. */
const SECTIONS = '[data-region="sections"]';
/** A note's one role, which its section is named for. */
const NOTE_BARE: readonly EntryRole[] = ["with"];
/** A need with no role, which Needs someone's heading says. */
const NEEDS_BARE: readonly EntryRole[] = ["going"];
const NO_SERIES_ROLES: SeriesRoleRow[] = [];

/**
 * The entry page's people, in two sections: **Assigned to** (a note's: **With**), everyone on the
 * note or event, those with no role by name alone, the rest under the role they hold (Driver; a person in
 * two roles is under both), and, on events only, **Needs someone**, the roles
 * nobody fills, each with "I'll take it". A claim's chip leaves Needs someone
 * for Assigned to. Closed, Assigned to shows their avatars and a count, Needs
 * someone how many are needed. Needs someone starts open while a role is
 * needed, so "I'll take it" is in view, and Assigned to while it holds a role
 * this member took, so its × (giving it back) is. A section shows only when it holds
 * someone: Assigned to, once shown, stays, to hold focus after a role is given
 * back; Needs someone hides with its last need taken (still there for an
 * Undo). A writer also fills a need with someone else there ("Fill it",
 * as in the People sheet). Focus follows a claim across them: to the role's chip in
 * Assigned to, and back to "I'll take it" when it's given back. Writers change the people with Manage
 * people in the page's ⋯ menu.
 * On a visit still on its repeating event, the series' roles go with them
 * (`PeopleSummary`'s every visit).
 * `needs`: the event is still to come, so its open roles show.
 * Nothing until the people are read.
 */
export function EntryPeopleSections(sheet: EntryPeopleProps) {
  const t = useText(entryMembersText);
  const { entry, needs = false, ensureStored } = sheet;
  const { read, ready, members, roleNames, meId } = useEntryPeople(entry, needs);
  const event = entry.kind === "event";
  const caretakers = useMemo((): EntryPeopleRead => ({ ...read, open: [] }), [read]);
  const needed = useMemo((): EntryPeopleRead => ({ ...read, roles: [] }), [read]);
  const onSeries = (entry.seriesId && !entry.seriesDetached && entry.seriesId) || "";
  const sq = seriesRolesQuery(onSeries);
  const { rows: seriesRows, fresh: seriesRead } = useLiveRows<SeriesRoleRow>(
    sq.sql,
    sq.params,
    NO_SERIES_ROLES,
  );
  const series = useMemo(
    (): EveryVisitRoles | undefined =>
      onSeries
        ? {
            seriesId: onSeries,
            needed: new Set(seriesRows.flatMap((row) => (isSeriesNeed(row) && row.role) || [])),
            holders: standingHolders(seriesRows, members),
          }
        : undefined,
    [onSeries, seriesRows, members],
  );
  // A role this member took: Assigned to opens, so its chip's × (giving it back) is in reach.
  const claimedByMe = read.roles.some(({ people }) =>
    people.some(
      (p) =>
        p.type === "member" &&
        p.userId === meId &&
        read.links.some(({ id, claimed }) => claimed && p.linkIds.includes(id)),
    ),
  );
  // A standing role this visit shows neither held nor needed is Assigned to's quiet line, so it isn't empty.
  const noCaretakers = caretakers.roles.length === 0 && strayRoles(read, series).length === 0;
  // Nothing until the people are read, so "None" never flashes before them.
  // On a visit, the series' roles too: "I'll take it" read before them would take one visit without asking.
  if (!ready || (onSeries && !seriesRead)) return null;

  return (
    <>
      <EntrySection
        region="caretakers"
        title={t(event ? "sections.assigned" : "roles.with")}
        empty={noCaretakers}
        summary={caretakers.roles.length > 0 && <PeopleStack read={caretakers} members={members} />}
        defaultOpen={claimedByMe}
      >
        <PeopleSummary
          entryId={entry.id}
          read={caretakers}
          members={members}
          roleNames={roleNames}
          part="caretakers"
          // The section says so already.
          bare={NOTE_BARE}
          scope={SECTIONS}
          whole={read}
          series={series}
        />
      </EntrySection>
      {event && (
        <EntrySection
          region="needs"
          title={t("sections.needsSomeone")}
          empty={needed.open.length === 0}
          summary={
            needed.open.length > 0 && (
              <span className="text-warning-ink tabular-nums" data-people-needed>
                {t("stack.needed", { count: needed.open.length })}
              </span>
            )
          }
          defaultOpen={needed.open.length > 0}
          goesEmpty
        >
          <PeopleSummary
            entryId={entry.id}
            read={needed}
            members={members}
            roleNames={roleNames}
            part="needs"
            bare={NEEDS_BARE}
            scope={SECTIONS}
            whole={read}
            series={series}
            fill={{ ensureStored }}
          />
        </EntrySection>
      )}
    </>
  );
}
