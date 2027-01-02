import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { MedicineKind } from "~/components/display-scan/exampleDrawings";
import type { Help, NotOnPhoneWhy } from "~/components/ui";

import type { DisplayKind } from "@caretook/data/domain";

import { common, scan as scanText } from "@caretook/data/i18n";
import { Camera, ChevronRight, CircleQuestionMark, Files, FileText, Maximize2, RotateCw } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DRAWN, FACES, MEDICINES, stillLayers } from "~/components/display-scan/exampleDrawings";
import { MedicineTurn } from "~/components/display-scan/MedicineTurn";
import { Button, HelpPanel, InSheet } from "~/components/ui";
import { formatOrList } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { useDisplaySwitched } from "~/lib/scan/displayRead";
import { FullFrame } from "./FullFrame";

/**
 * What a scanner that sorts what it sees can be shown, in the order it is offered. A list that takes one more:
 * a kind is a drawing, the way that reads it best, and its words (`kind.guide.<kind>`). `label` is every medicine:
 * one row, and three things in the how-to, each scanned its own way.
 */
export const GUIDE_KINDS = ["label", "device", "food", "list", "labs", "paper"] as const;
export type GuideKind = (typeof GUIDE_KINDS)[number];

type HowToKind = Exclude<GuideKind, "label"> | MedicineKind;
const isMedicine = (kind: HowToKind): kind is MedicineKind => (MEDICINES as readonly string[]).includes(kind);

/** The way that reads each best. A paper's or a report's own PDF reads better than any picture of it. */
type Way = "turn" | "photo" | "pdf";
const WAY: Record<GuideKind, Way> = {
  label: "turn",
  device: "photo",
  food: "photo",
  list: "photo",
  labs: "pdf",
  paper: "pdf",
};
const WAY_ICON: Record<Way, LucideIcon> = { turn: RotateCw, photo: Camera, pdf: FileText };

/** How tall the how-to's fades are, in pixels (`h-6`). */
const FADE = 24;
/** How far the tint of the part asked for reaches over it (`asked-for`). */
const TINT = 5;

/** The devices it names, in this order. */
const DEVICES = ["cuff", "oximeter", "thermometer", "scale"] as const satisfies readonly DisplayKind[];

/** The camera's own example drawing, at rest: one family. */
const example = (kind: keyof typeof DRAWN) =>
  stillLayers(DRAWN[kind]).map(({ art }, at) => <g key={at}>{art}</g>);

