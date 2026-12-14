import { setup } from "@caretook/data/i18n";
import { InstallSteps } from "~/components/install";
import { Sheet } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useInstallTip } from "./useInstallTip";

/** Runs `useInstallTip`, and draws the steps' sheet while they're open. A component, so the frame can load it off its first load. */
export function InstallTip({ userId }: { userId: string }) {
  const t = useText(setup);
  const { stepsOpen, closeSteps } = useInstallTip(userId);
  return (
    <Sheet
      isOpen={stepsOpen}
      onOpenChange={(open) => {
        if (!open) closeSteps();
      }}
      title={t("install.title")}
    >
      <InstallSteps />
    </Sheet>
  );
}
