import type { TodayCardData } from "./useTodayCard";

import { timeline } from "@caretook/data/i18n";
import { CalendarCheck, UserPlus } from "lucide-react";
import { Link } from "react-router";
import { RepeatMark } from "~/components/entry";
import { appUrls } from "~/lib/app-shell/appUrls";
import { needLineText } from "~/lib/appointments/todayClaims";
import { nextEventTitle, upcomingWhen } from "~/lib/appointments/upcomingLabels";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { roleNameOf } from "~/lib/timeline/entryMembersText";
import { roleNamesOf, useGroupRoles } from "~/lib/timeline/groupRoles.sync";
import { WHO_PARAM } from "~/lib/todos/todoList";
import { TodayRow, TodayRowSkeleton } from "./TodayRow";

/**
 * The Today card's role lines: "Your next: Driver · Dialysis · Tue, Jun 15
 * 9:00 AM" (the soonest event ahead you hold a role on; it opens the event,
 * See all the Planner's `?who=mine`), then one line for the roles still open on
 * events in the next week, "Driver and Phone support needed · 2 events" (one row however
 * many roles; it and See all open the Planner's `?who=unassigned`). Each hides when empty; remembered from
 * earlier this session they're dimmed, and on a first visit a skeleton holds
 * their place.
 */
export function TodayRoleRows({
  groupId,
  roles,
  now,
}: {
  groupId: string;
  roles: TodayCardData["roles"];
  now: Date;
}) {
  const t = useText(timeline);
  const words = useWords();
  const language = useLanguage();
  const roleNames = roleNamesOf(useGroupRoles(groupId));
  if (!roles.ready) return <TodayRowSkeleton row="roles" />;
  const stale = !roles.fresh;
  const mine = appUrls.planner(groupId, { [WHO_PARAM]: "mine" });
  const unassigned = appUrls.planner(groupId, { [WHO_PARAM]: "unassigned" });
  const next = roles.next;
  const need = roles.need;
  const role = next && roleNameOf(next.role, roleNames, words);

  return (
    <>
      {next && (
        <TodayRow
          row="your-next"
          status="neutral"
          Icon={CalendarCheck}
          stale={stale}
          seeAll={mine}
          seeAllLabel={t("today.yourNextAll")}
        >
          <Link
            to={appUrls.entry(groupId, next.entry.id)}
            className="link-hover"
            data-your-next={next.entry.id}
            data-role={next.role}
          >
            {t(role === null ? "today.yourNextNoRole" : "today.yourNext", {
              role: role ?? "",
              title: nextEventTitle(next.entry, now, language),
              when: upcomingWhen(next.entry, now, {}, language),
            })}
          </Link>
          <RepeatMark seriesId={next.entry.seriesId} className="text-muted ms-1" />
        </TodayRow>
      )}
      {need && (
        <TodayRow
          row="need"
          status="neutral"
          Icon={UserPlus}
          stale={stale}
          seeAll={unassigned}
          seeAllLabel={t("today.needAll")}
        >
          <Link
            to={unassigned}
            className="link-hover"
            data-need-roles={need.roles.join(" ")}
            data-need-count={need.count}
          >
            {needLineText(need, roleNames, words)}
          </Link>
        </TodayRow>
      )}
    </>
  );
}
