import type { AssigneeLabel } from "@caretook/data/domain";

import { ROW_END_AVATAR } from "~/components/entry/RowEnd";
import { MemberAvatar } from "~/components/members";
import { ProviderTypeIcon } from "~/components/providers/ProviderTypeIcon";
import { Badge } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { firstNameOf } from "~/lib/care-groups/personName";
import { isProviderType } from "~/lib/providers/providers.sync";
import { MyAvatar } from "./MyAvatar";

/**
 * Who a todo is assigned to, as the shared member avatar: a member's
 * (theirs, or mine, read by `MyAvatar` as the label is "you"), or for a typed
 * name with no member the neutral initials of that name. Its label (the
 * member's name, "you", the typed name) is its accessible name and title.
 * A saved person shows their kind's icon and first name, so they never read
 * as a member; their full name is the accessible name. An unassigned todo keeps its "Unassigned" badge: there's nobody to show.
 * The avatar sits in the row end's avatar cell (`ROW_END_AVATAR`), centred
 * under the row's ⋯, at an author's size (`row`), as on the timeline and the Planner's cards.
 */
export function TodoAssignee({
  assignee,
  imageOf,
}: {
  assignee: AssigneeLabel;
  /** A member's picture. */
  imageOf?: (userId: string) => string | null | undefined;
}) {
  const { userId } = useGroup();
  if (assignee.type === "none") {
    return (
      <Badge className="whitespace-nowrap" data-todo-assignee="none">
        {assignee.label}
      </Badge>
    );
  }
  if (assignee.type === "contact") {
    const { kind, label } = assignee;
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        className="text-muted pointer-events-auto flex max-w-40 min-w-0 items-center gap-1.5 text-sm"
        data-todo-assignee="contact"
      >
        {/* A kind this build doesn't know, and a deleted person: the plain one. */}
        <ProviderTypeIcon type={isProviderType(kind) ? kind : "person"} removed={!kind} className="size-6" />
        <span className="truncate">{kind ? firstNameOf(label) : label}</span>
      </span>
    );
  }
  const member = assignee.type === "member" ? assignee.userId : null;
  return (
    <span
      role="img"
      aria-label={assignee.label}
      title={assignee.label}
      // Its name on hover, also in a row end that lets taps through.
      className={`pointer-events-auto ${ROW_END_AVATAR}`}
      data-todo-assignee={assignee.type}
    >
      {member === userId ? (
        <MyAvatar size="row" />
      ) : (
        <MemberAvatar userId={member} name={assignee.label} image={member && imageOf?.(member)} size="row" />
      )}
    </span>
  );
}
