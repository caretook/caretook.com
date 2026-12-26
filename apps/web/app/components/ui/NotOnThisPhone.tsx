import { common } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/**
 * Where a camera or microphone feature would be, on a phone that can't run it: one short line, the same for
 * every such feature, beside the way that does work there (typing). `feature` names what it would be;
 * `why`: a newer system would bring it (`update`), this phone never will (`unsupported`), or the phone can and
 * Apple Intelligence is switched off (`off`). Nothing about the
 * phone is kept to say it. Where it wraps its rows are about even, so no word stands alone.
 */
export function NotOnThisPhone({ feature, why }: { feature: string; why: "update" | "unsupported" | "off" }) {
  const t = useText(common);
  return (
    <p className="text-muted text-sm text-balance" data-not-on-phone={why}>
      <span className="font-medium">{feature}</span>: {t(`phone.${why}`)}
    </p>
  );
}
