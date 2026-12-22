import { connections } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";
import { ChoiceSwitch } from "./ChoiceSwitch";

/** The owners' read-only choice. */
export function ReadOnlySwitch({ userId, readOnly }: { userId: string; readOnly: boolean }) {
  const t = useText(connections);
  return (
    <ChoiceSwitch
      userId={userId}
      on={readOnly}
      intent="setReadOnly"
      field="readOnly"
      label={t("assistants.readOnly.label")}
      help={t("assistants.readOnlyHelp")}
      saved={t("assistants.readOnly.saved")}
      savedOff={t("assistants.readOnly.savedOff")}
    />
  );
}
