import type { AssigneeLabel } from "@caretook/data/domain";

import { MemberAvatar } from "~/components/members";
import { Badge } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { MyAvatar } from "./MyAvatar";

/**
 * Who a todo is assigned to, as the shared member avatar: a member's
 * (theirs, or mine, read by `MyAvatar` as the label is "you"), or for a typed
 * name with no member the neutral initials of that name. Its label (the
 * member's name, "you", the typed name) is its accessible name and title.
 * An unassigned todo keeps its "Unassigned" badge: there's nobody to show.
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
  const member = assignee.type === "member" ? assignee.userId : null;
  return (
    <span
      role="img"
      aria-label={assignee.label}
      title={assignee.label}
      // Its name on hover, also in a row end that lets taps through.
      className="pointer-events-auto inline-flex shrink-0"
      data-todo-assignee={assignee.type}
    >
      {member === userId ? (
        <MyAvatar />
      ) : (
        <MemberAvatar userId={member} name={assignee.label} image={member && imageOf?.(member)} size="xs" />
      )}
    </span>
  );
}