/** Each drawing in the examples' units and white ink, on a dark tile. */
const PICTURE: Record<GuideKind | HowToKind, ReactNode> = {
  // The three medicines at a row's size: plain shapes, for words this small are specks.
  label: (
    <g strokeWidth="7">
      <path
        fill="#c46a10"
        stroke="#ffb45c"
        d="M-152 -62Q-152 -78 -136 -78H-76Q-60 -78 -60 -62V74Q-60 90 -76 90H-136Q-152 90 -152 74Z"
      />
      <path
        fill="#2f7fd6"
        stroke="#b9dbff"
        d="M-42 -72H30V90H-42ZM-42 -72L-26 -100H46L30 -72M46 -100V64L30 90"
      />
      <path
        fill="#2f9e62"
        stroke="#8fe0b2"
        d="M62 -22Q62 -42 82 -42H134Q154 -42 154 -22V70Q154 90 134 90H82Q62 90 62 70Z"
      />
      <g fill="#e5e7eb" stroke="none">
        <rect x="-144" y="-116" width="76" height="30" rx="7" />
        <rect x="70" y="-80" width="76" height="30" rx="7" />
      </g>
    </g>
  ),
  bottle: example("bottle"),
  box: example("box"),
  jar: example("jar"),
  device: example("cuff"),
  // A Nutrition Facts panel: its large heading, its thick rule, the calories large, and its rows.
  food: (
    <>
      <rect
        x="-100"
        y="-140"
        width="200"
        height="284"
        rx="4"
        fill="#000"
        fillOpacity="0.28"
        strokeWidth="5"
      />
      <path strokeWidth="18" strokeLinecap="butt" d="M-80 -106H80" />
      <path strokeWidth="4" d="M-80 -76H36M-80 -54H80" />
      <path strokeWidth="12" strokeLinecap="butt" d="M-80 -32H80" />
      <path strokeWidth="13" strokeLinecap="butt" d="M-80 -4H-16M36 -4H80" />
      <path
        strokeWidth="4"
        d="M-80 24H-6M56 24H80M-62 50H2M56 50H80M-80 76H-20M56 76H80M-62 102H-4M56 102H80M-80 126H-30M56 126H80"
      />
    </>
  ),
  list: example("list"),
  labs: (
    <>
      <rect
        x="-112"
        y="-140"
        width="224"
        height="284"
        rx="4"
        fill="#000"
        fillOpacity="0.28"
        strokeWidth="3"
      />
      <path
        strokeWidth="4"
        d="M-88 -108H10M-88 -70H-10M40 -70H88M-88 -38H-24M40 -38H88M-88 -6H0M40 -6H88M-88 26H-16M40 26H88"
      />
      <rect x="-60" y="58" width="120" height="58" rx="10" fill="currentColor" stroke="none" />
      <path
        stroke="#1f2937"
        strokeWidth="7"
        d="M-38 102V72h9q9 0 9 9t-9 9h-9M-8 102V72h6q14 0 14 15t-14 15zM28 102V72h16M28 87h12"
      />
    </>
  ),
  paper: (
    <>
      <g fill="#374151" strokeWidth="3">
        <rect x="-74" y="-142" width="196" height="256" rx="4" />
        <rect x="-122" y="-114" width="196" height="256" rx="4" />
      </g>
      <path strokeWidth="11" d="M-24 -90V-42M-48 -66H0" />
      <path strokeWidth="4" d="M-100 -14H52M-100 14H52M-100 42H52M-100 70H52M-100 98H-10" />
    </>
  ),
};

const Picture = ({ of, className }: { of: GuideKind | HowToKind; className: string }) => (
  <svg
    aria-hidden="true"
    viewBox="-175 -175 350 350"
    className={`rounded-field shrink-0 bg-gray-600 text-white ${className}`}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {PICTURE[of]}
  </svg>
);

/**
 * The scanner's opening screen (B-4045, B-4635): under the picture, from the first moment, one short row for each
 * kind it reads, with the way that reads it best. Gone once something is seen. Nothing is chosen here, for the
 * camera says what it sees: a row, as the button under them, opens the how-to (`help`), at its own kind.
 */
export function ScanStartGuide({
  kinds,
  help,
  ...given
}: {
  kinds: readonly GuideKind[];
  help: Help;
} & HowToGiven) {
  const t = useText(scanText);
  const [at, setAt] = useState<GuideKind | null>(null);
  const open = (kind: GuideKind | null) => {
    setAt(kind);
    help.toggle();
  };
  // Gone with the rows, it holds the scan no longer.
  const { close } = help;
  useEffect(() => close, [close]);
  return (
    <div data-scan-guide="">
      <ul>
        {kinds.map((kind) => {
          const Icon = WAY_ICON[WAY[kind]];
          return (
            <li key={kind}>
              <button
                type="button"
                aria-haspopup="dialog"
                // As tall as a short phone has room for: all of them stand there without scrolling.
                className="motion-colors flex min-h-12 w-full items-center gap-2 text-start [@media(min-height:43rem)]:min-h-13"
                data-scan-guide-kind={kind}
                onClick={() => open(kind)}
              >
                <Picture of={kind} className="size-11" />
                <span className="min-w-0 flex-1 leading-tight font-semibold">
                  {t(kind === "label" ? "kind.guide.medications" : `kind.guide.${kind}.name`)}
                </span>
                {/* The word, then its icon: the icons stand in one column (the user, 2026-12-29). */}
                <span className="text-muted flex shrink-0 items-center gap-2 text-sm">
                  {t(`kind.guide.ways.${WAY[kind]}`)}
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <ChevronRight aria-hidden="true" className="text-faint ms-1 size-4 shrink-0" />
              </button>
            </li>
          );
        })}
      </ul>
      <Button
        variant="ghost"
        icon={CircleQuestionMark}
        className="text-primary-ink -ms-3 min-h-11 px-3"
        aria-haspopup="dialog"
        data-scan-how-open=""
        onClick={() => open(null)}
      >
        {t("kind.guide.open")}
      </Button>
      {/* The scanner fills the screen by itself, also over Jot's sheet: its help is a dialog there too. */}
      <InSheet value={false}>
        <HelpPanel
          help={help}
          title={t("kind.guide.title")}
          // Done stays in view, and the words scroll over it.
          className="flex max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]! flex-col overflow-hidden! p-5! [&>:last-child]:mt-4!"
          data-scan-how-to=""
        >
          {help.open && <HowTo kinds={kinds} at={at} {...given} />}
        </HelpPanel>
      </InSheet>
    </div>
  );
}

