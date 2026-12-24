import { scan as scanText } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * A page's aside, once over its rows: the lines no row took, word for word as printed, and the one tap that
 * says they change none of the rows. Nothing where there are none.
 */
export function ReviewAside({
  lines,
  disabled,
  onNone,
}: {
  lines: readonly string[];
  disabled?: boolean;
  onNone: () => void;
}) {
  const t = useText(scanText);
  if (!lines.length) return null;
  return (
    <div className="border-base-300 rounded-box my-2 space-y-2 border p-3" data-scan-aside="">
      <p className="text-sm">{t("review.aside", { count: lines.length })}</p>
      {/* As printed: a line is never described or cut short. */}
      <ul className="text-sm font-medium wrap-anywhere">
        {lines.map((line) => (
          <li key={line} className="whitespace-pre-wrap">
            {line}
          </li>
        ))}
      </ul>
      <Button size="sm" disabled={disabled} data-scan-aside-none="" onClick={onNone}>
        {t("review.asideNone")}
      </Button>
    </div>
  );
}
