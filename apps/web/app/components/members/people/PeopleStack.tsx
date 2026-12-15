import type { EntryPeopleRead, EntryPerson } from "@caretook/data/domain";
import type { StackPerson } from "~/components/ui";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { AvatarStack } from "~/components/ui";
import { useMemberLookOf } from "~/lib/care-groups/useMemberLooks";
import { formatList } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { distinctPeople } from "~/lib/timeline/entryMembersText";
import { usePeopleNames } from "./usePeopleNames";

/** Each person once, whatever roles they hold: a member by id, a typed name in any case. */
const peopleOf = (read: Pick<EntryPeopleRead, "roles">): EntryPerson[] =>
  distinctPeople(read.roles.flatMap(({ people }) => people));

/**
 * Who's on an entry at a glance: their stacked avatars (a few, then "+N",
 * named as a list for screen readers), then a count. `count="people"` counts
 * the people; `count="roles"` says the roles filled of those on it ("1 of 3")
 * and, while any is open, how many are needed ("2 needed"). A role counts
 * once: open (`read.open`, nobody current in it) or else filled. `compact` is a
 * card's or row's size. `label` goes before the count ("Going 2", "Roles 1 of
 * 3"); `avatarsLast` puts the avatars after the words, for a right-aligned
 * line (a card's end: "Roles 1 of 3 [avatars]"); `needed={false}` leaves "N needed" to a control beside it (a card's
 * claim). It runs no query: the caller reads the people
 * (`readEntryPeople`, for roles with `open`) and the group's members.
 */
export function PeopleStack({
  read,
  members,
  count = "people",
  compact = false,
  label,
  needed: showNeeded = true,
  avatarsLast = false,
}: {
  read: Pick<EntryPeopleRead, "roles" | "open">;
  members: readonly MemberRow[];
  count?: "people" | "roles";
  compact?: boolean;
  /** The words before the count. */
  label?: string;
  /** Whether it says how many are needed. */
  needed?: boolean;
  /** The avatars after the words: a right-aligned line, ending on them. */
  avatarsLast?: boolean;
}) {
  const t = useText(entryMembersText);
  const { nameOf } = usePeopleNames(members);
  const lookOf = useMemberLookOf();
  const people = peopleOf(read);
  const stack = people.map((person): StackPerson => {
    const userId = "userId" in person ? person.userId : null;
    const member = userId ? members.find((m) => m.user_id === userId) : undefined;
    return {
      id: userId ?? person.linkIds[0] ?? person.type,
      name: member?.name || nameOf(person),
      image: member?.image,
      look: userId ? lookOf(userId) : { neutral: true },
    };
  });
  // A role held only by a former member or a blanked name is open, and in `roles` too: it
  // counts as needed, not filled, and once in the total.
  const open = new Set(read.open.map(({ role }) => role));
  const filled = read.roles.filter(({ role }) => !open.has(role)).length;
  const needed = open.size;
  const avatars = stack.length > 0 && (
    <AvatarStack
      label={formatList(people.map(nameOf))}
      people={stack}
      max={3}
      size={compact ? "xs" : "row"}
    />
  );
  const text = `${compact ? "text-xs" : "text-sm"} tabular-nums`;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" data-people-stack={count}>
      {!avatarsLast && avatars}
      {label && <span className={`${text} text-muted`}>{label}</span>}
      <span className={`${text} font-semibold`} data-people-count>
        {count === "roles" ? t("stack.filled", { filled, total: filled + needed }) : people.length}
      </span>
      {count === "roles" && showNeeded && needed > 0 && (
        <span className={`${text} text-warning-ink`} data-people-needed>
          {t("stack.needed", { count: needed })}
        </span>
      )}
      {avatarsLast && avatars}
    </span>
  );
}
