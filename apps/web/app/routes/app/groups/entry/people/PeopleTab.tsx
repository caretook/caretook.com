import type { ReactNode } from "react";
import type { EntryOfPeople, useEntryPeople } from "~/components/members/people/useEntryPeople";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { PendingProviderRow } from "~/lib/timeline/entryPage.sync";
import type { Someone } from "./peopleList";
import type { PendingProviders } from "./useSheetRemovals";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { MemberAvatar } from "~/components/members";
import { isLost } from "~/components/members/people/isLost";
import { ProviderTypeIcon } from "~/components/providers";
import { Button, ConfirmDialog, IconButton, List, ListRow, Message } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { chipLabel } from "~/lib/providers/entryProvidersText";
import { entryProvidersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { roleText } from "~/lib/timeline/entryMembersText";
import { pendingProvidersQuery } from "~/lib/timeline/entryPage.sync";
import { personKey, personRows } from "./peopleList";
import { PeopleSearch } from "./PeopleSearch";
import { useSheetRemovals } from "./useSheetRemovals";

const NO_ROWS: ProviderRow[] = [];
const NO_PENDING: PendingProviderRow[] = [];

/** The entry's providers: the linked ones, else the draft's (as the page's With row reads them). */
function useSheetProviders(entryId: string, ids: readonly string[]) {
  const { id: groupId } = useGroup();
  const query = entryProvidersQuery(entryId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NO_ROWS);
  const waitingQuery = pendingProvidersQuery(groupId, ids);
  const waitingRows = useLiveQuery<PendingProviderRow>(waitingQuery.sql, waitingQuery.params, NO_PENDING);
  return useMemo(() => {
    const linked = toProviders(rows);
    // Rows read for the ids before a drop or a save stay up a moment: only those still waiting.
    return linked.length ? linked : toProviders(waitingRows).filter(({ id }) => ids.includes(id));
  }, [rows, waitingRows, ids]);
}

/** A row's icon, name and the quiet line under it. */
function RowText({
  icon,
  name,
  detail,
  muted,
}: {
  icon: ReactNode;
  name: string;
  detail: string;
  muted: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      {icon}
      <div className="min-w-0">
        <p className={`wrap-anywhere ${muted ? "text-faint" : ""}`.trim()}>{name}</p>
        <p className="text-muted text-sm">{detail}</p>
      </div>
    </div>
  );
}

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
  const providerRows = providers.map((provider) => ({ key: `provider:${provider.id}`, provider }));
  const { region, ...removals } = useSheetRemovals({
    entryId: entry.id,
    rows,
    keys: [...providerRows, ...people].map(({ key }) => key),
    pending,
    onUndoRefused,
  });
  const { confirming } = removals;

  /** Someone picked in the search: a name already there as it's written there. */
  const pick = (who: Someone) => {
    const there = people.find(({ key }) => key === personKey(who))?.person;
    onRoles(there?.type === "name" ? { name: there.name } : who);
  };

  // Focus waits on the search's place with its list closed; a typed character or ArrowDown
  // there goes into the box (the character too), which opens its list. A listener of its own:
  // the place is a group, not a control, so it takes no key handler as a prop.
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = place.current;
    if (!at) return;
    const toBox = (e: KeyboardEvent) => {
      if (e.target !== at || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowDown" || e.key.length === 1) at.querySelector("input")?.focus();
    };
    at.addEventListener("keydown", toBox);
    return () => at.removeEventListener("keydown", toBox);
  }, []);

  const removeButton = (name: string, onPress: () => void) => (
    <IconButton
      label={t("sheet.list.remove", { name })}
      icon={X}
      onPress={onPress}
      hitArea
      data-sheet-remove=""
    />
  );

  return (
    <div ref={region} className="space-y-3" data-people-tab="">
      <div
        role="group"
        aria-label={t("sheet.list.title")}
        tabIndex={-1}
        className="outline-none"
        data-people-search=""
        ref={place}
      >
        <PeopleSearch
          entryId={entry.id}
          people={entryPeople}
          linked={providers.map(({ id }) => id)}
          ensureStored={ensureStored}
          onPerson={pick}
        />
      </div>
      {(providerRows.length > 0 || people.length > 0) && (
        <List label={t("sheet.list.label")}>
          {providerRows.map(({ key, provider }) => {
            const name = chipLabel(provider, words);
            return (
              <ListRow
                key={key}
                data-sheet-row={key}
                trailing={removeButton(name, () => removals.removeProvider(key, name, provider))}
              >
                <RowText
                  icon={
                    <ProviderTypeIcon
                      type={provider.type}
                      removed={!!provider.deletedAt}
                      primary={provider.isPrimary}
                      className="size-7"
                    />
                  }
                  name={name}
                  detail={t("sheet.list.provider")}
                  muted={!!provider.deletedAt}
                />
              </ListRow>
            );
          })}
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
                      {removeButton(name, () => removals.removePerson(key, name, person))}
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
      {removals.error && <Message tone="error">{removals.error}</Message>}
      {confirming && (
        <ConfirmDialog
          open={removals.confirmOpen}
          title={t("sheet.list.confirmTitle", { name: confirming.name })}
          message={t("remove.confirmMessage")}
          confirmLabel={t("remove.confirm")}
          onConfirm={removals.confirm}
          onClose={removals.cancel}
        />
      )}
    </div>
  );
}