/**
 * A medicine's picture in the how-to, small and still; a tap opens it large, turning from its facts to its front
 * (the user, 2026-12-29: "small, but clickable to enlarge"), with its words under it. Only these: the others show
 * nothing more when large. Where less motion is asked for both sides stand beside each other, in the order they
 * are scanned.
 */
function MedicinePicture({ kind }: { kind: MedicineKind }) {
  const t = useText(scanText);
  const [large, setLarge] = useState(false);
  const name = t(`kind.guide.${kind}.name`);
  // Two beside each other on the smallest phones: a row's words would be specks.
  const narrow = large && window.matchMedia("(max-width: 359px)").matches;
  return (
    <>
      <button
        type="button"
        aria-label={t("kind.guide.enlarge", { name })}
        aria-haspopup="dialog"
        className="relative shrink-0"
        data-scan-how-to-enlarge={kind}
        onClick={() => setLarge(true)}
      >
        <Picture of={kind} className="size-14" />
        <span className="rounded-selector absolute end-0 bottom-0 bg-black/70 p-0.5 text-white">
          <Maximize2 aria-hidden="true" className="size-3" />
        </span>
      </button>
      {large && (
        <FullFrame
          label={name}
          close={t("kind.guide.closeLarge")}
          tapCloses
          onClose={() => setLarge(false)}
          data-scan-how-to-large={kind}
        >
          <div className="flex size-full flex-col items-center overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),3.75rem)] pb-[max(env(safe-area-inset-bottom),1rem)] text-white">
            <div className="my-auto flex w-full max-w-sm flex-col items-center gap-4">
              <MedicineTurn kind={kind} className="w-60 motion-reduce:hidden" />
              <div className="grid w-full grid-cols-2 gap-2 motion-safe:hidden">
                {FACES[kind].map((side) => (
                  <MedicineTurn key={side} kind={kind} face={side} plain={narrow} className="w-full" />
                ))}
              </div>
              <div className="w-full leading-snug">
                <h3 className="text-lg font-semibold">{name}</h3>
                <p>{t(`kind.guide.${kind}.how`)}</p>
              </div>
            </div>
          </div>
        </FullFrame>
      )}
    </>
  );
}

type HowToGiven = {
  /** Which devices' screens this phone reads: named on the device's line. */
  devices?: readonly DisplayKind[];
  /** Why this phone reads none, where that can be mended. */
  lacks?: { why: NotOnPhoneWhy };
  /** Goes on to choosing a paper's files, where papers are kept. */
  onPaper?: () => void;
};

/**
 * How to scan each kind, what must be known and no more, opened at `at`: the part a row was tapped for, tinted for
 * as long as this is open (the user, 2026-12-29), since the last ones can't come to the top. The medicines are one.
 *
 * A device is photographed on every phone. Where this one reads none its line names none, and says to type the
 * numbers from the photo; `lacks`: with how to have it read, where that can be mended (B-3725), in the words every
 * such feature says (`common.phone`). Which phones read them stands last and quiet: a fact, not an alarm.
 */
