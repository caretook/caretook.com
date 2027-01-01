import { Printer } from "lucide-react";
import { medicationPrint } from "@caretook/data/i18n";
import { PageBack } from "~/components/shell";
import { Button, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { BookletLink } from "./BookletLink";
import { LandscapeHint } from "./LandscapeHint";
import { usePrint } from "./usePrint";

/**
 * A print page's controls, never printed: Back (`back`), the care booklet's
 * link and Print (`usePrint`, `landscape` passed to it; its browsers that
 * don't turn the paper say so). On a
 * narrow screen the two buttons wrap under Back.
 */
export function PrintControls({
  groupId,
  back,
  landscape,
}: {
  groupId: string;
  back: { to: string; label: string };
  landscape?: boolean;
}) {
  const t = useText(medicationPrint);
  const { print, busy, error } = usePrint({ landscape });
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 print:hidden"
      data-print-controls=""
    >
      <PageBack to={back.to} label={back.label} />
      <div className="ms-auto flex flex-wrap justify-end gap-2">
        <BookletLink groupId={groupId} />
        <Button variant="primary" size="sm" icon={Printer} busy={busy} onClick={print}>
          {t("controls.print")}
        </Button>
      </div>
      {landscape && <LandscapeHint className="w-full" />}
      <Message tone="error" className="w-full">
        {error}
      </Message>
    </div>
  );
}
