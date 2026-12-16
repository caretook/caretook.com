import type { EntryOfPeople, useEntryPeople } from "~/components/members/people/useEntryPeople";
import type { Someone } from "./peopleList";
import type { PendingProviders } from "./useSheetRemovals";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { MemberAvatar } from "~/components/members";
import { isLost } from "~/components/members/people/isLost";
import { Button, List, ListRow } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { roleText } from "~/lib/timeline/entryMembersText";
import { personKey, personRows } from "./peopleList";
import { PeopleSearch } from "./PeopleSearch";
import { ProviderSheetRow, providerKey, RemovalNotes, RemoveButton, RowText, SearchPlace } from "./sheetRows";
import { useSheetProviders } from "./useSheetProviders";
import { useSheetRemovals } from "./useSheetRemovals";

/**
 * Who is on an entry, as the People sheet lists them: a row per provider
 * (linked, or a draft's), then one per person with everything they do. Each
 * row's × takes them off (`useSheetRemovals`), and Role, on a member or a typed
 * name, opens what they do (`onRoles`). Above the list is the search, whose
 * place takes focus once nobody is left (its list closed until typing or
 * ArrowDown); picking someone there opens the same.
 */
export function PeopleTab({
  entry,
  people: entryPeople,
  pending,
  ensureStored,
  onRoles,
  onUndoRefused,
}: {
  entry: EntryOfPeople;
  people: ReturnType<typeof useEntryPeople>;
  pending: PendingProviders;
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
  onRoles: (who: Someone) => void;
  /** An Undo pressed once this is gone was refused. */
  onUndoRefused?: (error: string) => void;
}) {
  const t = useText(entryMembersText);
  const words = useWords();
  const { rows, roles, roleNames, members, nameOf } = entryPeople;
  const providers = useSheetProviders(entry.id, pending.ids);
  const people = personRows(roles);
  const providerRows = providers.map((provider) => ({ key: providerKey(provider), provider }));
  const { region, ...removals } = useSheetRemovals({
    entryId: entry.id,
    rows,
    keys: [...providerRows, ...people].map(({ key }) => key),
    pending,
    onUndoRefused,
  });

  /** Someone picked in the search: a name already there as it's written there. */
  const pick = (who: Someone) => {
    const there = people.find(({ key }) => key === personKey(who))?.person;
    onRoles(there?.type === "name" ? { name: there.name } : who);
  };

  return (
    <div ref={region} className="space-y-3" data-people-tab="">
      <SearchPlace label={t("sheet.list.title")}>
        <PeopleSearch
          entryId={entry.id}
          people={entryPeople}
          linked={providers.map(({ id }) => id)}
          ensureStored={ensureStored}
          onPerson={pick}
        />
      </SearchPlace>
      {(providerRows.length > 0 || people.length > 0) && (
        <List label={t("sheet.list.label")}>
          {providerRows.map(({ key, provider }) => (
            <ProviderSheetRow key={key} provider={provider} removals={removals} />
          ))}
          {people.map(({ key, person, roles: theirs }) => {
            const name = nameOf(person);
            const userId = "userId" in person ? person.userId : null;
            const member = members.find((m) => m.user_id === userId);
            return (
              <ListRow
                key={key}
                data-sheet-row={key}
                trailing={
                  person.linkIds.length > 0 && (
                    <>
                      {person.type !== "someone" && !isLost(person) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={t("sheet.roles.buttonLabel", { name })}
                          onClick={() =>
                            onRoles(
                              person.type === "name" ? { name: person.name } : { userId: person.userId },
                            )
                          }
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
                  icon={<MemberAvatar userId={userId} name={member?.name ?? name} image={member?.image} />}
                  name={name}
                  detail={theirs.map((role) => roleText(role, roleNames, words)).join(" · ")}
                  muted={person.type === "former" || person.type === "someone"}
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
