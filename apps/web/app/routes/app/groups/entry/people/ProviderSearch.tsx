import type { ProviderRow } from "~/lib/providers/providers.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { PROVIDER_LIMITS } from "@caretook/data/schema";
import { useMemo, useState } from "react";
import { Message } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useGroup } from "~/lib/app-shell/group";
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

/** A group provider's choice, another group's (to copy) and the new one differ before the `:` of their ids. */
const PROVIDER = "provider:";
const COPY = "copy:";
const NEW = "new:";

/**
 * The search for providers to put on an entry: the group's providers of any
 * type not on it yet, the user's other groups' matches (copied here), then the
 * typed name as a new clinician. Each pick links at once, and the box is ready
 * for the next.
 */
export function ProviderSearch({
  entryId,
  linked,
  ensureStored,
}: {
  entryId: string;
  /** The providers on it already (a draft's too). */
  linked: readonly string[];
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
}) {
  const t = useText(entryMembersText);
  const words = useWords();
  const { id: groupId, userId } = useGroup();
  const picks = useProviderPicks(entryId, ensureStored);
  const [text, setText] = useState("");
  const typed = text.trim();

  const query = providersQuery(groupId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NO_ROWS);
  const providers = useMemo(() => toProviders(rows), [rows]);
  const others = useOtherGroupProviders({ userId, groupId, enabled: true });
  const ours = pickerOptions(providers, ANY_TYPE, text, { exclude: linked }, words).map((o) => ({
    ...o,
    id: PROVIDER + o.id,
  }));
  const fromGroups = fromGroupSections(others, providers, text, undefined, words);
  const isNewName = canAddNamed(providers, text);
  const canAdd = isNewName && typed.length <= PROVIDER_LIMITS.name;
  // The new one is a section's, not the combo box's own create choice: a pick of it closes the list.
  const sections = [
    ...fromGroups.map((section) => ({
      id: `group:${section.groupId}`,
      heading: section.heading,
      options: section.options.map((o) => ({
        id: COPY + o.sourceId,
        label: o.label,
        description: o.description,
      })),
    })),
    {
      id: "typed",
      heading: t("sheet.search.newProvider"),
      options: canAdd ? [{ id: NEW, label: t("sheet.search.addProvider", { name: typed }) }] : [],
    },
  ];

  // A name that finds nobody is a contact being written; any other text is a search.
  const drafting = isNewName && !ours.length && fromGroups.every(({ options }) => !options.length);

  const select = (choice: string) => {
    setText("");
    if (choice === NEW) return picks.create(typed);
    if (choice.startsWith(PROVIDER)) return picks.link(choice.slice(PROVIDER.length));
    const sourceId = choice.slice(COPY.length);
    const from = fromGroupOption(fromGroups, sourceId);
    picks.copy(others.find((g) => g.id === from?.groupId)?.providers ?? [], sourceId);
  };

  return (
    <>
      {drafting && <span hidden data-sheet-unsaved="" />}
      <ComboBox
        label={t("sheet.providers.search")}
        placeholder={t("sheet.providers.search")}
        options={ours}
        sections={sections}
        inputValue={text}
        onInputChange={setText}
        onSelect={select}
        emptyText={t("sheet.search.noMatch")}
      />
      {picks.error && <Message tone="error">{picks.error}</Message>}
    </>
  );
}
