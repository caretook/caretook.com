import type { ReactNode } from "react";

import type { NotOnPhoneWhy } from "~/components/ui";

import type { DisplayKind } from "@caretook/data/domain";

import { common, scan as scanText } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/**
 * What a scanner that sorts what it sees can be shown, in the order it is offered. A list that takes one more:
 * a kind is a drawing here and its two lines of words (`kind.guide.<kind>`).
 */
export const GUIDE_KINDS = ["device", "label", "list", "labs"] as const;
export type GuideKind = (typeof GUIDE_KINDS)[number];

/** The devices it names, in this order. */
const DEVICES = ["cuff", "oximeter", "thermometer", "scale"] as const satisfies readonly DisplayKind[];

/** The outline's four corners, as the camera draws them, round a square of this half-width. */
const corners = (r: number) =>
  `M${-r} ${-r + 22}V${-r + 12}Q${-r} ${-r} ${-r + 12} ${-r}H${-r + 22}M${r - 22} ${-r}H${r - 12}Q${r} ${-r} ${r} ${-r + 12}V${-r + 22}M${-r} ${r - 22}V${r - 12}Q${-r} ${r} ${-r + 12} ${r}H${-r + 22}M${r - 22} ${r}H${r - 12}Q${r} ${r} ${r} ${r - 12}V${r - 22}`;

/** Each kind's small drawing: the thing in the camera's outline, its ink fainter. A report is its PDF's page. */
const DRAWN: Record<GuideKind, ReactNode> = {
  device: (
    <>
      <path d={corners(92)} />
      <rect x="-62" y="-76" width="124" height="152" rx="9" />
      <path
        strokeWidth="4.5"
        opacity=".75"
        d="M-34 -62h18v34h-18zM-9 -62h18v34h-18zM16 -62h18v34h-18zM-34 -14h18v34h-18zM-9 -14h18v34h-18zM16 -14h18v34h-18zM-9 36h14v26h-14zM11 36h14v26h-14z"
      />
    </>
  ),
  label: (
    <>
      <path d={corners(82)} />
      <rect x="-64" y="-64" width="128" height="128" rx="4" />
      {/* The bottle runs out of the outline above and below. */}
      <path
        opacity=".5"
        d="M-64 -64V-86Q-64 -96 -54 -96H54Q64 -96 64 -86V-64M-46 -96V-107M46 -96V-107M-64 64V107M64 64V107"
      />
      <path strokeWidth="4.5" opacity=".75" d="M-64 -34H64M-46 -49H12M-46 -12H34M-46 12H46M-46 36H10" />
    </>
  ),
  list: (
    <>
      <path d={corners(96)} />
      <rect x="-68" y="-84" width="136" height="168" rx="5" />
      <path
        strokeWidth="4.5"
        opacity=".75"
        d="M-50 -58H0M-50 -32H50M-50 -8H50M-50 16H50M-50 40H50M-50 62H20"
      />
    </>
  ),
  labs: (
    <>
      <rect x="-68" y="-92" width="136" height="184" rx="5" />
      <path
        strokeWidth="4.5"
        opacity=".75"
        d="M-50 -66H10M-50 -36H-4M22 -36H50M-50 -10H-12M22 -10H50M-50 16H0M22 16H50"
      />
      <rect x="-34" y="40" width="68" height="34" rx="7" fill="currentColor" stroke="none" />
      <path
        className="stroke-base-200"
        strokeWidth="5"
        d="M-22 66V48h6q6 0 6 6t-6 6h-6M-4 66V48h4q8 0 8 9t-8 9zM16 66V48h10M16 57h8"
      />
    </>
  ),
};

/**
 * The scanner's opening screen (B-4045): under the picture, from the first moment, each kind it reads with a
 * small drawing, its name and one line of how. Gone once something is seen. It only tells: no tile is a button,
 * for nothing is chosen before the camera sees it.
 *
 * A device is photographed on every phone. Where this one reads none its line names none, and says to type the
 * numbers from the photo; `lacks`: with why (B-3725), in the one shared line every such feature says
 * (`common.phone`).
 */
export function ScanStartGuide({
  kinds,
  devices = [],
  lacks,
}: {
  kinds: readonly GuideKind[];
  /** Which devices' screens this phone reads: named on the device's line. */
  devices?: readonly DisplayKind[];
  lacks?: { why: NotOnPhoneWhy };
}) {
  const t = useText(scanText);
  const phone = useText(common);
  /** How to have the screens read, where the phone could: one that never will needs no telling here. */
  const mend = lacks ? phone(`phone.${lacks.why}`) : "";
  const reads = devices.length > 0;
  // Where nothing reads a screen every device is typed, so each is named.
  const named = DEVICES.filter((one) => !reads || devices.includes(one))
    .map((one) => t(`kind.guide.devices.${one}`))
    .join(", ");
  const list = named.charAt(0).toLocaleUpperCase() + named.slice(1);
  return (
    <ul className="space-y-3 max-[40rem]:space-y-2" data-scan-guide="">
      {kinds.map((kind) => (
        <li
          key={kind}
          className="flex items-start gap-3"
          data-scan-guide-kind={kind}
          data-not-on-phone={kind === "device" ? lacks?.why : undefined}
        >
          <svg
            aria-hidden="true"
            viewBox="-110 -110 220 220"
            className="bg-base-200 rounded-field size-13 shrink-0 p-1"
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {DRAWN[kind]}
          </svg>
          <div className="min-w-0">
            <p className="text-lg leading-6 font-bold">{t(`kind.guide.${kind}.name`)}</p>
            <p className="leading-snug">
              {kind === "device" && !reads
                ? t("kind.guide.typed", { list })
                : t(`kind.guide.${kind}.how`, { list })}
              {kind === "device" && mend && ` ${t("display.reads")}: ${mend}${mend.endsWith(".") ? "" : "."}`}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
