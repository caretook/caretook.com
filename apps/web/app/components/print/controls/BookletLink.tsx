import { Printer } from "lucide-react";
import { Button } from "~/components/ui";
import { medicationPrint } from "@caretook/data/i18n";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useBookletLinkState } from "~/lib/booklet/bookletLink";
import { useText } from "~/lib/i18n/useText";

/**
 * The link to the care booklet, named "Print care booklet" (the print
 * pages' row). Every role that reaches a page with it can open the booklet:
 * the easy roles are kept from both (`lib/assistant/easyModeLock.ts`).
 */
export function BookletLink({ groupId }: { groupId: string }) {
  const t = useText(medicationPrint);
  const state = useBookletLinkState();
  return (
    <Button
      to={appUrls.booklet(groupId)}
      state={state}
      prefetch="render"
      variant="outlined"
      size="sm"
      icon={Printer}
      aria-label={t("controls.booklet")}
      data-print-link=""
    >
      {t("controls.booklet")}
    </Button>
  );
}
