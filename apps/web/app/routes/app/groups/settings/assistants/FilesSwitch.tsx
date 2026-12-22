import { connections } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";
import { ChoiceSwitch } from "./ChoiceSwitch";

/** The owners' choice that assistants see files (never an ID or insurance card). */
export function FilesSwitch({ userId, files }: { userId: string; files: boolean }) {
  const t = useText(connections);
  return (
    <ChoiceSwitch
      userId={userId}
      on={files}
      intent="setFiles"
      field="files"
      label={t("assistants.files.label")}
      help={t("assistants.files.help")}
      saved={t("assistants.files.saved")}
      savedOff={t("assistants.files.savedOff")}
    />
  );
}
