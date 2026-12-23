import type { EntryPerson } from "@caretook/data/domain";
import type { EntryOfPeople, useEntryPeople } from "~/components/members/people/useEntryPeople";
import type { Someone } from "./peopleList";

import { isHolding } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { MemberAvatar } from "~/components/members";
import { ContactIcon } from "~/components/members/people/ContactMark";
import { isLost } from "~/components/members/people/isLost";
import { Button, List, ListRow } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { roleNameOf } from "~/lib/timeline/entryMembersText";
import { personRows } from "./peopleList";
import { PeopleSearch } from "./PeopleSearch";
import { RemovalNotes, RemoveButton, RowText, SearchPlace } from "./sheetRows";
import { useSheetRemovals } from "./useSheetRemovals";

/** Someone listed, as their step takes them; null for a blanked name. */
const someoneOf = (person: EntryPerson, name: string): Someone | null => {
  if ("userId" in person) return { userId: person.userId };
  if (person.type === "contact") return { contactId: person.contactId, name };
  return person.type === "name" ? { name: person.name } : null;
};

/**
 * The caretakers on an entry, as the People sheet lists them: one row per
 * person with everything they do. Each row's × takes them off
 * (`useSheetRemovals`), and Role, on anyone who can hold one, opens what they
 * do (`onRoles`). Above the list is the search, whose place takes focus once
 * nobody is left (its list closed until typing or ArrowDown); picking someone
 * there opens the same.
 */
export function PeopleTab({
  entry,
  people: entryPeople,
  onRoles,
  onUndoRefused,
}: {
  entry: EntryOfPeople;
  people: ReturnType<typeof useEntryPeople>;
  onRoles: (who: Someone) => void;
  /** An Undo pressed once this is gone was refused. */
  onUndoRefused?: (error: string) => void;
}) {
  const t = useText(entryMembersText);
  const words = useWords();
  const { rows, roles, roleNames, members, nameOf } = entryPeople;
  const people = personRows(roles);
  const { region, ...removals } = useSheetRemovals({
    entryId: entry.id,
    rows,
    keys: people.map(({ key }) => key),
    onUndoRefused,
  });

  return (
    <div ref={region} className="space-y-3" data-people-tab="">
      <SearchPlace label={t("sheet.search.label")}>
        <PeopleSearch people={entryPeople} onPerson={onRoles} />
      </SearchPlace>
      {people.length > 0 && (
        <List label={t("sheet.list.label")}>
          {people.map(({ key, person, roles: theirs }) => {
            const name = nameOf(person);
            const userId = "userId" in person ? person.userId : null;
            const member = members.find((m) => m.user_id === userId);
            const someone = someoneOf(person, name);
            return (
              <ListRow
                key={key}
                data-sheet-row={key}
                trailing={
                  person.linkIds.length > 0 && (
                    <>
                      {someone && !isLost(person) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={t("sheet.roles.buttonLabel", { name })}
                          onClick={() => onRoles(someone)}
                          data-person-role=""
                        >
                          {t("sheet.roles.button")}
                        </Button>
                      )}
                      <RemoveButton name={name} onPress={() => removals.removePerson(key, name, person)} />
                    </>
                  )
                }
              >
                <RowText
                  icon={
                    person.type === "contact" ? (
                      <ContactIcon contact={person.contact} className="size-7" />
                    ) : (
                      <MemberAvatar userId={userId} name={member?.name ?? name} image={member?.image} />
                    )
                  }
                  name={name}
                  detail={theirs.flatMap((role) => roleNameOf(role, roleNames, words) ?? []).join(" · ")}
                  muted={!isHolding(person)}
                />
              </ListRow>
            );
          })}
        </List>
      )}
      <RemovalNotes removals={removals} />
    </div>
  );
}
