import type { ReactNode } from "react";

import { medicationPrint } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";
import { sheetType } from "./sheetType";

/** What every next sheet of a page opens with: the page's title, that it goes on, and whose it is. Paper alone. */
export function ContinuedLine({ title, children }: { title: string; children: ReactNode }) {
  const t = useText(medicationPrint);
  return (
    <p className={`mb-[2mm] hidden print:block ${sheetType.small}`} data-print-continued="">
      <span className={sheetType.boxHeading}>{t("list.continued", { title })}</span>
      {" · "}
      {children}
    </p>
  );
}
