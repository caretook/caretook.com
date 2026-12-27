import { scan } from "@caretook/data/i18n";
import { DoubtMark } from "~/components/scan";
import { HelpButton, HelpPanel, useHelp } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** Under directions a scan filled: they are probably wrong, and a "?" opens why. */
export function DirectionsNote() {
  const t = useText(scan);
  const help = useHelp();
  return (
    <div data-directions-note="">
      <div className="mt-1 flex items-center gap-2">
        <DoubtMark words={t("filled.directions")} />
        <HelpButton label={t("filled.directionsWhy")} help={help} />
      </div>
      <HelpPanel help={help} title={t("filled.directionsWhy")}>
        <p className="text-muted text-sm">{t("filled.directionsAbout")}</p>
      </HelpPanel>
    </div>
  );
}
