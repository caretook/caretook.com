import type { EntryPeopleRead, EntryRole } from "@caretook/data/domain";
import type { PeopleButtonProps } from "./people/PeopleButton";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { UserCog, UserPlus } from "lucide-react";
import { useMemo } from "react";
import { PeopleStack } from "~/components/members/people/PeopleStack";
import { PeopleSummary } from "~/components/members/people/PeopleSummary";
import { useEntryPeople } from "~/components/members/people/useEntryPeople";
import { useText } from "~/lib/i18n/useText";
import { EntrySection } from "./EntrySection";
import { PeopleButton } from "./people/PeopleButton";

/** The roles of the Caretakers section: an event's Going (its With reads so) and a note's With. */
const CARETAKER_ROLES: readonly EntryRole[] = ["going", "with"];
const isCaretaker = (role: EntryRole) => CARETAKER_ROLES.includes(role);

/** The people read, keeping only the roles held and open that `keep` takes. */
const partOf = (read: EntryPeopleRead, keep: (role: EntryRole) => boolean): EntryPeopleRead => ({
  ...read,
  roles: read.roles.filter(({ role }) => keep(role)),
  open: read.open.filter(({ role }) => keep(role)),
});

/**
 * The entry page's people, in two sections: **Caretakers** (an event's Going,
 * a note's With) and, on events only, **Roles** (every other role held, and
 * the roles still needed, with "I'll take it"). Each role's open need is in
 * the same section as its holders, so a claim's chip lands where its button
 * was. Closed, Caretakers shows their avatars and a count, Roles its
 * holders' avatars, the roles filled of those on it and how many are needed
 * (`PeopleStack`). A section starts open while a role in it is needed (an
 * event's Going is Caretakers'), else closed, so "I'll take it" is in view.
 * A note has no Roles section: whatever else it holds shows under
 * Caretakers, by role. Writers (`canWrite`) get each heading's button, which
 * opens the People sheet ("Add a caretaker"; "Edit roles", on its Roles needed
 * tab when it has one); others see a section only when it holds someone.
 * `needs`: the event is still to come, so its open roles show. Nothing until
 * the people are read.
 */
export function EntryPeopleSections({
  canWrite,
  ...sheet
}: PeopleButtonProps & {
  canWrite: boolean;
}) {
  const t = useText(entryMembersText);
  const { entry, needs = false } = sheet;
  const { read, ready, members, roleNames } = useEntryPeople(entry, needs);
  const event = entry.kind === "event";
  const caretakers = useMemo(() => partOf(read, (role) => !event || isCaretaker(role)), [read, event]);
  const roles = useMemo(() => partOf(read, (role) => !isCaretaker(role)), [read]);
  const button = (label: string, icon: typeof UserPlus, data: string, tab?: "needs") =>
    canWrite && <PeopleButton {...sheet} label={label} icon={icon} tab={tab} data={{ [data]: "" }} />;
  const isEmpty = (part: EntryPeopleRead) => part.roles.length === 0 && part.open.length === 0;
  // Nothing until the people are read, so "None" never flashes before them.
  if (!ready) return null;

  return (
    <>
      <EntrySection
        region="caretakers"
        title={t("sections.caretakers")}
        empty={isEmpty(caretakers)}
        summary={!isEmpty(caretakers) && <PeopleStack read={caretakers} members={members} />}
        defaultOpen={caretakers.open.length > 0}
        action={button(t("sections.addCaretaker"), UserPlus, "data-add-caretaker")}
      >
        <PeopleSummary
          entryId={entry.id}
          read={caretakers}
          members={members}
          roleNames={roleNames}
          part="caretakers"
          bare={CARETAKER_ROLES}
        />
      </EntrySection>
      {event && (
        <EntrySection
          region="roles"
          title={t("sections.roles")}
          empty={isEmpty(roles)}
          summary={!isEmpty(roles) && <PeopleStack read={roles} members={members} count="roles" />}
          defaultOpen={roles.open.length > 0}
          action={button(t("sections.editRoles"), UserCog, "data-edit-roles", needs ? "needs" : undefined)}
        >
          <PeopleSummary
            entryId={entry.id}
            read={roles}
            members={members}
            roleNames={roleNames}
            part="roles"
          />
        </EntrySection>
      )}
    </>
  );
}
