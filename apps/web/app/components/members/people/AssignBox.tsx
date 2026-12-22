import type { AssignMember, AssignPick } from "~/lib/care-groups/assignOptions";
import type { HelpedBeforeRow } from "~/lib/providers/assignees.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useMemo, useState } from "react";
import { ComboBox } from "~/components/ui/combobox";
import { useGroup } from "~/lib/app-shell/group";
import { assignSections, mayAdd } from "~/lib/care-groups/assignOptions";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { helpedBeforeQuery, toAssignPeople } from "~/lib/providers/assignees.sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";

const NO_PEOPLE: HelpedBeforeRow[] = [];

/**
 * The one box that gives someone something to do: the group's members, the
 * saved people who helped before, any other saved person once typed, and
 * last the typed name as a new person (`assignSections`). A writer's.
 */
export function AssignBox({
  label,
  members,
  without,
  onPick,
  onClose,
  focusOnMount,
}: {
  /** The field's accessible name. */
  label: string;
  members: readonly AssignMember[];
  /** Ids of members and people who are in it already. */
  without?: readonly string[];
  onPick: (pick: AssignPick) => void;
  onClose?: (reason: "blur" | "escape") => void;
  focusOnMount?: boolean;
}) {
  const t = useText(entryMembersText);
  const words = useWords();
  const { id: groupId, userId: meId } = useGroup();
  const [text, setText] = useState("");
  const query = helpedBeforeQuery(groupId);
  const { rows } = useLiveRows<HelpedBeforeRow>(query.sql, query.params, NO_PEOPLE);
  const people = useMemo(() => toAssignPeople(rows), [rows]);
  const sections = useMemo(
    () => assignSections({ members, people, meId, without }, text, words),
    [members, people, meId, without, text, words],
  );
  const pick = (picked: AssignPick) => {
    setText("");
    onPick(picked);
  };
  return (
    <ComboBox
      label={label}
      placeholder={t("assign.placeholder")}
      options={[]}
      sections={sections}
      inputValue={text}
      onInputChange={setText}
      onSelect={(id) => {
        const person = people.find((p) => p.id === id);
        pick(person ? { contactId: person.id, name: person.name } : { userId: id });
      }}
      {...(mayAdd(text) && {
        onCreate: (name: string) => pick({ newPerson: name }),
        createLabel: (name: string) => t("assign.add", { name }),
      })}
      emptyText={t("assign.none")}
      onClose={onClose}
      focusOnMount={focusOnMount}
    />
  );
}
