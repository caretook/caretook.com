import { Printer } from "lucide-react";
import { Button } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";

/**
 * The link to the care booklet, named "Print care booklet". `short` shows
 * only "Print", where no other Print is beside it (the profile's header).
 * Every role that reaches a page with it can open the booklet: the easy roles
 * are kept from both (`lib/assistant/easyModeLock.ts`).
 */
export function BookletLink({ groupId, short = false }: { groupId: string; short?: boolean }) {
  return (
    <Button
      to={appUrls.booklet(groupId)}
      prefetch="render"
      size="sm"
      icon={Printer}
      aria-label="Print care booklet"
      data-print-link=""
    >
      {short ? "Print" : "Print care booklet"}
    </Button>
  );
}