function HowTo({
  kinds,
  at,
  devices = [],
  lacks,
  onPaper,
}: { kinds: readonly GuideKind[]; at: GuideKind | null } & HowToGiven) {
  const t = useText(scanText);
  const phone = useText(common);
  const switched = useDisplaySwitched();
  const box = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const asked = useRef<HTMLLIElement>(null);
  // Where the dialog puts the focus as it opens: on the name of the part asked for.
  useLayoutEffect(() => {
    asked.current?.querySelector("h3")?.toggleAttribute("autofocus", true);
  }, []);
  // The dialog opens a moment after this is drawn, and has no size till then.
  useEffect(() => {
    const own = box.current;
    if (!own) return;
    const watch = new ResizeObserver(() => {
      if (!own.clientHeight) return;
      watch.disconnect();
      const part = asked.current;
      if (!part) return;
      // It stands clear of the fade over it, tint and all; the last ones where the end leaves them.
      own.scrollTop = Math.max(0, part.offsetTop - FADE - TINT);
    });
    watch.observe(own);
    return () => watch.disconnect();
  }, []);
  /** How to have the screens read, where the phone could: one that never will needs no telling here. */
  const mend = lacks ? phone(`phone.${lacks.why}`) : "";
  const named = formatOrList(
    DEVICES.filter((one) => devices.includes(one)).map((one) => t(`kind.guide.devices.${one}`)),
  );
  const list = named.charAt(0).toLocaleUpperCase() + named.slice(1);
  const part = (kind: HowToKind) => (
    <div
      key={kind}
      className="flex items-start gap-3"
      data-scan-how-to-kind={kind}
      data-not-on-phone={kind === "device" ? lacks?.why : undefined}
    >
      {isMedicine(kind) ? <MedicinePicture kind={kind} /> : <Picture of={kind} className="size-14" />}
      <div className="min-w-0 leading-snug">
        <h3 tabIndex={-1} className="font-semibold">
          {t(`kind.guide.${kind}.name`)}
        </h3>
        <p>
          {kind === "device" && !devices.length
            ? t("kind.guide.typed")
            : t(`kind.guide.${kind}.how`, { list })}
        </p>
        {kind === "device" && (switched || mend) && (
          <p className="text-muted text-sm" data-scan-how-to-phones="">
            {switched && t(`kind.guide.recent.${devices.length ? "reads" : "typed"}`)}
            {mend && ` ${t("display.reads")}: ${mend}${mend.endsWith(".") ? "" : "."}`}
          </p>
        )}
        {/* The how-to's one button of its own: the scanner's Choose File takes one file and reads it for a list or a
            report, and this keeps many, photos or PDFs, as ONE paper (app-ux-review, 2026-12-29). */}
        {kind === "paper" && onPaper && (
          <Button
            variant="outlined"
            size="sm"
            icon={Files}
            className="mt-1.5 min-h-11"
            data-scan-how-to-choose=""
            onClick={onPaper}
          >
            {t("kind.guide.paper.choose")}
          </Button>
        )}
      </div>
    </div>
  );
  return (
    <>
      {/* As wide as the tint, which reaches out past the words. */}
      <div
        ref={box}
        className="relative -mx-3 min-h-0 overflow-y-auto overscroll-contain px-3"
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
      >
        {/* What goes on over the top or under Done fades there, never cut clean. */}
        <div
          aria-hidden="true"
          className={`from-base-100 pointer-events-none sticky top-0 z-10 -mx-3 -mb-6 h-6 bg-linear-to-b ${scrolled ? "" : "opacity-0"}`}
        />
        <ul className="space-y-2.5 pt-1.5">
          {kinds.map((kind) => (
            <li
              key={kind}
              ref={kind === at ? asked : undefined}
              aria-current={kind === at ? "true" : undefined}
              className={`space-y-2.5 ${kind === at ? "asked-for" : ""}`}
            >
              {kind === "label" ? MEDICINES.map(part) : part(kind)}
            </li>
          ))}
        </ul>
        <div
          aria-hidden="true"
          className="from-base-100 pointer-events-none sticky bottom-0 z-10 -mx-3 h-6 bg-linear-to-t"
        />
      </div>
      <div className="border-base-300 border-b" />
    </>
  );
}
