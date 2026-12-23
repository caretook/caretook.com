import type { AssignMember, AssignPick } from "~/lib/care-groups/assignOptions";

import { groupPages, todoPages } from "@caretook/data/i18n";
import { useId, useState } from "react";
import { AssignBox } from "~/components/members/people/AssignBox";
import { ChipList, Message } from "~/components/ui";
import { memberName } from "~/lib/care-groups/memberOptions";
import { useText } from "~/lib/i18n/useText";
import { FIELD } from "./todoFormData";

/** Who it's for: nobody, whoever the assign box gives (`memberId`: the member a saved person is), or a name typed before people were saved. */
export type AssigneeChoice = (AssignPick & { memberId?: string | null }) | { name: string } | null;

/** The choice as the form's four fields, the ones not chosen empty. */
const fieldsOf = (choice: AssigneeChoice) => ({
  [FIELD.assigneeId]: choice && "userId" in choice ? choice.userId : "",
  [FIELD.contactId]: choice && "contactId" in choice ? choice.contactId : "",
  [FIELD.newPerson]: choice && "newPerson" in choice ? choice.newPerson : "",
  [FIELD.assigneeName]: choice && "name" in choice && !("contactId" in choice) ? choice.name : "",
});

const sameChoice = (a: AssigneeChoice, b: AssigneeChoice) =>
  JSON.stringify(fieldsOf(a)) === JSON.stringify(fieldsOf(b));

/**
 * Who does it: once chosen, a chip with × to clear it (unassigned again);
 * otherwise the shared assign box (`AssignBox`). A new person is saved with
 * the todo. Posts `assigneeId`, `contactId`, `newPerson` and `assigneeName`, the
 * ones not chosen empty. With `onlyChanged` it posts none while the choice is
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
  members: readonly AssignMember[];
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

  const chipLabel = () => {
    if (!choice) return "";
    const userId = "userId" in choice ? choice.userId : "memberId" in choice && choice.memberId;
    if (userId) {
      const member = members.find((m) => m.userId === userId);
      return member ? memberName(member, meId, names) : names("members.former");
    }
    return t("assignee.outside", {
      name: "newPerson" in choice ? choice.newPerson : "name" in choice ? choice.name : "",
    });
  };

  // Disabled, they aren't posted but stay where the sheet's unsaved-changes guard reads them.
  const unposted = onlyChanged && sameChoice(choice, opened);

  return (
    <div className="fieldset" data-assignee-field>
      <span id={labelId} className="fieldset-legend">
        {t("assignee.legend")}
      </span>
      {choice ? (
        <ChipList
          label={t("assignee.legend")}
          chips={[
            {
              id: "assignee",
              label: chipLabel(),
              to: null,
              removeLabel: t("assignee.clear"),
              onRemove: () => setChoice(null),
            },
          ]}
        />
      ) : (
        <div role="group" aria-labelledby={labelId}>
          <AssignBox label={t("assignee.label")} members={members} onPick={setChoice} />
        </div>
      )}
      {Object.entries(fieldsOf(choice)).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} disabled={unposted} />
      ))}
      {error && (
        <Message tone="error" data-picker-error="">
          {error}
        </Message>
      )}
    </div>
  );
}
