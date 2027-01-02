import type { ReactNode } from "react";
import type { ScanWay } from "~/lib/scan/scanRow";

import { scan as scanText } from "@caretook/data/i18n";
import { useEffect, useRef } from "react";
import { PhotoTap } from "~/components/display-scan/PhotoHint";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** Three stay on one row inside the margins at 320 px, in both languages. */
const NARROW = "px-3 max-[23rem]:px-1.5";

/** At work the primary keeps its colour, fainter: it can't be tapped, and nothing is wrong. */
const WORKS = "disabled:bg-primary disabled:text-primary-content disabled:opacity-75";

/**
 * Every scanner's one row of buttons, as `scanRow` decides it: the last is the one primary, always at the same
 * place at the bottom right. While `working` the row stands still, and the primary says it is reading. `waits`:
 * the primary can't be tapped for a moment (the camera starts). `plain`: none is the primary, for what is asked for
 * is no tap (to turn the box), and a filled button would call the person away from it.
 */
export function ScanFoot({
  ways,
  working = false,
  waits = false,
  plain = false,
  says,
  photoHint = 0,
  onWay,
}: {
  ways: readonly ScanWay[];
  working?: boolean;
  waits?: boolean;
  plain?: boolean;
  /** What it is at work on, where that isn't reading. */
  says?: string;
  /** Rises with each example drawing that wants a photo, 0 for none: the photo button is seen pressed. */
  photoHint?: number;
  onWay: Partial<Record<ScanWay, () => void>>;
}) {
  const t = useText(scanText);
  const words: Record<ScanWay, string> = {
    cancel: t("cancel"),
    done: t("done"),
    skipPhoto: t("panel.skipPhoto"),
    skip: t("review.skip"),
    another: t("another.done"),
    photo: t("photo"),
    pick: t("pickPhoto"),
    file: t("file"),
    pdf: t("paste.choosePdf"),
    choose: t("paste.choose"),
    read: t("paste.read"),
    start: t("notice.start"),
  };
  const row = useRef<HTMLDivElement>(null);
  const had = useRef<ScanWay | null>(null);
  const shown = ways.join();
  // A button that goes while it has the focus gives it to the primary, never to nowhere.
  useEffect(() => {
    if (!had.current || shown.split(",").includes(had.current)) return;
    had.current = null;
    if (document.activeElement === document.body || !document.activeElement)
      row.current?.querySelector<HTMLElement>("[data-scan-way]:last-of-type")?.focus();
  }, [shown]);
  return (
    <div
      ref={row}
      data-scan-ways={shown}
      className="flex w-full flex-wrap items-center justify-end gap-2 max-[23rem]:gap-1.5"
      onFocus={(e) => (had.current = (e.target.dataset.scanWay as ScanWay | undefined) ?? null)}
      onBlur={(e) => {
        // Gone with its button, it is given back above; moved by the person, it is theirs.
        if (e.relatedTarget) had.current = null;
      }}
    >
      {ways.map((way, at) => {
        const primary = at === ways.length - 1 && way !== "cancel" && (!plain || working);
        // By its own name, never its place: a tap begun on one button never lands on the one that took its place.
        return (
          <Button
            key={way}
            variant={primary ? "primary" : undefined}
            className={`relative ${NARROW} ${primary && working ? WORKS : ""}`}
            disabled={way !== "cancel" && (working || (primary && waits))}
            data-scan-way={way}
            data-scan-primary={primary ? "" : undefined}
            onClick={onWay[way]}
          >
            {primary && way !== "done" && way !== "skip" ? (
              <Working on={working} says={says ?? t("jot.reading")}>
                {words[way]}
              </Working>
            ) : (
              words[way]
            )}
            {way === "photo" && photoHint > 0 && !working && <PhotoTap key={photoHint} />}
          </Button>
        );
      })}
    </div>
  );
}

/** The button's words, or that it works, in one place as wide as the wider: nothing moves between them. */
const Working = ({ on, says, children }: { on: boolean; says: string; children: ReactNode }) => (
  <span className="grid">
    <span className={`col-start-1 row-start-1 ${on ? "invisible" : ""}`}>{children}</span>
    <span className={`col-start-1 row-start-1 ${on ? "" : "invisible"}`}>{says}</span>
  </span>
);
