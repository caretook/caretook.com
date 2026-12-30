import { scan as scanText } from "@caretook/data/i18n";
import { Flashlight, type LucideProps } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { setLight, watchLight } from "~/lib/native/textCapture";

/** On, the torch is filled too: its state never hangs on colour alone. */
const FlashlightOn = (props: LucideProps) => <Flashlight {...props} fill="currentColor" />;

/**
 * The phone's own light. It comes on by itself before a scan begins, where it is dark (`lightAtOpen`), and the
 * phone says when it did, or when it went out. It stands for as long as the screen does, `shown` or not: the light
 * burns on while a scan is handed over for the next, and the phone tells of it only as it changes.
 * It stands over the camera's picture, dark in either theme, so it always has the dark theme's look: bright is on.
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
    // The theme stands round the button, not on it: a pressed button takes its colour from the theme round it.
    <div className="contents" data-theme="dark">
      <Button
        pressed={on}
        size="lg"
        icon={on ? FlashlightOn : Flashlight}
        label={t("light")}
        // Lit, the picture under it is bright too: a dark edge keeps the pale button's shape.
        className={`absolute top-[max(0.5rem,env(safe-area-inset-top))] left-2 ${on ? "border-black/50" : ""}`}
        data-scan-light=""
        onClick={() => {
          onTap(!on);
          void setLight(!on).then((lit) => {
            setOn(lit);
            onTold(lit);
          });
        }}
      />
    </div>
  );
}
