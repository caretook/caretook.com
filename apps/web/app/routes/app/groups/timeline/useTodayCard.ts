import type { UnitChoices } from "@caretook/data/schema";
import type { LatestVital } from "~/lib/core/rpc";
import type { TimelineData } from "./useTimelineData";
import type { TodayRow, TodayStatus } from "./todayStatus";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { WindowNeedRow } from "~/lib/timeline/entryNeeds.sync";
import type { EntryRow, MemberRow } from "~/lib/timeline/timeline.sync";

import { clockText } from "@caretook/data/domain";
import { formatReading } from "@caretook/data/schema";
import { useMemo, useState } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useWords } from "~/lib/i18n/useWords";
import { needLines, yourNext } from "~/lib/appointments/todayClaims";
import { todayRolesQueries } from "~/lib/appointments/todayClaims.sync";
import { localTimeZone } from "~/lib/core/format";
import { useNow } from "~/lib/live-notes/editors.sync";
import { useRememberedQuery } from "~/lib/sync/useRememberedQuery";
import { toEntryMemberLink } from "~/lib/timeline/entryMembers.sync";
import { membersQuery, toTimelineEntries } from "~/lib/timeline/timeline.sync";
import { attentionCounts, todayStatus, todaySummary } from "./todayStatus";
import { useMedicationStrip } from "./useMedicationStrip";
import { useTodoStrip } from "./useTodoStrip";

/** How often the role lines follow the clock: an event leaves them within this long of its end. */
const ROLES_TICK_MS = 60_000;

/**
 * The Today card's role lines, live through the tile cache (remembered for
 * the session, like the other rows): `next`, the soonest event still ahead
 * that the reader holds a role on, and `needs`, per role, how many events in
 * the next week still need someone in it (`todayClaims.ts`). `ready` once
 * every read has an answer (before that both are empty), `fresh` once they
 * are all live.
 */
export function useTodayRoles(groupId: string) {
  const { userId } = useGroup();
  const now = useNow(ROLES_TICK_MS);
  const queries = todayRolesQueries(groupId, now);
  const entries = useRememberedQuery<EntryRow>({ groupId, name: "todayRoles:entries" }, queries.entries);
  const people = useRememberedQuery<EntryMemberRow>({ groupId, name: "todayRoles:people" }, queries.people);
  const needed = useRememberedQuery<WindowNeedRow>({ groupId, name: "todayRoles:needs" }, queries.needs);
  const members = useRememberedQuery<MemberRow>(
    { groupId, name: "todayRoles:members" },
    membersQuery(groupId),
  );
  const reads = [entries, people, needed, members];
  const ready = reads.every((read) => read.value !== undefined);
  const fresh = reads.every((read) => read.fresh);
  const lines = useMemo(() => {
    if (!entries.value || !people.value || !needed.value || !members.value) return { next: null, needs: [] };
    const at = new Date(now);
    const events = toTimelineEntries(entries.value);
    const links = people.value.flatMap((row) =>
      row.entry_id ? [{ ...toEntryMemberLink(row), entryId: row.entry_id }] : [],
    );
    const needs = needed.value.flatMap((row) =>
      row.entry_id ? [{ role: row.role, entryId: row.entry_id }] : [],
    );
    const memberIds = new Set(members.value.map((m) => m.user_id));
    return {
      next: yourNext(events, links, userId, at, memberIds),
      needs: needLines(events, needs, links, at, memberIds),
    };
  }, [entries.value, people.value, needed.value, members.value, now, userId]);
  return { ...lines, ready, fresh };
}

/**
 * The Today card's data: its rows' contents and statuses, the collapsed
 * line, and the collapse switch (collapsed on every load, the server's
 * render too; a tap opens it until the page is left or reloaded).
 *
 * - `vitals`: every type's newest reading, newest first (empty: no row);
 * - `next`: the next appointment (null: no row);
 * - `medications` and `todos`: the strips' hooks, remembered for the session
 *   (`ready`: known, so a row or nothing; `fresh`: read live, else dimmed);
 * - `status`: each row's urgency (`todayStatus`), at the passes' clock;
 * - `summary`: the collapsed line (`todaySummary`): overdue and due-soon
 *   counts first (`attentionCounts`), then the rest;
 * - `roles`: the role lines (`useTodayRoles`): your next and the open needs;
 * - `empty`: every row known and none to show (the card hides).
 */
export function useTodayCard({
  groupId,
  latestVitals,
  next,
  units,
}: {
  groupId: string;
  latestVitals: LatestVital[];
  next: TimelineData["next"];
  units: UnitChoices;
}) {
  const words = useWords();
  const medications = useMedicationStrip(groupId);
  const todos = useTodoStrip(groupId);
  const roles = useTodayRoles(groupId);
  const { now } = medications;
  const zone = localTimeZone();

  const vitals = [...latestVitals].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const newest = vitals[0];
  const meds = medications.strip;
  const todo = todos.strip;

  const rows = {
    vitals: newest && { kind: "vitals", latestAt: newest.occurredAt },
    appointment: next.next && { kind: "appointment", entry: next.next },
    medications: meds && { kind: "medications", dueAt: meds.tomorrow ? null : meds.pass.at },
    todos: todo && { kind: "todos", overdue: todo.state === "overdue" },
  } satisfies Record<string, TodayRow | null | undefined>;
  const status: Record<keyof typeof rows, TodayStatus> = {
    vitals: rows.vitals ? todayStatus(rows.vitals, now, zone) : "neutral",
    appointment: rows.appointment ? todayStatus(rows.appointment, now, zone) : "neutral",
    medications: rows.medications ? todayStatus(rows.medications, now, zone) : "neutral",
    todos: rows.todos ? todayStatus(rows.todos, now, zone) : "neutral",
  };
  const [collapsed, setCollapsed] = useState(true);

  const summary = todaySummary(
    {
      counts: attentionCounts({
        doses: medications.ready ? medications.slots : [],
        todos: todos.ready ? todos.todos : [],
        appointment: next.next,
        now,
        timeZone: todos.timeZone,
      }),
      vital: newest ? formatReading(newest.reading, units, words) : null,
      appointments: next.today,
      medications: meds && meds.state === "next" ? clockText(meds.pass.time, words) : null,
      todos: todo ? todo.more + 1 : 0,
    },
    words,
  );

  const empty =
    !newest &&
    !next.next &&
    medications.ready &&
    !meds &&
    todos.ready &&
    !todo &&
    roles.ready &&
    !roles.next &&
    !roles.needs.length;
  return { vitals, next, medications, todos, roles, status, summary, empty, collapsed, setCollapsed };
}

export type TodayCardData = ReturnType<typeof useTodayCard>;
