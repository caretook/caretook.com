import type { AssigneeMember } from "~/lib/care-groups/memberOptions";

import { groupPages, todoPages } from "@caretook/data/i18n";
import { useId, useMemo, useState } from "react";
import { ChipList, Message } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import {
  assigneeOptions,
  canAssignName,
  memberName,
  UNASSIGNED_OPTION,
} from "~/lib/care-groups/memberOptions";
import { useText } from "~/lib/i18n/useText";
import { FIELD } from "./todoFormData";

export type AssigneeChoice =
  { kind: "none" } | { kind: "member"; userId: string } | { kind: "name"; name: string };

const sameChoice = (a: AssigneeChoice, b: AssigneeChoice) =>
  a.kind === "member"
    ? b.kind === "member" && a.userId === b.userId
    : a.kind === "name"
      ? b.kind === "name" && a.name === b.name
      : b.kind === "none";

/**
 * Who does it: once chosen, a chip with × to clear it (unassigned again);
 * otherwise a combo box over "Unassigned" and the group's members, which can
 * also take the typed name for someone outside the group: "Assign to
 * "Aunt May" (not in the group)". Posts `assigneeId` and `assigneeName`, the
 * one not chosen empty. With `onlyChanged` it posts neither while the choice is
 * the one it opened with, so an edit of something else leaves an assignee that
 * synced meanwhile alone.
 */
export function AssigneeField({
  members,
  meId,
  initial,
  onlyChanged = false,
  error,
}: {
  members: readonly AssigneeMember[];
  meId: string;
  initial: AssigneeChoice;
  /** An edit: post the assignee only when it's changed here. */
  onlyChanged?: boolean;
  error?: string;
}) {
  const t = useText(todoPages);
  const names = useText(groupPages);
  const labelId = useId();
  const [opened] = useState<AssigneeChoice>(initial);
  const [choice, setChoice] = useState<AssigneeChoice>(opened);
  const [text, setText] = useState("");
  const options = useMemo(() => assigneeOptions(members, text, meId, names), [members, text, meId, names]);

  const chosenMember = choice.kind === "member" ? members.find((m) => m.userId === choice.userId) : null;
  const chipLabel =
    choice.kind === "name"
      ? t("assignee.outside", { name: choice.name })
      : chosenMember
        ? memberName(chosenMember, meId, names)
        : names("members.former");

  // Disabled, they aren't posted but stay where the sheet's unsaved-changes guard reads them.
  const unposted = onlyChanged && sameChoice(choice, opened);

  return (
    <div className="fieldset" data-assignee-field>
      <span id={labelId} className="fieldset-legend">
        {t("assignee.legend")}
      </span>
      {choice.kind === "none" ? (
        <div role="group" aria-labelledby={labelId}>
          <ComboBox
            label={t("assignee.label")}
            placeholder={t("assignee.placeholder")}
            options={options}
            inputValue={text}
            onInputChange={setText}
            onSelect={(id) => {
              setChoice(id === UNASSIGNED_OPTION ? { kind: "none" } : { kind: "member", userId: id });
              setText("");
            }}
            emptyText={t("assignee.noMembers")}
            {...(canAssignName(members, text) && {
              onCreate: (name: string) => {
                setChoice({ kind: "name", name });
                setText("");
              },
              createLabel: (typed: string) => t("assignee.create", { name: typed }),
            })}
          />
        </div>
      ) : (
        <ChipList
          label={t("assignee.legend")}
          chips={[
            {
              id: choice.kind === "member" ? choice.userId : "name",
              label: chipLabel,
              to: null,
              removeLabel: t("assignee.clear"),
              onRemove: () => setChoice({ kind: "none" }),
            },
          ]}
        />
      )}
      <input
        type="hidden"
        name={FIELD.assigneeId}
        value={choice.kind === "member" ? choice.userId : ""}
        disabled={unposted}
      />
      <input
        type="hidden"
        name={FIELD.assigneeName}
        value={choice.kind === "name" ? choice.name : ""}
        disabled={unposted}
      />
      {error && (
        <Message tone="error" data-picker-error="">
          {error}
        </Message>
      )}
    </div>
  );
}
