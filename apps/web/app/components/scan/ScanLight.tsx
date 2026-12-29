import { scan as scanText } from "@caretook/data/i18n";
import { Flashlight } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { setLight, watchLight } from "~/lib/native/textCapture";

/**
 * The phone's own light. It comes on by itself before a scan begins, where it is dark (`LIGHT_AT_OPEN`), and the
 * phone says when it did, or when it went out. It stands for as long as the screen does, `shown` or not: the light
 * burns on while a scan is handed over for the next, and the phone tells of it only as it changes.
 * `onTap`: what the person asked for. `onTold`: what the phone answered to it.
 */
export function ScanLight({
  shown,
  onTap,
  onTold,
}: {
  shown: boolean;
  onTap: (on: boolean) => void;
  onTold: (on: boolean) => void;
}) {
  const t = useText(scanText);
  const [on, setOn] = useState(false);
  useEffect(() => watchLight(setOn), []);
  if (!shown) return null;
  return (
    <Button
      pressed={on}
      size="lg"
      icon={Flashlight}
      label={t("light")}
      className="absolute top-[max(0.5rem,env(safe-area-inset-top))] left-2"
      data-scan-light=""
      onClick={() => {
        onTap(!on);
        void setLight(!on).then((lit) => {
          setOn(lit);
          onTold(lit);
        });
      }}
    />
  );
}
