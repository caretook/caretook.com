import { common, scan as scanText } from "@caretook/data/i18n";
import { Check } from "lucide-react";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * What holds rows unticked for good, once over the rows, in the aside's own look: lines that may say a medicine
 * was stopped or changed, or lines nothing read, word for word; or, with no line to show, that the `order` of
 * the directions isn't proved. No tap waves it off: the person ticks the rows that are right. Nothing where
 * there is nothing to say.
 */
export function ReviewHeld({
  kind,
  lines = [],
}: {
  kind: "state" | "unread" | "order";
  lines?: readonly string[];
}) {
  const t = useText(scanText);
  if (kind !== "order" && !lines.length) return null;
  return (
    <div className="rounded-box bg-warning/20 my-2 space-y-2 p-3" data-scan-held={kind}>
      <p className="text-sm">
        {kind === "order"
          ? t("review.heldOrder")
          : t(kind === "state" ? "review.heldState" : "review.heldUnread", { count: lines.length })}
      </p>
      {lines.length > 0 && <Printed lines={lines} />}
    </div>
  );
}

/** As printed: a line is never described or cut short. */
function Printed({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="text-sm font-medium wrap-anywhere">
      {lines.map((line) => (
        <li key={line} className="whitespace-pre-wrap">
          {line}
        </li>
      ))}
    </ul>
  );
}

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
      <Printed lines={lines} />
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

/**
 * A heading the page prints over some of its rows, asked about once in its own words: what it says of them no
 * rule knows ("MEDS FOR A MIGRAINE", a clinic's name, "Tried and failed"). The heading as printed, the question,
 * and two chips alike, neither chosen: a reflex tap must not be the tick. No warning's ground: a letterhead is
 * none. The chosen chip stays pressed and may be changed; pressing it again takes the answer back.
 */
export function ReviewHeading({
  lines,
  answer,
  disabled,
  onAnswer,
}: {
  lines: readonly string[];
  answer: "yes" | "no" | null;
  disabled?: boolean;
  onAnswer: (answer: "yes" | "no" | null) => void;
}) {
  const t = useText(scanText);
  const chip = (mine: "yes" | "no", label: string) => (
    <Button
      variant="ghost"
      size="sm"
      shape="pill"
      className={answer === mine ? "bg-primary text-primary-content" : "bg-primary/10 text-primary-ink"}
      aria-pressed={answer === mine}
      disabled={disabled}
      data-scan-heading-answer={mine}
      onClick={() => onAnswer(answer === mine ? null : mine)}
    >
      {label}
    </Button>
  );
  return (
    <div className="space-y-2 py-3" data-scan-heading={answer ?? "asked"}>
      <p className="text-sm wrap-anywhere">{t("review.headingAsk", { heading: lines.join(" / ") })}</p>
      <div className="flex flex-wrap gap-2">
        {chip("yes", t("review.headingYes"))}
        {chip("no", t("review.headingNo"))}
      </div>
    </div>
  );
}
