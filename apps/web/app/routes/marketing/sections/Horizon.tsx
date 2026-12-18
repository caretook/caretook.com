/**
 * The Blue Ridge from the founders’ story: three ridges in the brand's violet. Narrow
 * screens crop the western end.
 * In flow so even a long translation or a wrapped button clears the skyline.
 */
export function Horizon({ home = false }: { home?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none flex justify-end overflow-hidden print:hidden ${home ? "h-[clamp(5rem,9vw,10rem)]" : "h-[clamp(3.25rem,5vw,5.5rem)]"}`}
    >
      <div className="relative h-full w-[165%] shrink-0 sm:w-full">
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
        >
          <path
            className="fill-[color-mix(in_oklab,var(--color-primary)_24%,var(--color-base-100))]"
            d="M0 26 Q42 31 88 48 T166 53 Q212 47 248 54 C314 67 330 58 387 64 S490 84 570 70 Q605 64 638 63 C721 61 763 29 816 39 S900 62 961 49 Q998 40 1020 44 C1073 53 1081 68 1150 53 Q1180 44 1202 45 C1250 47 1293 14 1345 21 Q1390 27 1440 12 V100 H0Z"
          />
          <path
            className="fill-[color-mix(in_oklab,var(--color-primary)_48%,var(--color-base-100))]"
            d="M0 50 C82 68 116 57 179 69 S277 74 342 62 Q374 54 409 60 C494 76 514 91 631 81 S774 56 829 59 Q882 61 929 71 C998 87 1050 60 1093 62 S1169 75 1226 59 Q1266 47 1304 51 C1360 57 1402 33 1440 35 V100 H0Z"
          />
          <path
            className="fill-primary"
            d="M0 34 C48 41 70 62 135 64 Q179 65 235 79 C323 102 356 70 459 81 S600 98 712 88 C776 82 795 89 857 80 S943 64 1015 78 C1108 95 1147 76 1213 76 Q1274 76 1315 64 T1440 50 V100 H0Z"
          />
        </svg>
      </div>
    </div>
  );
}
