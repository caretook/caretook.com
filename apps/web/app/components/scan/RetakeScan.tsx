import type { PanelKind } from "@caretook/data/domain";
import type { OneReader, ScanFound } from "~/lib/scan/scanFound";

import { scan } from "@caretook/data/i18n";
import { Camera } from "lucide-react";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { ScanScreen } from "./ScanScreen";

/**
 * "Retake photo", at the right of a check's table: the one way back to the camera from a scanned panel's check. `first`:
 * the panel was read live, and no photo of it was taken yet.
 */
export function RetakePhoto({
  first,
  disabled,
  onPress,
}: {
  first: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const t = useText(scan);
  return (
    <Button
      variant="ghost"
      className="min-h-11 shrink-0 px-2"
      icon={Camera}
      disabled={disabled}
      data-scan-retake=""
      onClick={onPress}
    >
      {t(first ? "photo" : "panel.retake")}
    </Button>
  );
}

/** The scanner at a panel's photo, over the check that wants another: nothing but that photo is taken or read. */
export function RetakeScan<Kind extends string>({
  reader,
  panel,
  first,
  onTaken,
  onCancel,
}: {
  reader: OneReader<Kind>;
  panel: PanelKind;
  /** As `RetakePhoto` has it. */
  first: boolean;
  onTaken: (found: ScanFound<Kind>) => void;
  onCancel: () => void;
}) {
  const t = useText(scan);
  const title = t(first ? "photo" : "panel.retake");
  return (
    <ScanScreen
      readers={[reader]}
      retakes={panel}
      pastes={false}
      words={{ title, sheet: title, how: "", nothing: t("panel.missedRows") }}
      onDone={onTaken}
      onCancel={onCancel}
    />
  );
}
