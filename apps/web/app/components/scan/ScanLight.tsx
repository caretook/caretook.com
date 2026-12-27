import { scan as scanText } from "@caretook/data/i18n";
import { Flashlight } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { setLight, watchLight } from "~/lib/native/textCapture";

/**
 * TRY ONLY: the phone's own light, for a dim room (the user, 2026-12-27: "Give me a quick and dirty button and let me
 * test"). Off each time the camera starts; only a tap turns it on, and the phone says when it went out by itself.
 */
export function ScanLight() {
  const t = useText(scanText);
  const [on, setOn] = useState(false);
  useEffect(() => watchLight(setOn), []);
  return (
    <Button
      pressed={on}
      size="lg"
      icon={Flashlight}
      label={t("light")}
      className="absolute top-[max(0.5rem,env(safe-area-inset-top))] left-2"
      data-scan-light=""
      onClick={() => void setLight(!on).then(setOn)}
    />
  );
}
