import type { DisplayMissing } from "~/lib/scan/displayRead";

import { scan as scanText } from "@caretook/data/i18n";
import { NotOnThisPhone } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * The one line where nothing reads a device's screen. Where that can be mended it says how (`NotOnThisPhone`).
 * Where it never will be, the line stands beside a scan that works all the same, so it says what the person does:
 * before a photo is there, to add one and type; over the check's photos (`checking`), why, and to type.
 */
export function DisplayWhy({ why, checking = false }: { why: DisplayMissing | null; checking?: boolean }) {
  const t = useText(scanText);
  if (!why) return null;
  if (why !== "unsupported" && why !== "website")
    return <NotOnThisPhone feature={t("display.reads")} why={why} />;
  return (
    <p className="text-muted text-sm text-balance" data-not-on-phone={why}>
      {t(checking ? `display.typed.${why}` : "display.add")}
    </p>
  );
}
