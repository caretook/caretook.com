import { scan as scanText } from "@caretook/data/i18n";
import { Flashlight } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { setLight, watchLight } from "~/lib/native/textCapture";
import { LIGHT_HINT_MS } from "~/lib/scan/scanLight";

/**
 * TRY ONLY: the phone's own light. It comes on by itself once the camera runs (`LIGHT_AT_OPEN`), and the phone says
 * when it did, or when it went out. The first time, a line beside the button says when to turn it off, for a few
 * seconds or until the button is used. `onSay`: the person turned it on or off.
 */
export function ScanLight({ onSay }: { onSay: (on: boolean) => void }) {
  const t = useText(scanText);
  const [on, setOn] = useState(false);
  const [hint, setHint] = useState<"due" | "shown" | "gone">("due");
  useEffect(
    () =>
      watchLight((lit) => {
        setOn(lit);
        setHint((now) => (lit && now === "due" ? "shown" : lit ? now : "gone"));
      }),
    [],
  );
  useEffect(() => {
    if (hint !== "shown") return;
    const over = setTimeout(() => setHint("gone"), LIGHT_HINT_MS);
    return () => clearTimeout(over);
  }, [hint]);
  return (
    <div className="pointer-events-none absolute top-[max(0.5rem,env(safe-area-inset-top))] left-2 flex max-w-[calc(100%-5rem)] items-center gap-2">
      <Button
        pressed={on}
        size="lg"
        icon={Flashlight}
        label={t("light")}
        className="pointer-events-auto shrink-0"
        data-scan-light=""
        onClick={() => {
          setHint("gone");
          onSay(!on);
          void setLight(!on).then(setOn);
        }}
      />
      {hint === "shown" && (
        <p
          role="status"
          className="bg-base-100 text-base-content rounded-field px-3 py-2 text-sm"
          data-scan-light-hint=""
        >
          {t("lightHint")}
        </p>
      )}
    </div>
  );
}
