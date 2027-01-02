import { scan as scanText } from "@caretook/data/i18n";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useText } from "~/lib/i18n/useText";

/** One ground for all that stands there: white on a white label can't be read, whatever its shadow. */
const GROUND =
  "bg-neutral/90 text-neutral-content rounded-2xl px-3 py-2 text-center text-xl leading-6 font-semibold";

/** The middle of the scan's box, where the eye is. What stands there takes no tap, and the band says it in full. */
const MIDDLE = "absolute inset-0 flex flex-col items-center justify-center p-2";

/**
 * A few words in the middle of the scan's box, for as long as the scan waits for the person to do that (the user,
 * 2027-01-02: "they are looking at the center of the scanner"). One at a time, and nothing of a button's look.
 */
export function ScanSign({ children }: { children: ReactNode }) {
  return (
    <div data-scan-sign="" className={MIDDLE}>
      <p className={`${GROUND} text-balance`}>{children}</p>
    </div>
  );
}

const FROM = 3;
/** No seconds (the user): three of them pass while an iPhone gets its camera ready for the photo, and add no wait. */
const BEAT_MS = 500;
/**
 * While a photo is taken: "Hold still" and 3, 2, 1, the 1 standing until the phone has the photo (`shot`), then a
 * check for a moment. `counts`: whether the phone says so; with no number else.
 */
export function ScanCount({ counts, shot }: { counts: boolean; shot: boolean }) {
  const t = useText(scanText);
  const [left, setLeft] = useState(FROM);
  useEffect(() => {
    if (!counts || left === 1) return;
    const timer = setTimeout(() => setLeft(left - 1), BEAT_MS);
    return () => clearTimeout(timer);
  }, [counts, left]);
  if (shot)
    return (
      <div data-scan-count="shot" className={MIDDLE}>
        <Check className={`size-20 ${GROUND}`} strokeWidth={3} />
      </div>
    );
  return (
    <div data-scan-count={counts ? left : ""} className={MIDDLE}>
      <p className={GROUND}>
        {t("sign.hold")}
        {counts && <span className="block text-[4rem] leading-none font-bold tabular-nums">{left}</span>}
      </p>
    </div>
  );
}
