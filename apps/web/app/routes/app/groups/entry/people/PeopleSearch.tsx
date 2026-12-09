import type { useEntryPeople } from "~/components/members/people/useEntryPeople";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { Someone } from "./peopleList";

import { entryMembers as entryMembersText, groupPages } from "@caretook/data/i18n";
import { ENTRY_MEMBER_LIMITS, PROVIDER_LIMITS } from "@caretook/data/schema";
import { useMemo, useState } from "react";
import { ComboBox, Message } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { assigneeOptions, canAssignName, UNASSIGNED_OPTION } from "~/lib/care-groups/memberOptions";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { fromGroupOption, fromGroupSections } from "~/lib/providers/fromGroups";
import { useOtherGroupProviders } from "~/lib/providers/otherGroupProviders.sync";
import { pickerOptions } from "~/lib/providers/providerPicker";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { canAddNamed } from "../withProviders";
import { useProviderPicks } from "./useProviderPicks";

const NO_ROWS: ProviderRow[] = [];
const ANY_TYPE = () => true;

/** What a choice is, before the `:` of its id, so a pick is never read as another kind. */
type Kind = "member" | "provider" | "copy" | "new";
const idOf = (kind: Kind, id = "") => `${kind}:${id}`;
const prefixed = <T extends { label: string; description: string }>(
  kind: Kind,
  options: readonly T[],
  id: (option: T) => string,
) => options.map((o) => ({ id: idOf(kind, id(o)), label: o.label, description: o.description }));

/**
 * One search for everyone who can go on an entry: the group's members, its
 * providers not on it yet, the user's other groups' matches, then what was
 * typed, as a new provider and as a person not in the group. A member or a
 * typed name is the caller's (`onPerson`); a provider is linked at once, and
 * the box is ready for the next.
 */
export function PeopleSearch({
  entryId,
  people: { members, meId, nameOfMember },
  linked,
  ensureStored,
  onPerson,
}: {
  entryId: string;
  people: Pick<ReturnType<typeof useEntryPeople>, "members" | "meId" | "nameOfMember">;
  /** The providers on it already (a draft's too). */
  linked: readonly string[];
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
  onPerson: (who: Someone) => void;
}) {
  const t = useText(entryMembersText);
  const names = useText(groupPages);
  const words = useWords();
  const { id: groupId, userId } = useGroup();
  const picks = useProviderPicks(entryId, ensureStored);
  const [text, setText] = useState("");
  const typed = text.trim();

  const assignable = useMemo(() => members.map((m) => ({ userId: m.user_id, name: m.name })), [members]);
  const options = assigneeOptions(assignable, text, meId, names)
    .filter(({ id }) => id !== UNASSIGNED_OPTION)
    .map(({ id }) => ({ id: idOf("member", id), label: nameOfMember(id) }));
  const canType = canAssignName(assignable, text) && typed.length <= ENTRY_MEMBER_LIMITS.name;

  const query = providersQuery(groupId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NO_ROWS);
  const providers = useMemo(() => toProviders(rows), [rows]);
  const others = useOtherGroupProviders({ userId, groupId, enabled: true });
  const ours = pickerOptions(providers, ANY_TYPE, text, { exclude: linked }, words);
  const fromGroups = fromGroupSections(others, providers, text, undefined, words);
  const canAdd = canAddNamed(providers, text) && typed.length <= PROVIDER_LIMITS.name;
  const sections = [
    {
      id: "providers",
      heading: t("sheet.search.providers"),
      options: prefixed("provider", ours, (o) => o.id),
    },
    ...fromGroups.map((section) => ({
      id: `group:${section.groupId}`,
      heading: section.heading,
      options: prefixed("copy", section.options, (o) => o.sourceId),
    })),
    {
      id: "typed",
      heading: t("sheet.search.newProvider"),
      options: canAdd ? [{ id: idOf("new"), label: t("sheet.search.addProvider", { name: typed }) }] : [],
    },
  ]
    .filter((section) => section.options.length > 0)
    // Its own section for each text: React's development build reads every field of one that
    // stays, and React Aria's throws as its list goes from every choice to the typed one's.
    .map((section) => ({ ...section, id: `${section.id}:${text}` }));

  const select = (choice: string) => {
    const id = choice.slice(choice.indexOf(":") + 1);
    setText("");
    switch (choice.slice(0, choice.indexOf(":")) as Kind) {
      case "member":
        return onPerson({ userId: id });
      case "provider":
        return picks.link(id);
      case "copy": {
        const from = fromGroupOption(fromGroups, id);
        return picks.copy(others.find((g) => g.id === from?.groupId)?.providers ?? [], id);
      }
      case "new":
        return picks.create(typed);
    }
  };

  return (
    <>
      <ComboBox
        label={t("sheet.search.label")}
        placeholder={t("sheet.search.label")}
        options={options}
        sections={sections}
        inputValue={text}
        onInputChange={setText}
        onSelect={select}
        {...(canType && {
          onCreate: (name: string) => {
            setText("");
            onPerson({ name });
          },
          createLabel: (name: string) => t("add.typed", { name }),
        })}
        emptyText={t("sheet.search.noMatch")}
      />
      {picks.error && <Message tone="error">{picks.error}</Message>}
    </>
  );
}
