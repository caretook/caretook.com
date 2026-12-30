import type { AssignMember, AssignPerson, AssignPick } from "~/lib/care-groups/assignOptions";
import type { HelpedBeforeRow } from "~/lib/providers/assignees.sync";
import type { ReactNode } from "react";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { MemberAvatar } from "~/components/members/MemberAvatar";
import { ProviderTypeIcon } from "~/components/providers/ProviderTypeIcon";
import { onSheetKept } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useGroup } from "~/lib/app-shell/group";
import { assignSections, mayAdd } from "~/lib/care-groups/assignOptions";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { helpedBeforeQuery, toAssignPeople } from "~/lib/providers/assignees.sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";

const NO_PEOPLE: HelpedBeforeRow[] = [];

/** The list's tallest, in px: a small group's members, then the first who helped before, without a scroll. */
const LIST_MAX_HEIGHT = 420;

/** The Add row's mark, in the column of the avatars and kind chips. */
const ADD_MARK = (
  <span className="border-base-300 grid size-8 place-items-center rounded-full border">
    <Plus className="size-4" />
  </span>
);

/**
 * The one box that gives someone something to do: the group's members, the
 * saved people who helped before, any other saved person once typed, and
 * last the typed name as a new person (`assignSections`). Each has its mark:
 * a member's avatar, a saved person's kind chip, a plus. A writer's.
 */
export function AssignBox({
  label,
  members,
  without,
  only,
  onPick,
  onClose,
  focusOnMount,
  keepsDraft = false,
}: {
  /** The field's accessible name. */
  label: string;
  members: readonly AssignMember[];
  /** Ids of members and people who are in it already. */
  without?: readonly string[];
  /** Offers members alone, or saved people alone (every one, past ones too, before anything is typed), and adds nobody. */
  only?: "members" | "people";
  /** `person`: the saved one picked, whole. */
  onPick: (pick: AssignPick, person?: AssignPerson) => void;
  onClose?: (reason: "blur" | "escape") => void;
  focusOnMount?: boolean;
  /** In a sheet with no form to guard: closing it asks about a typed name that finds nobody (`data-sheet-unsaved`). */
  keepsDraft?: boolean;
}) {
  const t = useText(entryMembersText);
  const words = useWords();
  const { id: groupId, userId: meId } = useGroup();
  const [text, setText] = useState("");
  const query = helpedBeforeQuery(groupId, only === "people");
  const { rows } = useLiveRows<HelpedBeforeRow>(query.sql, query.params, NO_PEOPLE);
  const people = useMemo(() => toAssignPeople(rows), [rows]);
  const sections = useMemo(() => {
    const marks = new Map<string, ReactNode>([
      ...members.map(
        (m) =>
          [m.userId, <MemberAvatar userId={m.userId} name={m.name} image={m.image} size="md" />] as const,
      ),
      ...people.map(
        (p) => [p.id, <ProviderTypeIcon type={p.type} past={p.past} className="size-8" />] as const,
      ),
    ]);
    return assignSections({ members, people, meId, without, only }, text, words).map((section) => ({
      ...section,
      options: section.options.map((option) => ({ ...option, mark: marks.get(option.id) })),
    }));
  }, [members, people, meId, without, only, text, words]);
  // Whatever its length: one too long to add is still words someone typed.
  const drafting = !only && text.trim() !== "" && sections.every(({ options }) => !options.length);
  const mark = useRef<HTMLSpanElement>(null);
  /**
   * Leaving the box closes it, and the name goes with it; but not for the sheet's Close or its "Discard
   * changes?", which asks about that name. Kept, the cursor is back in the box.
   */
  const close = (reason: "blur" | "escape", to?: Element | null) => {
    const asks = drafting && to?.closest("dialog, [data-sheet-title]");
    if (reason !== "blur" || !asks) return onClose?.(reason);
    const input = mark.current?.parentElement?.querySelector<HTMLElement>("[role=combobox]");
    const stop = onSheetKept(() => {
      stop();
      // After the question's own return of the focus.
      requestAnimationFrame(() => input?.focus());
    });
  };
  const pick = (picked: AssignPick, person?: AssignPerson) => {
    setText("");
    onPick(picked, person);
  };
  return (
    <>
      {drafting && (
        <span
          ref={mark}
          hidden
          data-sheet-unsaved={keepsDraft ? "" : undefined}
          data-blur-drops={onClose ? "" : undefined}
        />
      )}
      <ComboBox
        label={label}
        placeholder={t("assign.placeholder")}
        options={[]}
        sections={sections}
        inputValue={text}
        onInputChange={setText}
        onSelect={(id) => {
          const person = people.find((p) => p.id === id);
          if (person) pick({ contactId: person.id, name: person.name }, person);
          else pick({ userId: id });
        }}
        {...(!only &&
          mayAdd(text) && {
            onCreate: (name: string) => pick({ newPerson: name }),
            createLabel: (name: string) => t("assign.add", { name }),
            createMark: ADD_MARK,
          })}
        emptyText={t("assign.none")}
        listMaxHeight={LIST_MAX_HEIGHT}
        onClose={onClose && close}
        focusOnMount={focusOnMount}
      />
    </>
  );
}
