import { Printer } from "lucide-react";
import { medicationPrint } from "@caretook/data/i18n";
import { PageBack } from "~/components/shell";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { canPrint } from "~/lib/native/platform";
import { BookletLink } from "./BookletLink";

/**
 * A print page's controls, never printed: Back (`back`), the care booklet's
 * link and Print (the browser's; not in the app, which can't print). On a
 * narrow screen the two buttons wrap under Back.
 */
export function PrintControls({ groupId, back }: { groupId: string; back: { to: string; label: string } }) {
  const t = useText(medicationPrint);
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 print:hidden"
      data-print-controls=""
    >
      <PageBack to={back.to} label={back.label} />
      <div className="ms-auto flex flex-wrap justify-end gap-2">
        <BookletLink groupId={groupId} />
        {canPrint() && (
          <Button variant="primary" size="sm" icon={Printer} onClick={() => window.print()}>
            {t("controls.print")}
          </Button>
        )}
      </div>
    </div>
  );
}
