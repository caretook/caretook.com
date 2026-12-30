import { settings } from "@caretook/data/i18n";
import { useEffect, useState } from "react";
import { SettingsCard } from "~/components/settings";
import { Button, SliderField } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { nativePlatform } from "~/lib/native/platform";
import { lastLightLook, type LightLook } from "~/lib/native/textCapture";
import { DEFAULT_STEP, keepLightStep, LIGHT_STEPS, lightStep, stretchOf } from "~/lib/scan/scanLight";

/** How dark it must be before the scanner's light comes on by itself: on the iPhone alone, whose light it is. */
export function ScanLightCard() {
  return nativePlatform() === "ios" ? <LightSlider /> : null;
}

function LightSlider() {
  const t = useText(settings);
  const [step, setStep] = useState(lightStep);
  const [look, setLook] = useState<LightLook | null>(null);
  useEffect(() => {
    let gone = false;
    void lastLightLook().then((last) => !gone && setLook(last));
    return () => void (gone = true);
  }, []);
  const choose = (next: number) => {
    setStep(next);
    keepLightStep(next);
  };
  const limit = LIGHT_STEPS[step];
  return (
    <SettingsCard id="scan-light" title={t("scanLight.title")}>
      <SliderField
        labelledBy="scan-light-heading"
        steps={LIGHT_STEPS.length}
        value={step}
        onChange={choose}
        says={t(`scanLight.says.${stretchOf(step)}`)}
        ends={[t("scanLight.never"), t("scanLight.always")]}
      />
      {look && (
        <p className="text-muted text-sm" data-light-look="">
          {t(look.on ? "scanLight.lookOn" : "scanLight.lookOff", {
            seen: look.seen?.toFixed(1) ?? "?",
            limit: typeof limit === "number" ? limit.toFixed(1) : t(`scanLight.${limit!}`),
          })}
        </p>
      )}
      {step !== DEFAULT_STEP && (
        <Button size="sm" variant="ghost" className="-ml-3 self-start" onClick={() => choose(DEFAULT_STEP)}>
          {t("scanLight.reset")}
        </Button>
      )}
    </SettingsCard>
  );
}
