import { common, scan as scanText } from "@caretook/data/i18n";
import { Check } from "lucide-react";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * A page's aside, once over its rows: the lines no row took, word for word as printed, and the one tap that
 * says they change none of the rows. Until the tap it has the ground of a printed line to look at, for it is
 * what holds the rows' ticks back. After it (`waved`) it keeps its place and height, muted, the button's place
 * saying what was said with an Undo: the only printed thing nobody read stays in sight until the rows are
 * added, and nothing jumps under the finger. Nothing where there are no lines.
 */
export function ReviewAside({
  lines,
  waved,
  disabled,
  onNone,
  onUndo,
}: {
  lines: readonly string[];
  waved: boolean;
  disabled?: boolean;
  onNone: () => void;
  onUndo: () => void;
}) {
  const t = useText(scanText);
  const kit = useText(common);
  if (!lines.length) return null;
  return (
    <div
      className={`rounded-box my-2 space-y-2 border p-3 ${
        waved ? "border-base-300 text-muted" : "bg-warning/20 border-transparent"
      }`}
      data-scan-aside={waved ? "waved" : "asked"}
    >
      <p className="text-sm">{t("review.aside", { count: lines.length })}</p>
      {/* As printed: a line is never described or cut short. */}
      <ul className="text-sm font-medium wrap-anywhere">
        {lines.map((line) => (
          <li key={line} className="whitespace-pre-wrap">
            {line}
          </li>
        ))}
      </ul>
      {waved ? (
        // One line at a phone's width in either language: the block is as tall as before the tap.
        <div className="flex min-h-8 items-center gap-x-1.5 text-sm" data-scan-aside-said="">
          <Check aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0">{t("review.asideNone")}</span>
          <Button
            size="sm"
            variant="ghost"
            // As tall to the finger as the button it stands for, in the same line.
            className="-my-1 -me-2 min-h-10 shrink-0 px-2"
            disabled={disabled}
            data-scan-aside-undo=""
            onClick={onUndo}
          >
            {kit("kit.undo")}
          </Button>
        </div>
      ) : (
        <Button size="sm" disabled={disabled} data-scan-aside-none="" onClick={onNone}>
          {t("review.asideNone")}
        </Button>
      )}
    </div>
  );
}
