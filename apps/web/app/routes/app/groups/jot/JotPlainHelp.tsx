import { jotHelp } from "@caretook/data/i18n";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { Card } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** What both help pages say where Jot is a plain note box: it saves what's written, with no examples or words. */
export function JotPlainHelp() {
  const t = useText(jotHelp);
  return (
    <Card id="plain" title={t("plain.title")}>
      <p className="text-sm" data-jot-plain="">
        {t("plain.about", { jot: JOT })}
      </p>
    </Card>
  );
}
