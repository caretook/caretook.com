import type { ParsedSearch } from "@caretook/data/domain";
import type { GroupPerson } from "~/lib/providers/peopleList";
import type { NamedTag } from "./loadSearch";

import { notesSnippet } from "@caretook/data/domain";
import { providers } from "@caretook/data/i18n";
import { MemberRow } from "~/components/providers";
import { useText } from "~/lib/i18n/useText";
import { useGroup } from "~/lib/app-shell/group";
import { savedNames } from "~/lib/providers/peopleList";
import { Marked, NotesSnippet } from "./resultParts";

/**
 * A member as a result: the shared `MemberRow`, their name and the line under
 * it with the matches marked, with the names they were saved under where those
 * differ, and a line from the notes about them when the match is only there.
 * It opens their page (`onOpen`: a read-only sheet, the easy roles).
 */
export function MemberResultItem({
  person,
  notes,
  search,
  onOpen,
  tags,
}: {
  person: GroupPerson;
  /** The results' notes, by the linked contact's id. */
  notes: Record<string, string>;
  search: ParsedSearch;
  onOpen?: () => void;
  tags: readonly NamedTag[];
}) {
  const t = useText(providers);
  const { id: groupId } = useGroup();
  const saved = savedNames(groupId, person);
  const line = [person.about, saved.length > 0 && t("member.savedAsLine", { names: saved.join(", ") })]
    .filter(Boolean)
    .join(" · ");
  const snippet = person.contacts
    .map(({ id }) => notesSnippet([person.name, line], notes[id], search))
    .find((found) => found);
  return (
    <MemberRow
      person={person}
      look="full"
      title={<Marked text={person.name} search={search} />}
      details={<Marked text={line} search={search} />}
      open={onOpen}
      tags={tags}
      data-result="member"
      data-result-id={person.id}
    >
      <NotesSnippet snippet={snippet ?? null} />
    </MemberRow>
  );
}
