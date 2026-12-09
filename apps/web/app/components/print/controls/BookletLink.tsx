import { Printer } from "lucide-react";
import { Button } from "~/components/ui";
import { medicationPrint } from "@caretook/data/i18n";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";

/**
 * The link to the care booklet, named "Print care booklet". `short` shows
 * only "Print", where no other Print is beside it (the profile's header).
 * Every role that reaches a page with it can open the booklet: the easy roles
 * are kept from both (`lib/assistant/easyModeLock.ts`).
 */
export function BookletLink({ groupId, short = false }: { groupId: string; short?: boolean }) {
  const t = useText(medicationPrint);
  return (
    <Button
      to={appUrls.booklet(groupId)}
      prefetch="render"
      size="sm"
      icon={Printer}
      aria-label={t("controls.booklet")}
      data-print-link=""
    >
      {short ? t("controls.print") : t("controls.booklet")}
    </Button>
  );
}
