import type { Route } from "./+types/route";

import { QuickEntryBox } from "~/components/quick-entry";
import { useGroup } from "~/lib/app-shell/group";
import { useMySettings } from "~/lib/app-shell/me";
import { useEasyMode } from "~/lib/assistant/useEasyMode";
import Timeline from "./route";
import { COLUMN_CAP } from "./TimelineEntryList";

// Test-only: the timeline route as the box tests mount it. It stands in for
// the Jot window (the group layout's `QuickEntrySheet`), which these tests
// don't mount: a quick entry box, with the route's units and group, above the
// route's own component, for a writer in the full view (viewers get none, and
// easy mode has its own box). The loader and the rest are the route's. The
// box keeps the room above it that the header and Today card gave it on the
// page (its matching names float above the field when there's room).
export * from "./route";

export default function TimelineWithBox(props: Route.ComponentProps) {
  const { loaderData, params } = props;
  const settings = useMySettings(loaderData.userId, loaderData);
  const group = useGroup();
  const mode = useEasyMode(loaderData.userId, params.groupId, group, settings.easyMode);
  return (
    <>
      {group.canWrite && !mode.easy && (
        <div className={`pt-48 ${COLUMN_CAP}`}>
          <QuickEntryBox groupId={params.groupId} units={settings.units} />
        </div>
      )}
      <Timeline {...props} />
    </>
  );
}
